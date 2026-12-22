import AppKit
import MediaPlayer
import UniformTypeIdentifiers
import WebKit

/// What the shared playback and account code asks of the Mac. The iPhone app has its own copy
/// with the same names in iOS/Sources/Platform.swift.
@MainActor
enum Platform {
    /// Google and Spotify serve their full web pages only to a page that identifies as a desktop browser.
    static let browserAgent: String = {
        let version = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Safari")
            .flatMap(Bundle.init(url:))?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "17.0"
        return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/\(version) Safari/605.1.15"
    }()

    /// Links tapped inside a web view stay there on the Mac.
    static let opensAppLinks = false

    static func open(_ url: URL) { NSWorkspace.shared.open(url) }

    static func copy(_ text: String) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
    }

    /// Web views without a window run normally on the Mac.
    static func keepRunning(_ view: WKWebView) {}
    static func stopRunning(_ view: WKWebView) {}

    nonisolated static func artwork(_ data: Data) -> MPMediaItemArtwork? {
        guard let image = NSImage(data: data) else { return nil }
        return MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    }

    /// Ask for audio files or folders. The completion runs only when something was chosen.
    static func chooseAudio(folders: Bool, completion: @escaping ([URL]) -> Void) {
        guard NSApp?.keyWindow?.attachedSheet == nil else { return }
        let panel = NSOpenPanel()
        panel.canChooseFiles = !folders
        panel.canChooseDirectories = folders
        panel.allowsMultipleSelection = true
        if !folders { panel.allowedContentTypes = [.audio] }
        panel.prompt = "Import"
        panel.message = folders ? "Choose folders containing audio files." : "Choose audio files to add to your Hum library."
        let finish: (NSApplication.ModalResponse) -> Void = { response in
            if response == .OK, !panel.urls.isEmpty { completion(panel.urls) }
        }
        if let window = NSApp?.keyWindow ?? NSApp?.mainWindow {
            panel.beginSheetModal(for: window, completionHandler: finish)
        } else {
            panel.begin(completionHandler: finish)
        }
    }
}

/// A sign-in page in its own window. `closed` runs once, however the window goes away.
@MainActor
final class SignInWindow: NSObject, NSWindowDelegate {
    private let window: NSWindow
    private var closed: (() -> Void)?

    init(_ view: WKWebView, title: String, closed: @escaping () -> Void) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 950, height: 690),
                          styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        self.closed = closed
        super.init()
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.title = title
        window.contentView = view
        window.center()
        window.makeKeyAndOrderFront(nil)
    }

    func show() { window.makeKeyAndOrderFront(nil) }
    func close() { window.close() }

    func windowWillClose(_ notification: Notification) {
        let closed = closed
        self.closed = nil
        closed?()
    }
}
