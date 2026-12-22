import MediaPlayer
import UIKit
import UniformTypeIdentifiers
import WebKit

/// What the shared playback and account code asks of the iPhone. The Mac app has its own copy
/// with the same names in macOS/Sources/Platform.swift.
@MainActor
enum Platform {
    /// Google and Spotify serve their full web pages only to a page that identifies as a desktop browser.
    static let browserAgent: String = {
        let version = UIDevice.current.systemVersion.split(separator: ".").prefix(2).joined(separator: ".")
        return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/\(version) Safari/605.1.15"
    }()

    /// iOS opens the Spotify or YouTube app for links to their sites that are followed in a web view.
    static let opensAppLinks = true

    /// The view behind Hum's page that keeps the catalogue web views in the window.
    static weak var host: UIView?

    static func open(_ url: URL) { UIApplication.shared.open(url) }
    static func copy(_ text: String) { UIPasteboard.general.string = text }

    /// iOS slows or suspends a web view that is not on screen, so the YouTube Music engine and the
    /// Spotify catalogue sit behind Hum's page, at the size of a desktop window.
    static func keepRunning(_ view: WKWebView) {
        view.configuration.preferences.inactiveSchedulingPolicy = .none
        guard let host else { return }
        view.autoresizingMask = []
        view.frame = CGRect(x: 0, y: 0, width: 1024, height: 768)
        view.isUserInteractionEnabled = false
        view.accessibilityElementsHidden = true
        host.clipsToBounds = true
        host.insertSubview(view, at: 0)
    }

    static func stopRunning(_ view: WKWebView) { view.removeFromSuperview() }

    nonisolated static func artwork(_ data: Data) -> MPMediaItemArtwork? {
        guard let image = UIImage(data: data) else { return nil }
        return MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    }

    private static var picker: AudioPicker?

    /// Ask for audio files or folders in the Files picker. The completion runs only when something was chosen.
    static func chooseAudio(folders: Bool, completion: @escaping ([URL]) -> Void) {
        guard let presenter = topController() else { return }
        let picker = AudioPicker { urls in
            self.picker = nil
            if !urls.isEmpty { completion(urls) }
        }
        self.picker = picker
        let controller = UIDocumentPickerViewController(forOpeningContentTypes: folders ? [.folder] : [.audio])
        controller.allowsMultipleSelection = true
        controller.delegate = picker
        presenter.present(controller, animated: true)
    }

    static func topController() -> UIViewController? {
        var top = host?.window?.rootViewController
        while let next = top?.presentedViewController, !next.isBeingDismissed { top = next }
        return top
    }
}

@MainActor
private final class AudioPicker: NSObject, UIDocumentPickerDelegate {
    private let finish: ([URL]) -> Void
    init(finish: @escaping ([URL]) -> Void) { self.finish = finish }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finish(urls) }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish([]) }
}

/// A sign-in page as a sheet over Hum. `closed` runs once, however the sheet goes away.
@MainActor
final class SignInWindow: NSObject, UIAdaptivePresentationControllerDelegate {
    private let page: WKWebView
    private let navigation: UINavigationController
    private var closed: (() -> Void)?

    init(_ view: WKWebView, title: String, closed: @escaping () -> Void) {
        page = view
        self.closed = closed
        let content = UIViewController()
        navigation = UINavigationController(rootViewController: content)
        super.init()
        content.title = title
        content.view.backgroundColor = .systemBackground
        content.navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self] _ in
            self?.close()
        })
        view.isUserInteractionEnabled = true
        view.accessibilityElementsHidden = false
        view.translatesAutoresizingMaskIntoConstraints = true
        view.frame = content.view.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        content.view.addSubview(view)
        navigation.modalPresentationStyle = .pageSheet
        // Scrolling a sign-in form must not throw the sheet away; the Close button does that.
        navigation.isModalInPresentation = true
        navigation.presentationController?.delegate = self
        show()
    }

    func show() {
        guard navigation.presentingViewController == nil else { return }
        Platform.topController()?.present(navigation, animated: true)
    }

    func close() {
        page.endEditing(true)
        // The page itself moves behind Hum now; leave its picture on the sheet while that slides away.
        if let content = page.superview, let still = page.snapshotView(afterScreenUpdates: false) { content.addSubview(still) }
        navigation.dismiss(animated: true)
        finish()
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish() }

    private func finish() {
        let closed = closed
        self.closed = nil
        closed?()
    }
}
