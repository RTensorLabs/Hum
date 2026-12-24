import AppKit
import WebKit

@main
@MainActor
final class HumApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    private let player = LocalPlayer()
    private let providers = ProviderRuntime()
    private lazy var online = OnlinePlayer(providers: providers)
    private let appleMusic = AppleMusicPlayer()
    private let nowPlaying = NowPlaying()
    private let updater = MacUpdater()
    private var window: NSWindow!
    private var webView: WKWebView!
    private var pageURL: URL!
    private var ready = false
    private var publishedCatalogue: Int?
    private var clock: Timer?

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
        self.pageURL = pageURL
        installMenu()
        createWindow()
        player.didChange = { [weak self] in self?.publishState() }
        player.didEnd = { [weak self] id in self?.send("localEnded", ["id": id]) }
        online.didChange = { [weak self] in
            guard let self else { return }
            self.send("onlinePlayback", self.online.snapshot())
        }
        online.didEnd = { [weak self] id in self?.send("onlineEnded", ["videoId": id]) }
        providers.reply = { [weak self] id, result in self?.send("providerReply", ["id": id, "result": result]) }
        providers.youtubeMetadata = { [weak self] metadata in
            if let id = metadata["videoId"] as? String, let ms = metadata["durationMs"] as? Double {
                self?.online.noteDuration(id, seconds: ms / 1000)
            }
            self?.send("youtubeMetadata", metadata)
        }
        providers.signedIn = { [weak self] name in self?.send("providerSignedIn", ["provider": name]) }
        providers.signInProblem = { [weak self] name, message in
            self?.send("providerSignInProblem", ["provider": name, "message": message])
        }
        appleMusic.didChange = { [weak self] in
            guard let self else { return }
            self.send("appleMusicPlayback", self.appleMusic.snapshot())
        }
        nowPlaying.command = { [weak self] name, position in
            self?.send("remote", ["command": name, "position": position as Any? ?? NSNull()])
        }
        appleMusic.choose = { [weak self] item, candidates in
            guard let self, self.ready else { return nil }
            return try? await self.webView.callAsyncJavaScript("return window.humUI.pickRecording(item, candidates)",
                arguments: ["item": item, "candidates": candidates], in: nil, contentWorld: .page) as? Int
        }
        nowPlaying.localCover = { [weak self] name in self?.player.cover(name) }
        appleMusic.didEnd = { [weak self] id in self?.send("appleMusicEnded", ["videoId": id]) }
        updater.updates.didChange = { [weak self] in
            guard let self else { return }
            self.send("updateStatus", self.updater.updates.snapshot)
        }
        updater.start()
        clock = Timer.scheduledTimer(timeInterval: 0.25, target: self,
                                     selector: #selector(publishPosition), userInfo: nil, repeats: true)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func createWindow() {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "hum")
        configuration.setURLSchemeHandler(CoverScheme(covers: { [weak self] name in self?.player.cover(name) }),
                                          forURLScheme: LocalPlayer.coverScheme)
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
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
        webView.loadFileURL(pageURL, allowingReadAccessTo: pageURL.deletingLastPathComponent())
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
        if ready { webView.evaluateJavaScript("go('settings')") }
    }

    @objc private func checkForUpdates() {
        window.makeKeyAndOrderFront(nil)
        if ready { webView.evaluateJavaScript("actions.settingsSection({id: 'about'}); go('settings')") }
        updater.updates.check()
    }

    @objc private func importAudio() {
        if !window.isVisible { window.makeKeyAndOrderFront(nil) }
        player.importFiles()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { window.makeKeyAndOrderFront(nil) }
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        player.flushPendingChanges()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.request.url == pageURL ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready = true
        publishedCatalogue = nil
        publishState()
        send("onlinePlayback", online.snapshot())
        send("updateStatus", updater.updates.snapshot)
        publishFullScreen()
    }

    private func publishFullScreen() {
        send("fullScreen", ["on": window.styleMask.contains(.fullScreen)])
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        webView.reload()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == pageURL,
              let command = message.body as? [String: Any],
              let action = command["action"] as? String else { return }

        switch action {
        case "import": importAudio()
        case "nowPlaying": nowPlaying.update(command)
        case "importFolder": player.importFiles(chooseFolder: true)
        case "appearance":
            let theme = command["theme"] as? String
            window.appearance = theme == "light" ? NSAppearance(named: .aqua)
                : theme == "dark" ? NSAppearance(named: .darkAqua) : nil
        case "provider":
            guard let name = command["provider"] as? String, let method = command["method"] as? String,
                  let id = command["id"] as? String, UUID(uuidString: id) != nil else { return }
            providers.call(name, id: id, method: method, args: command["args"] as? [String: Any] ?? [:])
        case "connectProvider":
            if let name = command["provider"] as? String { providers.connect(name) }
        case "verifyProvider", "disconnectProvider":
            guard let name = command["provider"] as? String, ["youtube", "spotify"].contains(name),
                  let id = command["id"] as? String, UUID(uuidString: id) != nil else { return }
            Task { @MainActor in
                if action == "verifyProvider" {
                    await providers.refreshConnection(name, id: id)
                } else {
                    await providers.disconnect(name)
                    send("providerReply", ["id": id, "result": [:] as [String: String]])
                }
            }
        case "playOnline":
            if let id = command["id"] as? String {
                player.pauseIfPlaying()
                appleMusic.stop(notify: false)
                online.setVolume(player.snapshot(includeCatalogue: false)["volume"] as? Double ?? 1)
                online.reportsHistory = command["history"] as? Bool ?? true
                online.play(id)
            }
        case "prefetchOnline":
            if let id = command["id"] as? String { online.prefetch(id) }
        case "openLink":
            // Only song pages on the two catalogues leave Hum, in the default browser.
            if let text = command["url"] as? String, let url = URL(string: text), url.scheme == "https",
               url.user == nil, url.port == nil, ["music.youtube.com", "open.spotify.com"].contains(url.host ?? "") {
                NSWorkspace.shared.open(url)
            }
        case "copyText":
            if let text = command["text"] as? String, text.count <= 512 {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(text, forType: .string)
            }
        case "checkUpdate": updater.updates.check()
        case "installUpdate": updater.install()
        case "clearAudioCache": online.clearCache()
        case "stopOnline":
            online.stop()
            appleMusic.stop(notify: false)
        case "toggleOnline": online.toggle()
        case "play":
            if online.videoID != nil { online.stop() }
            if let id = command["id"] as? String { player.play(id, then: command["remaining"] as? [String] ?? []) }
        case "playMatch":
            // An online song that is also on this Mac: the online queue goes on after it.
            if online.videoID != nil { online.stop() }
            if let id = command["id"] as? String { player.playAlone(id) }
        case "playQueued":
            if online.videoID != nil { online.stop() }
            if let index = command["index"] as? Int { player.playQueued(at: index) }
        case "toggle":
            player.toggle()
        case "next":
            player.next()
        case "previous":
            player.previous()
        case "seek":
            if let value = command["value"] as? Double, value.isFinite { player.seek(value) }
        case "seekOnline":
            if let value = command["value"] as? Double, value.isFinite { online.seek(value) }
        case "volume":
            if let value = command["value"] as? Double, value.isFinite {
                player.setVolume(value)
                online.setVolume(value)
                appleMusic.setVolume(value)
            }
        case "surroundMode":
            if let id = command["id"] as? String, let value = command["value"] as? String,
               let mode = SurroundMode(rawValue: value) { player.setSurroundMode(mode, for: id) }
        case "enqueue":
            if let id = command["id"] as? String { player.enqueue(id, next: command["next"] as? Bool ?? false) }
        case "remove":
            if let index = command["index"] as? Int { player.removeFromQueue(at: index) }
        case "clear": player.clearQueue()
        case "move":
            if let from = command["from"] as? Int, let to = command["to"] as? Int {
                player.moveInQueue(from: from, to: to)
            }
        case "playAppleMusic":
            if let videoId = command["id"] as? String,
               let title = command["title"] as? String,
               let artist = command["artist"] as? String {
                player.pauseIfPlaying()
                online.stop()
                appleMusic.setVolume(player.snapshot(includeCatalogue: false)["volume"] as? Double ?? 1)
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
                send("appleMusicStatus", [
                    "authorized": authorized,
                    "subscribed": subscribed,
                    "hasLibrary": hasLibrary,
                    "name": name as Any? ?? NSNull()
                ])
            }
        default: break
        }
    }

    private func send(_ method: String, _ value: [String: Any]) {
        guard ready, let data = try? JSONSerialization.data(withJSONObject: value),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.humUI.\(method)(\(json))")
    }

    private func publishState() {
        guard ready else { return }
        let revision = player.catalogueRevision
        send("update", player.snapshot(includeCatalogue: publishedCatalogue != revision))
        publishedCatalogue = revision
    }

    @objc private func publishPosition() {
        guard ready, window.isVisible else { return }
        send("tick", [
            "position": player.position,
            "onlinePosition": online.position,
            "appleMusicPosition": appleMusic.position
        ])
    }
}

/// Serves the covers of imported songs to Hum's own page, so they never travel inside its HTML.
@MainActor
final class CoverScheme: NSObject, WKURLSchemeHandler {
    private let covers: (String) -> Data?
    init(covers: @escaping (String) -> Data?) { self.covers = covers }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url, let data = covers(url.lastPathComponent) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(URLResponse(url: url, mimeType: "image/jpeg", expectedContentLength: data.count, textEncodingName: nil))
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {} // Answered at once, so there is nothing to stop.
}
