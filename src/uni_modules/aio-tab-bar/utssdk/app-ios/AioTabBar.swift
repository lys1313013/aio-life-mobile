import UIKit
import DCloudUniappRuntime

public final class AioTabBar {
    @MainActor private static weak var current: UITabBar?

    // Vapor 将 UITabBar 安装到页面宿主下。只查找公开控件，不依赖玻璃内部视图结构。
    @MainActor private static func findBar(in view: UIView) -> UITabBar? {
        if let bar = view as? UITabBar { return bar }
        for child in view.subviews.reversed() {
            if let bar = findBar(in: child) { return bar }
        }
        return nil
    }

    public static func apply(_ scale: Double) {
        guard #available(iOS 26.0, *), scale.isFinite, scale >= 1 else { return }
        DispatchQueue.main.async {
            let window = UTSiOS.getKeyWindow()
            guard window.traitCollection.userInterfaceIdiom == .pad else { return }
            if current?.window !== window { current = findBar(in: window) }
            guard let bar = current else { return }
            // SDK 会重设系统栏的 frame。保留外框和安全区，只等比调整原生内容和选中镜片。
            let transform = CATransform3DMakeScale(scale, scale, 1)
            if !CATransform3DEqualToTransform(bar.layer.sublayerTransform, transform) {
                bar.layer.sublayerTransform = transform
            }
        }
    }
}
