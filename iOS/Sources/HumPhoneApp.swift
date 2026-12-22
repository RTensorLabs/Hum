import UIKit

@main
final class HumPhoneApp: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: "Hum", sessionRole: session.role)
        configuration.delegateClass = HumScene.self
        return configuration
    }
}

final class HumScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var root: HumViewController? { window?.rootViewController as? HumViewController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        #if targetEnvironment(macCatalyst)
        CatalystPreview.prepare(scene)
        #endif
        let window = UIWindow(windowScene: scene)
        window.rootViewController = HumViewController()
        window.makeKeyAndVisible()
        self.window = window
    }

    func sceneWillEnterForeground(_ scene: UIScene) { root?.enterForeground() }
    func sceneDidEnterBackground(_ scene: UIScene) { root?.enterBackground() }
    func sceneDidDisconnect(_ scene: UIScene) { root?.enterBackground() }
}
