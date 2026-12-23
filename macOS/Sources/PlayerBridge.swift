import WebKit

/// Connects Hum's page to the players and accounts. Shared by the Mac and iPhone apps: each app owns
/// the web view on screen and adds the actions only its own platform has.
@MainActor
final class PlayerBridge: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    let player: LocalPlayer
    let providers = ProviderRuntime()
    private(set) lazy var online = OnlinePlayer(providers: providers)
    let nowPlaying = NowPlaying()
    let pageURL: URL
    private(set) weak var webView: WKWebView?
    private(set) var ready = false
    private var publishedCatalogue: Int?
    private var clock: Timer?

    /// The app's own actions, tried first. Return true when the action needs nothing more.
    var platformAction: ((String, [String: Any]) -> Bool)?
    /// The page finished loading and can take events.
    var pageLoaded: (() -> Void)?
    /// Positions are only sent while someone can see them.
    var onScreen: () -> Bool = { true }
    /// Something about playback changed; the iPhone app keeps itself awake between songs with these.
    var playbackChanged: (() -> Void)?
    var songEnded: (() -> Void)?
    /// More players' positions for the clock.
    var morePositions: () -> [String: Any] = { [:] }

    init(pageURL: URL, player: LocalPlayer) {
        self.pageURL = pageURL
        self.player = player
        super.init()
        player.didChange = { [weak self] in self?.publishState() }
        player.didEnd = { [weak self] id in
            self?.songEnded?()
            self?.send("localEnded", ["id": id])
        }
        online.didChange = { [weak self] in
            guard let self else { return }
            self.send("onlinePlayback", self.online.snapshot())
            self.playbackChanged?()
        }
        online.didEnd = { [weak self] id in
            self?.songEnded?()
            self?.send("onlineEnded", ["videoId": id])
        }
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
        nowPlaying.localCover = { [weak self] name in self?.player.cover(name) }
        nowPlaying.command = { [weak self] name, position in
            // The page's clock stands still while Hum is out of sight, and Previous depends on it.
            self?.publishPosition()
            self?.send("remote", ["command": name, "position": position as Any? ?? NSNull()])
        }
    }

    /// Show Hum's page in a web view whose configuration has this bridge as its "hum" message handler.
    func load(in webView: WKWebView) {
        self.webView = webView
        webView.navigationDelegate = self
        webView.loadFileURL(pageURL, allowingReadAccessTo: pageURL.deletingLastPathComponent())
        clock = Timer.scheduledTimer(timeInterval: 0.25, target: self,
                                     selector: #selector(tick), userInfo: nil, repeats: true)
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
        pageLoaded?()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        webView.reload()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == pageURL,
              let command = message.body as? [String: Any],
              let action = command["action"] as? String else { return }
        if platformAction?(action, command) == true { return }

        switch action {
        case "import": player.importFiles()
        case "importFolder": player.importFiles(chooseFolder: true)
        case "nowPlaying": nowPlaying.update(command)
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
                Platform.open(url)
            }
        case "copyText":
            if let text = command["text"] as? String, text.count <= 512 { Platform.copy(text) }
        case "clearAudioCache": online.clearCache()
        case "stopOnline": online.stop()
        case "toggleOnline": online.toggle()
        case "play":
            if online.videoID != nil { online.stop() }
            if let id = command["id"] as? String { player.play(id, then: command["remaining"] as? [String] ?? []) }
        case "playMatch":
            // An online song that is also in the local library: the online queue goes on after it.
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
        default: break
        }
    }

    func send(_ method: String, _ value: [String: Any]) {
        guard ready, let data = try? JSONSerialization.data(withJSONObject: value),
              let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.humUI.\(method)(\(json))")
    }

    private func publishState() {
        guard ready else { return }
        let revision = player.catalogueRevision
        send("update", player.snapshot(includeCatalogue: publishedCatalogue != revision))
        publishedCatalogue = revision
    }

    @objc private func tick() {
        if ready, onScreen() { publishPosition() }
    }

    func publishPosition() {
        send("tick", ["position": player.position, "onlinePosition": online.position]
            .merging(morePositions()) { $1 })
    }
}

/// Serves the covers of imported songs to Hum's own page, so they never travel inside its HTML.
@MainActor
final class CoverScheme: NSObject, WKURLSchemeHandler {
    private weak var player: LocalPlayer?
    init(player: LocalPlayer) { self.player = player }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url, let data = player?.cover(url.lastPathComponent) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(URLResponse(url: url, mimeType: "image/jpeg", expectedContentLength: data.count, textEncodingName: nil))
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {} // Answered at once, so there is nothing to stop.
}
