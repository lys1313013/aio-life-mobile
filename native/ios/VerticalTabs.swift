import UIKit
import DCloudUniappRuntime

// Vapor 5.39 的底栏是独立 UITabBar。Duo 的系统侧栏需要 UITabBarController，
// 只把导航交给子控制器，业务页面、缓存和鉴权仍由原来的 uni.switchTab 管理。
@available(iOS 27.1, *)
@MainActor final class VerticalTabs {
    private struct State: Decodable {
        let index: Int
        let dark: Bool
    }
    private weak var parent: UIViewController?
    private var listener: NSNumber?
    private var state: State?
    private var controller: SideController?

    init(parent: UIViewController) {
        self.parent = parent
        listener = UniUTSJS.on("aio-tabs-state") { [weak self] args in
            guard let text = args.first as? String,
                  let state = try? JSONDecoder().decode(State.self, from: Data(text.utf8)) else { return }
            DispatchQueue.main.async {
                self?.state = state
                self?.refresh()
            }
        }
        parent.registerForTraitChanges(UITraitCollection.systemTraitsAffectingVerticalBarEdge) {
            [weak self] (_: UIViewController, _: UITraitCollection) in
            self?.refresh()
        }
        UniUTSJS.emit("aio-tabs-ready")
    }

    deinit {
        if let listener { UniUTSJS.off("aio-tabs-state", listener) }
    }

    private func refresh() {
        guard let parent, let state else { return }
        guard parent.traitCollection.verticalBarEdge != .unspecified else {
            if let controller {
                controller.detach()
                self.controller = nil
                UniUTSJS.emit("aio-tabs-vertical", 0)
            }
            return
        }
        guard state.index >= 0 else {
            controller?.overlay.isHidden = true
            return
        }
        if controller == nil {
            guard let items = tabItems(in: parent.view), items.indices.contains(state.index) else { return }
            let bar = SideController()
            controller = bar
            bar.install(in: parent, items: items)
        }
        guard let controller, controller.viewControllers?.indices.contains(state.index) == true else { return }
        controller.overrideUserInterfaceStyle = state.dark ? .dark : .light
        controller.selectedIndex = state.index
        controller.overlay.isHidden = false
    }

    // 使用 pages.json 已加载的标题和图标，避免维护另一套菜单。
    private func tabItems(in view: UIView) -> [UITabBarItem]? {
        if let bar = view as? UITabBar { return bar.items }
        for child in view.subviews.reversed() {
            if let items = tabItems(in: child) { return items }
        }
        return nil
    }
}

@available(iOS 27.1, *)
@MainActor private final class SideController: UITabBarController, UITabBarControllerDelegate {
    let overlay = TabOverlay()
    private var reportedInset: CGFloat = 0

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard view.window != nil, traitCollection.verticalBarEdge != .unspecified else { return }
        // 左分屏的 UIWindow 没有左侧安全区，只有系统标签控制器知道实际占位。
        // 按物理边传递，左侧为负，右侧为正，零表示恢复原底栏。
        let content = contentLayoutGuide.layoutFrame
        guard content.width > 0, tabBar.frame.width > 0 else { return }
        let inset = tabBar.frame.midX < view.bounds.midX
            ? view.bounds.minX - content.minX : view.bounds.maxX - content.maxX
        guard inset != 0, inset != reportedInset else { return }
        reportedInset = inset
        UniUTSJS.emit("aio-tabs-vertical", Double(inset))
    }

    func install(in parent: UIViewController, items: [UITabBarItem]) {
        parent.addChild(self)
        mode = .tabBar
        viewControllers = items.map { item in
            let page = UIViewController()
            // 原底栏的 PNG 已按当时的主题着色。侧栏在手动切换主题时用当前系统语义色重绘。
            page.tabBarItem = UITabBarItem(title: item.title,
                                         image: item.image?.withRenderingMode(.alwaysTemplate),
                                         selectedImage: item.selectedImage?.withRenderingMode(.alwaysTemplate))
            page.view.backgroundColor = .clear
            return page
        }
        overlay.frame = parent.view.bounds
        overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        parent.view.addSubview(overlay)
        view.frame = overlay.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.backgroundColor = .clear
        view.tintColor = .label
        tabBar.unselectedItemTintColor = .secondaryLabel
        overlay.addSubview(view)
        didMove(toParent: parent)
        delegate = self
    }

    func detach() {
        willMove(toParent: nil)
        view.removeFromSuperview()
        overlay.removeFromSuperview()
        removeFromParent()
    }

    func tabBarController(_ tabBarController: UITabBarController, shouldSelect viewController: UIViewController) -> Bool {
        if let index = viewControllers?.firstIndex(of: viewController), index != selectedIndex {
            UniUTSJS.emit("aio-tabs-select", index)
        }
        return false
    }
}

// 透明宿主不接管业务页触摸、滚动、返回手势，只让系统控件参与命中测试。
@MainActor private final class TabOverlay: UIView {
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        var node = hit
        while let view = node, view !== self {
            if view is UIControl || view is UITabBar { return hit }
            node = view.superview
        }
        return nil
    }
}
