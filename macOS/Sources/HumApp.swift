import AppKit
import WebKit

@main
@MainActor
final class HumApp: NSObject, NSApplicationDelegate {
    private let appleMusic = AppleMusicPlayer()
    private var bridge: PlayerBridge!
    private let updater = MacUpdater()
    private var window: NSWindow!
    private var webView: WKWebView!

    static func main() {
        let app = NSApplication.shared
        let delegate = HumApp()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        if let url = Bundle.main.url(forResource: "Hum", withExtension: "icns"),
           let icon = NSImage(contentsOf: url) {
            app.applicationIconImage = icon
        }
        app.run()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let pageURL = Bundle.main.url(forResource: "index", withExtension: "html") else {
            let alert = NSAlert()
            alert.messageText = "Hum’s interface could not be loaded."
            alert.informativeText = "Rebuild the app to restore its bundled resources."
            alert.runModal()
            NSApp.terminate(nil)
            return
        }
        bridge = PlayerBridge(pageURL: pageURL, player: LocalPlayer())
        bridge.platformAction = { [weak self] action, command in self?.perform(action, command) ?? false }
        bridge.pageLoaded = { [weak self] in
            self?.publishFullScreen()
            self?.publishUpdate()
        }
        bridge.onScreen = { [weak self] in self?.window.isVisible ?? false }
        bridge.morePositions = { [weak self] in ["appleMusicPosition": self?.appleMusic.position ?? 0] }
        appleMusic.didChange = { [weak self] in
            guard let self else { return }
            self.bridge.send("appleMusicPlayback", self.appleMusic.snapshot())
        }
        appleMusic.choose = { [weak self] item, candidates in
            guard let self, self.bridge.ready else { return nil }
            return try? await self.webView.callAsyncJavaScript("return window.humUI.pickRecording(item, candidates)",
                arguments: ["item": item, "candidates": candidates], in: nil, contentWorld: .page) as? Int
        }
        appleMusic.didEnd = { [weak self] id in self?.bridge.send("appleMusicEnded", ["videoId": id]) }
        updater.updates.didChange = { [weak self] in self?.publishUpdate() }
        updater.start()
        installMenu()
        createWindow()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func createWindow() {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(bridge, name: "hum")
        configuration.setURLSchemeHandler(CoverScheme(player: bridge.player), forURLScheme: LocalPlayer.coverScheme)
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.underPageBackgroundColor = NSColor(srgbRed: 0.141, green: 0.145, blue: 0.153, alpha: 1)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1160, height: 780),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = "Hum"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.appearance = NSAppearance(named: .darkAqua)
        window.contentMinSize = NSSize(width: 720, height: 460)
        window.isRestorable = false
        window.isReleasedWhenClosed = false
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("Hum main window")
        // Full screen hides the window buttons, so the logo no longer needs to clear them.
        for name in [NSWindow.didEnterFullScreenNotification, NSWindow.didExitFullScreenNotification] {
            NotificationCenter.default.addObserver(forName: name, object: window, queue: .main) { [weak self] _ in
                Task { @MainActor in self?.publishFullScreen() }
            }
        }
        bridge.load(in: webView)
    }

    private func installMenu() {
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Hum", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(withTitle: "Check for Updates…", action: #selector(checkForUpdates), keyEquivalent: "").target = self
        appMenu.addItem(withTitle: "Settings…", action: #selector(openSettings), keyEquivalent: ",").target = self
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Hum", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Quit Hum", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        mainMenu.addItem(appItem)

        let fileItem = NSMenuItem()
        let fileMenu = NSMenu(title: "File")
        fileMenu.addItem(withTitle: "Import Audio…", action: #selector(importAudio), keyEquivalent: "o").target = self
        fileMenu.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        fileItem.submenu = fileMenu
        mainMenu.addItem(fileItem)

        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu
        mainMenu.addItem(editItem)

        let windowItem = NSMenuItem()
        let windowMenu = NSMenu(title: "Window")
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowItem.submenu = windowMenu
        mainMenu.addItem(windowItem)
        NSApp.windowsMenu = windowMenu
        NSApp.mainMenu = mainMenu
    }

    @objc private func openSettings() {
        window.makeKeyAndOrderFront(nil)
        if bridge.ready { webView.evaluateJavaScript("go('settings')") }
    }

    @objc private func checkForUpdates() {
        window.makeKeyAndOrderFront(nil)
        if bridge.ready { webView.evaluateJavaScript("actions.settingsSection({id: 'about'}); go('settings')") }
        updater.updates.check()
    }

    @objc private func importAudio() {
        if !window.isVisible { window.makeKeyAndOrderFront(nil) }
        bridge.player.importFiles()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { window.makeKeyAndOrderFront(nil) }
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        bridge.player.flushPendingChanges()
    }

    private func publishUpdate() { bridge.send("updateStatus", updater.updates.snapshot) }

    private func publishFullScreen() {
        bridge.send("fullScreen", ["on": window.styleMask.contains(.fullScreen)])
    }

    /// Actions only the Mac app has: its window's appearance and Apple Music.
    private func perform(_ action: String, _ command: [String: Any]) -> Bool {
        switch action {
        case "import": importAudio()
        case "checkUpdate": updater.updates.check()
        case "installUpdate": updater.install()
        case "appearance":
            let theme = command["theme"] as? String
            window.appearance = theme == "light" ? NSAppearance(named: .aqua)
                : theme == "dark" ? NSAppearance(named: .darkAqua) : nil
        case "playOnline", "stopOnline":
            appleMusic.stop(notify: false)
            return false
        case "volume":
            if let value = command["value"] as? Double, value.isFinite { appleMusic.setVolume(value) }
            return false
        case "playAppleMusic":
            if let videoId = command["id"] as? String,
               let title = command["title"] as? String,
               let artist = command["artist"] as? String {
                bridge.player.pauseIfPlaying()
                bridge.online.stop()
                appleMusic.setVolume(bridge.player.snapshot(includeCatalogue: false)["volume"] as? Double ?? 1)
                Task { @MainActor in
                    await appleMusic.play(videoId: videoId, title: title, artist: artist,
                                          durationMs: command["durationMs"] as? Double ?? 0)
                }
            }
        case "toggleAppleMusic":
            appleMusic.toggle()
        case "seekAppleMusic":
            if let value = command["value"] as? Double, value.isFinite {
                appleMusic.seek(value)
            }
        case "checkAppleMusic":
            let prompt = command["silent"] as? Bool != true
            Task { @MainActor in
                let (authorized, subscribed, hasLibrary, name) = await appleMusic.checkAuthorization(prompt: prompt)
                bridge.send("appleMusicStatus", [
                    "authorized": authorized,
                    "subscribed": subscribed,
                    "hasLibrary": hasLibrary,
                    "name": name as Any? ?? NSNull()
                ])
            }
        default: return false
        }
        return true
    }
}
