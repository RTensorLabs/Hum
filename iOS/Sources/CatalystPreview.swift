#if targetEnvironment(macCatalyst)
import AVFoundation
import UIKit
import WebKit

/// Helpers for trying Hum for iPhone in a phone-sized window on a Mac (see build-catalyst.sh).
/// None of this is part of the iPhone app.
@MainActor
enum CatalystPreview {
    private static let environment = ProcessInfo.processInfo.environment
    private static var driver: Timer?

    /// An unsandboxed Mac app would otherwise import into the person's own Documents folder.
    static var documents: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(Bundle.main.bundleIdentifier ?? "Hum Phone", isDirectory: true)
    }

    static func prepare(_ scene: UIWindowScene) {
        let parts = (environment["HUM_SIZE"] ?? "390x844").split(separator: "x").compactMap { Double($0) }
        let size = parts.count == 2 ? CGSize(width: parts[0], height: parts[1]) : CGSize(width: 390, height: 844)
        scene.sizeRestrictions?.minimumSize = size
        scene.sizeRestrictions?.maximumSize = size
        scene.titlebar?.titleVisibility = .hidden
        scene.titlebar?.toolbar = nil
    }

    static func attach(to controller: UIViewController, bridge: PlayerBridge, webView: WKWebView) {
        webView.isInspectable = true
        // HUM_SAFE_AREA=27,34, with the 32 points of the Mac title bar, stands in for an iPhone's safe areas.
        if let insets = environment["HUM_SAFE_AREA"]?.split(separator: ",").compactMap({ Double($0) }), insets.count == 2 {
            controller.additionalSafeAreaInsets = UIEdgeInsets(top: insets[0], left: 0, bottom: insets[1], right: 0)
        }
        // HUM_DRIVE=<folder>: run <folder>/in.js in the page and write what it returns to <folder>/out.json.
        guard let folder = environment["HUM_DRIVE"].map({ URL(fileURLWithPath: $0, isDirectory: true) }) else { return }
        let input = folder.appendingPathComponent("in.js"), output = folder.appendingPathComponent("out.json")
        driver = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak webView] _ in
            guard let script = try? String(contentsOf: input, encoding: .utf8) else { return }
            try? FileManager.default.removeItem(at: input)
            MainActor.assumeIsolated {
                if let path = script.split(separator: "\n").first, path.hasPrefix("//import ") {
                    let url = URL(fileURLWithPath: String(path.dropFirst(9)))
                    if url.hasDirectoryPath { bridge.player.importFolders([url]) } else { bridge.player.startImport([url]) }
                }
                if script.hasPrefix("//closesheet") {
                    let sheet = Platform.topController() as? UINavigationController
                    sheet?.topViewController?.navigationItem.leftBarButtonItem?.primaryAction?.performWithSender(nil, target: nil)
                }
                if script.hasPrefix("//interrupt") {
                    NotificationCenter.default.post(name: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance(),
                                                    userInfo: [AVAudioSessionInterruptionTypeKey: AVAudioSession.InterruptionType.began.rawValue])
                }
                if script.hasPrefix("//resume") {
                    NotificationCenter.default.post(name: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance(),
                                                    userInfo: [AVAudioSessionInterruptionTypeKey: AVAudioSession.InterruptionType.ended.rawValue,
                                                               AVAudioSessionInterruptionOptionKey: AVAudioSession.InterruptionOptions.shouldResume.rawValue])
                }
                if script.hasPrefix("//unplug") {
                    NotificationCenter.default.post(name: AVAudioSession.routeChangeNotification, object: AVAudioSession.sharedInstance(),
                                                    userInfo: [AVAudioSessionRouteChangeReasonKey: AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue])
                }
                webView?.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
                    let text: String
                    switch result {
                    case .success(let value): text = String(describing: value)
                    case .failure(let error): text = "ERROR " + ((error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? error.localizedDescription)
                    }
                    try? text.write(to: output, atomically: true, encoding: .utf8)
                }
            }
        }
    }
}
#endif
