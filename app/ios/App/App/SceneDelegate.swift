import Capacitor
import UIKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.backgroundColor = .black
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        // Cold start from a link: the URL (or universal link) that launched the
        // app is in connectionOptions; the proxy queues it until the web view and
        // its plugins are ready, then the App plugin emits `appUrlOpen`.
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    // anxhify://auth/callback?... from the ANXHORA ID sign-in, anxhify://party/...,
    // or the app coming back to the foreground. Forwarded to Capacitor's
    // SceneDelegateProxy, which posts the notification the App plugin listens to
    // (`appUrlOpen`); app/src/anxhora/nativeShell.ts turns it into a route.
    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    // Universal links (Associated Domains: applinks:anxhify.anxhora.shop) -
    // https://anxhify.anxhora.shop/invite/<CODE>, /jam/<CODE>, ... arrive here.
    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
