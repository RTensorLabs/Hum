import UIKit
import WebKit

/// Hum's single screen: one web view showing the phone page, with the players and accounts behind it.
final class HumViewController: UIViewController {
    private var bridge: PlayerBridge?
    private var audio: AudioSession?
    private var webView: WKWebView?
    private var visible = true
    private let updater = PhoneUpdater()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.canvas
        guard let pageURL = Bundle.main.url(forResource: "index", withExtension: "html") else {
            let label = UILabel()
            label.text = "Hum’s interface is missing from this build."
            label.textAlignment = .center
            label.frame = view.bounds
            label.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(label)
            return
        }

        // Imported music lives in the app's documents, so it is part of the device's backups.
        #if targetEnvironment(macCatalyst)
        let documents = CatalystPreview.documents
        #else
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        #endif
        let player = LocalPlayer(libraryDirectory: documents.appendingPathComponent("LocalLibrary", isDirectory: true))
        // The iPhone's own volume buttons set the level.
        player.setVolume(1)
        let bridge = PlayerBridge(pageURL: pageURL, player: player)
        let audio = AudioSession(bridge: bridge)
        bridge.platformAction = { [weak self] action, command in self?.perform(action, command) ?? false }
        bridge.onScreen = { [weak self] in self?.visible ?? false }
        bridge.pageLoaded = { [weak self] in self?.publishUpdate() }
        updater.updates.didChange = { [weak self] in self?.publishUpdate() }
        updater.updates.checkIfDue()
        self.bridge = bridge
        self.audio = audio

        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(bridge, name: "hum")
        configuration.setURLSchemeHandler(CoverScheme(player: player), forURLScheme: LocalPlayer.coverScheme)
        // The page holds the queue, so it has to answer "what plays next" while the phone is locked.
        configuration.preferences.inactiveSchedulingPolicy = .none
        let webView = WKWebView(frame: view.bounds, configuration: configuration)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = Self.canvas
        webView.allowsLinkPreview = false
        // The page fills the screen, pads itself for the safe areas and scrolls its own list.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        view.addSubview(webView)
        self.webView = webView
        Platform.host = view
        bridge.load(in: webView)
        #if targetEnvironment(macCatalyst)
        CatalystPreview.attach(to: self, bridge: bridge, webView: webView)
        #endif
    }

    func enterForeground() {
        visible = true
        bridge?.publishPosition()
        updater.updates.checkIfDue()
        // SideStore may have been installed or removed meanwhile.
        publishUpdate()
    }

    private func publishUpdate() { bridge?.send("updateStatus", updater.snapshot) }

    func enterBackground() {
        visible = false
        bridge?.player.flushPendingChanges()
    }

    /// Actions only the iPhone app has, and the audio session around the shared ones.
    private func perform(_ action: String, _ command: [String: Any]) -> Bool {
        switch action {
        case "appearance":
            let theme = command["theme"] as? String
            view.window?.overrideUserInterfaceStyle = theme == "light" ? .light : theme == "dark" ? .dark : .unspecified
        case "checkUpdate": updater.updates.check()
        case "installUpdate": updater.install(with: command["id"] as? String ?? "")
        case "canvas":
            if let text = command["color"] as? String, let color = UIColor(hex: text) {
                view.backgroundColor = color
                webView?.backgroundColor = color
            }
        case "playOnline", "toggleOnline", "play", "playMatch", "playQueued", "toggle", "next", "previous":
            audio?.activate()
            return false
        default: return false
        }
        return true
    }

    /// Black Cherry and Rosewater, until the page reports the chosen palette.
    private static let canvas = UIColor { traits in
        traits.userInterfaceStyle == .light ? UIColor(hex: "#fff2f3")! : UIColor(hex: "#24111c")!
    }
}

private extension UIColor {
    convenience init?(hex: String) {
        guard hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        self.init(red: CGFloat(value >> 16 & 255) / 255, green: CGFloat(value >> 8 & 255) / 255,
                  blue: CGFloat(value & 255) / 255, alpha: 1)
    }
}
