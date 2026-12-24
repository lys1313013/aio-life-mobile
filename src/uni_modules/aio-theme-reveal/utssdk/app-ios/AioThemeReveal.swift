import UIKit
import DCloudUniappRuntime

public final class AioThemeReveal {
    // 必须在 JS 写入主题前截取旧外观。只使用窗口的临时视图，不编码、保存或回传图像。
    public static func prepare() -> Bool {
        if Thread.isMainThread {
            return MainActor.assumeIsolated { ThemeSnapshot.capture() }
        }
        return DispatchQueue.main.sync { ThemeSnapshot.capture() }
    }

    public static func play(_ dark: Bool, _ milliseconds: Double, _ done: @escaping () -> Void) {
        DispatchQueue.main.async {
            guard let snapshot = ThemeSnapshot.current else { done(); return }
            snapshot.play(dark: dark, duration: milliseconds / 1000, done: done)
        }
    }

    public static func cancel() {
        DispatchQueue.main.async { ThemeSnapshot.current?.finish() }
    }
}

private final class ThemeSnapshot: UIView {
    private(set) static weak var current: ThemeSnapshot?
    private var completion: (() -> Void)?
    private var capturedSize: CGSize = .zero

    static func capture() -> Bool {
        current?.finish()
        guard !UIAccessibility.isReduceMotionEnabled else { return false }
        let window = UTSiOS.getKeyWindow()
        guard window.isKeyWindow, let scene = window.windowScene, scene.activationState == .foregroundActive,
              !window.bounds.isEmpty, let old = window.snapshotView(afterScreenUpdates: false) else { return false }

        let cover = ThemeSnapshot(frame: window.bounds)
        cover.capturedSize = window.bounds.size
        cover.isUserInteractionEnabled = false
        cover.accessibilityElementsHidden = true
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        old.frame = cover.bounds
        cover.addSubview(old)
        current = cover
        window.addSubview(cover)
        NotificationCenter.default.addObserver(cover, selector: #selector(finish),
            name: UIScene.willDeactivateNotification, object: scene)
        NotificationCenter.default.addObserver(cover, selector: #selector(finish),
            name: UIAccessibility.reduceMotionStatusDidChangeNotification, object: nil)
        return true
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        // 旋转、分屏或调整窗口尺寸后，旧画面不再覆盖当前窗口。
        if bounds.size != capturedSize { finish() }
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil { finish() }
    }

    func play(dark: Bool, duration: TimeInterval, done: @escaping () -> Void) {
        completion = done
        guard window?.isKeyWindow == true, !UIAccessibility.isReduceMotionEnabled,
              duration.isFinite, duration > 0 else { finish(); return }
        let radius = hypot(bounds.width, bounds.height)
        func path(_ r: CGFloat) -> CGPath {
            let path = CGMutablePath()
            // 暗色时收起旧的浅色画面。亮色时在旧的深色画面上开圆孔，露出新浅色画面。
            if !dark { path.addRect(bounds) }
            path.addEllipse(in: CGRect(x: bounds.maxX - r, y: bounds.minY - r, width: 2 * r, height: 2 * r))
            return path
        }
        // 保留非零半径，使两个路径的曲线段数量一致。
        let small = path(0.01)
        let large = path(radius + 1)
        let mask = CAShapeLayer()
        mask.frame = bounds
        mask.fillRule = .evenOdd
        mask.path = dark ? small : large
        let clip = CABasicAnimation(keyPath: "path")
        clip.fromValue = dark ? large : small
        clip.toValue = mask.path
        clip.duration = duration
        clip.timingFunction = CAMediaTimingFunction(name: .easeIn)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        CATransaction.setCompletionBlock { [weak self] in self?.finish() }
        layer.mask = mask
        mask.add(clip, forKey: "themeReveal")
        CATransaction.commit()
    }

    @objc func finish() {
        guard Self.current === self else { return }
        Self.current = nil
        NotificationCenter.default.removeObserver(self)
        layer.mask?.removeAllAnimations()
        removeFromSuperview()
        completion?()
        completion = nil
    }
}
