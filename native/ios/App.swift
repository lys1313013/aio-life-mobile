import UIKit
import DCloudUniappRuntime
import DCloudUTSExtCanvas
import unimoduleAioSecureRandom
import unimoduleAioExternalLink
import unimoduleAioTabBar
import unimoduleAioDesktopWidget

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        AioDesktopWidget.handler = WidgetHost.command
        UniAppXSDK.initSDK()
        UniCanvasElementRegister.registerComponent()
        UniAppXSDK.applicationDidFinishLaunchingWithOptions(application, options)
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "AIO Life", sessionRole: session.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

// 继承 SDK 的前后台、URL 和窗口事件处理，使用应用自己的启动控制器。
final class SceneDelegate: UniAppRootSceneDelegate {
    override func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        WidgetHost.receive(contexts)
        let other = contexts.filter { $0.url.scheme != WidgetStore.scheme }
        if !other.isEmpty { super.scene(scene, openURLContexts: other) }
    }

    override func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
                        options connectionOptions: UIScene.ConnectionOptions) {
        // SDK 5.39 的父类连接方法会加载 Main.storyboard，当前宿主用代码创建窗口。
        guard let scene = scene as? UIWindowScene else { return }
        WidgetHost.receive(connectionOptions.urlContexts)
        let host = AppWindow(windowScene: scene)
        window = host
        (UIApplication.shared.delegate as? AppDelegate)?.window = host
        host.rootViewController = LaunchController()
        host.makeKeyAndVisible()
        UniAppXSDK.osThemeDidChange()
    }
}

// 自建窗口时由宿主通知 SDK，避免冷启动把系统深色识别为 auto。
private final class AppWindow: UIWindow {
    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        if traitCollection.hasDifferentColorAppearance(comparedTo: previousTraitCollection) {
            UniAppXSDK.osThemeDidChange()
        }
    }
}

private final class LaunchController: UIViewController {
    private var opening = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        openApp()
    }

    private func openApp() {
        guard !opening, presentedViewController == nil else { return }
        opening = true
        let options = UniAppXSDKStartOptions()
        options.viewController = self
        options.openType = .present
        options.animationType = .none
        options.enableGestureClose = false
        UniAppXSDK.open(options: options) { [weak self] result in
            guard let self else { return }
            self.opening = false
            if case .success = result {
                UniAppXSDK.osThemeDidChange()
            } else if case let .failure(error) = result {
                let alert = UIAlertController(title: "AIO Life 启动失败",
                                              message: error.localizedDescription, preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "重试", style: .default) { [weak self] _ in
                    self?.openApp()
                })
                self.present(alert, animated: true)
            }
        }
    }
}
