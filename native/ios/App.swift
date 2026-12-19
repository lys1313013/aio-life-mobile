import UIKit
import DCloudUniappRuntime
import DCloudUTSExtCanvas
import unimoduleAioSecureRandom

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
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
    override func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
                        options connectionOptions: UIScene.ConnectionOptions) {
        super.scene(scene, willConnectTo: session, options: connectionOptions)
        guard let scene = scene as? UIWindowScene else { return }
        let host = window ?? UIWindow(windowScene: scene)
        window = host
        (UIApplication.shared.delegate as? AppDelegate)?.window = host
        host.rootViewController = LaunchController()
        host.makeKeyAndVisible()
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
            if case let .failure(error) = result {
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
