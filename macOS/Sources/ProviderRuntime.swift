import Foundation
import WebKit

private final class ProviderTransport: NSObject, URLSessionTaskDelegate {
    static func permits(_ url: URL) -> Bool {
        guard url.scheme == "https", url.user == nil, url.password == nil,
              url.port == nil || url.port == 443 else { return false }
        return ["music.youtube.com", "www.youtube.com", "youtubei.googleapis.com",
                "www.youtube-nocookie.com", "www.gstatic.com"].contains(url.host ?? "")
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        // Report redirects to the shared engine and avoid forwarding an account header.
        completionHandler(nil)
    }
}

@MainActor
final class ProviderRuntime: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    private var engine: WKWebView?
    private var enginePage: URL?
    private var engineReady = false
    private var pending: [String: (String, [String: Any])] = [:]
    private var activeYouTubeCalls = Set<String>()
    private var internalReplies: [String: ([String: Any]) -> Void] = [:]
    private var networkTasks: [String: Task<Void, Never>] = [:]
    private let network: URLSession = {
        let settings = URLSessionConfiguration.ephemeral
        settings.httpShouldSetCookies = false
        settings.httpCookieStorage = nil
        settings.urlCredentialStorage = nil
        settings.timeoutIntervalForRequest = 22
        settings.timeoutIntervalForResource = 24
        return URLSession(configuration: settings, delegate: ProviderTransport(), delegateQueue: nil)
    }()
    private var youtubeSession = ""
    private var youtubeCookie: String?
    private let browserAgent = Platform.browserAgent
    private var spotify: WKWebView?
    private var spotifyWindow: SignInWindow?
    private var youtubeWindow: SignInWindow?
    private var youtubeAccount: WKWebView?
    private var youtubeRestore: Task<Void, Never>?
    private var youtubeRestoreAttempted = false
    /// The saved session could not be read (offline at launch, for example), so Verify tries again.
    private var youtubeRestoreFailed = false
    private var verifyingYouTube = Set<String>()
    /// Verifications that have already had the saved sign-in read afresh.
    private var renewedYouTube = Set<String>()
    private let youtubeRestoreKey = "HumRestoreYouTubeSession"
    private var spotifyReady = false
    /// The Spotify page is on its way; every load ends in `drainSpotify`.
    private var spotifyLoading = false
    private var spotifyWaiting: [String: (String, [String: Any])] = [:]
    private var spotifyWatch: Task<Void, Never>?
    /// Seconds for Spotify's page to open, and then for it to answer; Providers.js waits a little longer than both.
    private static let spotifyPageLimit: TimeInterval = 60
    private static let spotifyAnswerLimit: TimeInterval = 35
    private var spotifyCalls = Set<String>()
    private let webData = WKWebsiteDataStore.default()
    private var spotifySigningIn = false
    private var keptInHum: URL?
    var reply: ((String, [String: Any]) -> Void)?
    var youtubeMetadata: (([String: Any]) -> Void)?
    /// Sign-in inside Hum finished: the window closed itself and Settings should verify the account.
    var signedIn: ((String) -> Void)?
    /// Sign-in ended without a connection, with a short reason for Settings.
    var signInProblem: ((String, String) -> Void)?

    private func startEngine() {
        guard engine == nil, let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "engine") else { return }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "youtube")
        let source = """
        (() => {
          const call = (action, args) => window.webkit.messageHandlers.youtube.postMessage({action, args});
          globalThis.MusicNative = Object.freeze({
            locale: () => JSON.stringify({language: navigator.language.split('-')[0], country: navigator.language.split('-')[1], userAgent: navigator.userAgent, desktop: true}),
            loadSession: () => session,
            event: (...args) => call("event", args), result: (...args) => call("result", args),
            http: (...args) => call("http", args), cancelHttp: (...args) => call("cancel", args),
            proof: id => globalThis.musicProofResult(id, {error: "Use the YouTube Music player for this recording"})
          });
          let session = SESSION_VALUE;
        })();
        """.replacingOccurrences(of: "SESSION_VALUE", with: Self.json([youtubeSession]).dropFirst().dropLast().description)
        config.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let view = WKWebView(frame: .zero, configuration: config)
        view.customUserAgent = browserAgent
        engine = view
        enginePage = page
        Platform.keepRunning(view)
        view.navigationDelegate = self
        view.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    }

    func call(_ provider: String, id: String, method: String, args: [String: Any]) {
        if provider == "spotify" {
            guard ["profile", "home", "collection", "library", "playlists", "radio", "search"].contains(method) else {
                fail(id, "Hum does not support this Spotify request.")
                return
            }
            if spotifyReady { spotifyCall(id, method: method, args: args) }
            else if spotifyWindow != nil, !spotifyLoading {
                fail(id, "Finish Spotify sign-in and verify the connection in Settings.")
            } else {
                spotifyWaiting[id] = (method, args)
                // A page that failed to load, or stopped at sign-in, is opened again.
                if !spotifyLoading { openSpotify(show: false) }
            }
        } else {
            guard provider == "youtube",
                  ["verify-session", "home", "search", "search-songs", "search-videos", "search-playlists", "music-library",
                   "resolve", "confirm-playback", "explore", "browse", "collection", "radio", "related",
                   "playlists", "playlist-tracks", "playlist-create", "playlist-rename", "playlist-delete",
                   "playlist-add", "playlist-remove", "rate-song", "report-playback"].contains(method) else {
                fail(id, "Hum does not support this request.")
                return
            }
            if engineReady { youtubeCall(id, method: method, args: args) }
            else {
                pending[id] = (method, args)
                if youtubeRestore != nil { return }
                if !youtubeRestoreAttempted, UserDefaults.standard.bool(forKey: youtubeRestoreKey) {
                    restoreYouTube()
                } else {
                    startEngine()
                    if engine == nil {
                        pending.removeValue(forKey: id)
                        Task { @MainActor in self.fail(id, "The YouTube Music engine is missing. Rebuild Hum to restore it.") }
                    }
                }
            }
        }
    }

    private func youtubeCall(_ id: String, method: String, args: [String: Any]) {
        activeYouTubeCalls.insert(id)
        engine?.callAsyncJavaScript("await musicCall(id, method, args)", arguments: ["id": id, "method": method, "args": args],
                                    in: nil, in: .page) { [weak self] result in
            if case .failure = result, self?.activeYouTubeCalls.remove(id) != nil {
                self?.fail(id, "YouTube Music could not complete this request.")
            }
        }
    }

    func youtubeRequest(_ method: String, args: [String: Any], completion: (([String: Any]) -> Void)? = nil) -> String {
        let id = UUID().uuidString
        internalReplies[id] = completion ?? { _ in }
        call("youtube", id: id, method: method, args: args)
        return id
    }

    func cancelYouTubeRequest(_ id: String) {
        internalReplies.removeValue(forKey: id)
        pending.removeValue(forKey: id)
        activeYouTubeCalls.remove(id)
    }

    private func spotifyCall(_ id: String, method: String, args: [String: Any]) {
        let input = ["id": id, "operation": method, "args": args] as [String: Any]
        guard let page = spotify else { fail(id, "Spotify could not load the catalogue. Reconnect in Settings."); return }
        spotifyCalls.insert(id)
        // Held weakly: after Disconnect the signed-in page has to go, whatever it was still answering.
        Task { @MainActor [weak self, weak page] in
            try? await Task.sleep(for: .seconds(Self.spotifyAnswerLimit))
            guard let self, self.spotifyCalls.remove(id) != nil else { return }
            // A page that stopped answering is opened again for the next request.
            if let page, self.spotify === page { self.spotifyReady = false }
            self.fail(id, "Spotify took too long to respond. Check your connection and retry.")
        }
        page.callAsyncJavaScript("return await humSpotifyCatalogue(raw)", arguments: ["raw": Self.json(input)],
                                     in: nil, in: .page) { [weak self, weak page] result in
            guard self?.spotifyCalls.remove(id) != nil else { return }
            if case let .success(value) = result, let data = value as? String, let message = Self.decode(data) {
                if let output = message["result"] as? [String: Any], message["ok"] as? Bool == true {
                    self?.reply?(id, output)
                } else {
                    self?.fail(id, (message["error"] as? String == "AUTH_REQUIRED")
                               ? "Connect Spotify in Settings to continue." : "Spotify could not return this catalogue. Reconnect or retry.")
                }
            } else {
                if let page, self?.spotify === page { self?.spotifyReady = false }
                self?.fail(id, "Spotify could not load the catalogue. Reconnect in Settings.")
            }
        }
    }

    private func finish(_ id: String, _ result: [String: Any]) {
        if let completion = internalReplies.removeValue(forKey: id) { completion(result) }
        else { reply?(id, result) }
    }

    private func fail(_ id: String, _ message: String) { finish(id, ["error": ["message": message]]) }

    func pauseWebPlayback() {
        youtubeAccount?.pauseAllMediaPlayback(completionHandler: nil)
    }

    func connect(_ provider: String) {
        if provider == "spotify" { openSpotify(show: true) }
        if provider == "youtube" {
            if let youtubeWindow { youtubeWindow.show(); return }
            let view = youtubeAccount ?? browser()
            youtubeAccount = view
            youtubeRestore?.cancel()
            youtubeRestore = nil
            view.load(URLRequest(url: Self.youtubeLogin))
            youtubeWindow = SignInWindow(view, title: "Sign in to YouTube Music") { [weak self] in
                guard let self else { return }
                self.pauseWebPlayback()
                self.youtubeWindow = nil
                if let view = self.youtubeAccount { Platform.keepRunning(view) }
            }
        }
    }

    func refreshConnection(_ provider: String, id: String) async {
        if provider == "spotify" {
            call(provider, id: id, method: "profile", args: [:])
            return
        }
        if provider == "youtube", youtubeWindow == nil, youtubeRestoreFailed {
            resetYouTube()
            youtubeRestoreAttempted = false
            verifyingYouTube.insert(id)
            call(provider, id: id, method: "verify-session", args: [:])
            return
        }
        // At launch, or while the saved session is still loading, verify through the restored session.
        if provider == "youtube", youtubeWindow == nil, youtubeAccount == nil || youtubeRestore != nil {
            verifyingYouTube.insert(id)
            call(provider, id: id, method: "verify-session", args: [:])
            return
        }
        guard provider == "youtube", let view = youtubeAccount, let session = await captureYouTube(view) else {
            fail(id, "Finish signing in on YouTube Music, then verify the connection here.")
            return
        }
        youtubeRestore?.cancel()
        youtubeRestore = nil
        youtubeRestoreAttempted = true
        youtubeRestoreFailed = false
        resetYouTube()
        configureYouTube(session)
        verifyingYouTube.insert(id)
        call(provider, id: id, method: "verify-session", args: [:])
    }

    private func restoreYouTube() {
        youtubeRestoreAttempted = true
        youtubeRestoreFailed = false
        let view = youtubeAccount ?? browser()
        youtubeAccount = view
        view.load(URLRequest(url: URL(string: "https://music.youtube.com/")!))
        youtubeRestore = Task { @MainActor [weak self, weak view] in
            var restored = false
            for _ in 0..<30 {
                try? await Task.sleep(for: .milliseconds(300))
                guard !Task.isCancelled, let self, let view, self.youtubeAccount === view else { return }
                if let session = await self.captureYouTube(view) {
                    guard !Task.isCancelled else { return }
                    self.configureYouTube(session)
                    restored = true
                    break
                }
            }
            guard !Task.isCancelled else { return }
            self?.youtubeRestore = nil
            self?.youtubeRestoreFailed = !restored
            self?.startEngine()
        }
    }

    private func captureYouTube(_ view: WKWebView) async -> [String: Any]? {
        guard view.url?.host == "music.youtube.com" else { return nil }
        let cookies = await webData.httpCookieStore.allCookies()
        let names = ["SAPISID", "__Secure-3PAPISID", "__Secure-1PAPISID", "SID", "HSID", "SSID", "APISID",
                     "__Secure-1PSID", "__Secure-3PSID", "SIDCC", "__Secure-1PSIDTS", "__Secure-3PSIDTS"]
        let sessionCookies = cookies.filter {
            [".youtube.com", "youtube.com", "music.youtube.com"].contains($0.domain) && names.contains($0.name)
        }
        guard sessionCookies.contains(where: { ["SAPISID", "__Secure-3PAPISID"].contains($0.name) }) else {
            return nil
        }
        let script = """
        const c = window.ytcfg?.data_ || {};
        return {visitorData: c.VISITOR_DATA || c.INNERTUBE_CONTEXT?.client?.visitorData || "",
          clientVersion: c.INNERTUBE_CLIENT_VERSION || "", dataSyncId: c.DATASYNC_ID || "",
          authUser: Number(c.SESSION_INDEX) || 0, playerScript: c.PLAYER_JS_URL || ""};
        """
        guard var session = (try? await view.callAsyncJavaScript(script, arguments: [:], in: nil, contentWorld: .page)) as? [String: Any],
              let visitor = session["visitorData"] as? String, !visitor.isEmpty,
              view.url?.host == "music.youtube.com" else {
            return nil
        }
        session["kind"] = "youtube-web"
        session["cookie"] = sessionCookies.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
        return session
    }

    private func configureYouTube(_ session: [String: Any]) {
        youtubeCookie = session["cookie"] as? String
        youtubeSession = Self.json(session)
        // The page has given what it was opened for. Kept, it would go on using memory and the network unseen.
        if youtubeWindow == nil {
            youtubeAccount?.stopLoading()
            if let youtubeAccount { Platform.stopRunning(youtubeAccount) }
            youtubeAccount = nil
        }
    }

    func disconnect(_ provider: String) async {
        if provider == "spotify" {
            spotify?.stopLoading()
            if let spotify { Platform.stopRunning(spotify) }
            spotifyWatch?.cancel()
            spotifyReady = false
            spotify = nil
            spotifyWindow?.close()
            spotifyWindow = nil
            drainSpotify("Spotify was disconnected.")
            let unanswered = spotifyCalls
            spotifyCalls.removeAll()
            for id in unanswered { fail(id, "Spotify was disconnected.") }
        } else {
            youtubeAccount?.stopLoading()
            youtubeWindow?.close()
            youtubeWindow = nil
            if let youtubeAccount { Platform.stopRunning(youtubeAccount) }
            youtubeAccount = nil
            youtubeRestore?.cancel()
            youtubeRestore = nil
            youtubeRestoreFailed = false
            UserDefaults.standard.removeObject(forKey: youtubeRestoreKey)
            resetYouTube()
        }
        let records = await webData.dataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes())
        let matching = records.filter { Self.signInData($0.displayName, spotify: provider == "spotify") }
        await webData.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: matching)
    }

    /// Sites whose cookies and storage a sign-in leaves behind. YouTube signs in through Google, so removing
    /// only YouTube's own data would let the next sign-in continue without a password.
    private static func signInData(_ site: String, spotify: Bool) -> Bool {
        let domains = spotify ? ["spotify.com", "apple.com", "facebook.com"] : ["youtube.com"] + googleDomains.map { "google." + $0 }
        return domains.contains { site == $0 || site.hasSuffix("." + $0) }
    }

    private func resetYouTube() {
        engine?.stopLoading()
        engine?.configuration.userContentController.removeScriptMessageHandler(forName: "youtube")
        if let engine { Platform.stopRunning(engine) }
        engine = nil
        engineReady = false
        youtubeSession = ""
        youtubeCookie = nil
        verifyingYouTube.removeAll()
        for task in networkTasks.values { task.cancel() }
        networkTasks.removeAll()
        let waiting = Set(pending.keys).union(activeYouTubeCalls)
        pending.removeAll()
        activeYouTubeCalls.removeAll()
        for id in waiting { fail(id, "The YouTube Music session changed. Try again.") }
    }

    private static let youtubeLogin = URL(string: "https://accounts.google.com/ServiceLogin?service=youtube&passive=true&continue="
        + "https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Ddesktop%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F")!
    private static let spotifyLogin = URL(string: "https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F")!

    /// Google, Facebook and Apple refuse sign-in inside an app's web view, so Spotify's buttons for
    /// them are hidden, leaving email, phone number and one-time code (as on Android).
    private static let hideEmbeddedProviders = """
    (function(){
    if(location.hostname!=="accounts.spotify.com"||window.__humHide)return;window.__humHide=true;
    var re=/(continue|sign|log)\\s*(in\\s*)?(up\\s*)?(with|using)\\s+(google|facebook|apple)|^\\s*(google|facebook|apple)\\s*$/i;
    function hide(){document.querySelectorAll('button,a,[role=button]').forEach(function(e){
    var t=(e.innerText||e.getAttribute('aria-label')||'').trim();
    var id=(e.getAttribute('data-testid')||'')+' '+(e.id||'');
    if((t.length<40&&re.test(t))||/(google|facebook|apple)[-_ ]?(login|signin|sign-in|button)/i.test(id)){var n=e.closest('li')||e;n.style.display='none';}});}
    hide();new MutationObserver(hide).observe(document.documentElement,{childList:true,subtree:true});})();
    """

    private func browser(spotify: Bool = false) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = webData
        config.mediaTypesRequiringUserActionForPlayback = .all
        if spotify {
            config.userContentController.addUserScript(WKUserScript(source: Self.hideEmbeddedProviders,
                                                                    injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        let view = WKWebView(frame: .zero, configuration: config)
        // Google turns away sign-in from a page that does not identify as a full browser.
        view.customUserAgent = browserAgent
        view.navigationDelegate = self
        Platform.keepRunning(view)
        return view
    }

    private static func secure(_ url: URL) -> Bool {
        url.scheme == "https" && url.user == nil && url.password == nil && (url.port == nil || url.port == 443)
    }

    /// Google's own list of its search domains (www.google.com/supported_domains), without "google.".
    /// Other country endings of google.* belong to someone else.
    private static let googleDomains = Set("""
        ad ae al am as at az ba be bf bg bi bj bs bt by ca cat cd cf cg ch ci cl cm cn co.ao co.bw co.ck co.cr \
        co.id co.il co.in co.jp co.ke co.kr co.ls co.ma co.mz co.nz co.th co.tz co.ug co.uk co.uz co.ve co.vi \
        co.za co.zm co.zw com com.af com.ag com.ar com.au com.bd com.bh com.bn com.bo com.br com.bz com.co com.cu \
        com.cy com.do com.ec com.eg com.et com.fj com.gh com.gi com.gt com.hk com.jm com.kh com.kw com.lb com.ly \
        com.mm com.mt com.mx com.my com.na com.ng com.ni com.np com.om com.pa com.pe com.pg com.ph com.pk com.pr \
        com.py com.qa com.sa com.sb com.sg com.sl com.sv com.tj com.tr com.tw com.ua com.uy com.vc com.vn cv cz \
        de dj dk dm dz ee es fi fm fr ga ge gg gl gm gr gy hn hr ht hu ie im iq is it je jo kg ki kz la li lk lt \
        lu lv md me mg mk ml mn mu mv mw ne nl no nr nu pl pn ps pt ro rs ru rw sc se sh si sk sm sn so sr st td \
        tg tl tm tn to tt vu ws
        """.split(separator: " ").map(String.init))

    private static func googleHost(_ service: String, _ host: String) -> Bool {
        let prefix = service + ".google."
        return host.hasPrefix(prefix) && googleDomains.contains(String(host.dropFirst(prefix.count)))
    }

    private static func googleAccounts(_ host: String) -> Bool { googleHost("accounts", host) }

    /// Google's pages for a sign-in it will not complete here ("This browser or app may not be secure").
    private static func refusedByGoogle(_ url: URL) -> Bool {
        guard secure(url), googleAccounts(url.host?.lowercased() ?? "") else { return false }
        let path = url.path
        return path.contains("/signin/rejected") || path.hasPrefix("/signin/oauth/error") || path.hasPrefix("/o/oauth2/error")
    }

    /// Hosts a sign-in may pass through, mirroring Android's sign-in pages.
    private static func signInAllowed(_ url: URL, spotify: Bool) -> Bool {
        guard secure(url), let host = url.host?.lowercased() else { return false }
        if spotify, host == "spotify.com" || host.hasSuffix(".spotify.com") { return true }
        if !spotify, ["music.youtube.com", "www.youtube.com", "m.youtube.com", "youtube.com", "consent.youtube.com"].contains(host) { return true }
        let google = ["accounts.google.com", "consent.google.com", "myaccount.google.com", "gds.google.com", "accounts.youtube.com"]
        if google.contains(host) || googleAccounts(host) { return true }
        if googleHost("www", host), url.path.hasPrefix("/accounts/") { return true }
        return spotify && ["appleid.apple.com", "account.apple.com", "idmsa.apple.com", "www.facebook.com", "m.facebook.com",
                           "web.facebook.com", "mbasic.facebook.com", "facebook.com"].contains(host)
    }

    private func finishYouTubeSignIn(_ view: WKWebView) {
        guard youtubeWindow != nil, view === youtubeAccount, view.url?.host == "music.youtube.com" else { return }
        Task { @MainActor [weak self, weak view] in
            guard let self, let view, await self.captureYouTube(view) != nil, view === self.youtubeAccount,
                  let window = self.youtubeWindow else { return }
            window.close()
            self.signedIn?("youtube")
        }
    }

    private func finishSpotifySignIn() {
        guard spotifySigningIn, spotifyWindow != nil else { return }
        webData.httpCookieStore.getAllCookies { [weak self] cookies in
            Task { @MainActor in
                guard let self, self.spotifySigningIn, let window = self.spotifyWindow,
                      cookies.contains(where: { $0.name == "sp_dc" && $0.domain.hasSuffix("spotify.com") && !$0.value.isEmpty })
                else { return }
                self.spotifySigningIn = false
                window.close()
                self.signedIn?("spotify")
            }
        }
    }

    private func openSpotify(show: Bool) {
        if spotify == nil { spotify = browser(spotify: true) }
        if !show {
            spotifyLoading = true
            Task { @MainActor [weak self] in
                let rules = await Self.catalogueRules()
                guard let self, let view = self.spotify, self.spotifyWindow == nil else { return }
                let controller = view.configuration.userContentController
                controller.removeAllContentRuleLists()
                if let rules { controller.add(rules) }
                view.load(URLRequest(url: URL(string: "https://open.spotify.com/")!))
            }
        } else if let spotify {
            if let spotifyWindow { spotifyWindow.show(); return }
            spotify.configuration.userContentController.removeAllContentRuleLists()
            spotifySigningIn = true
            spotifyLoading = true
            spotifyWindow = SignInWindow(spotify, title: "Sign in to Spotify") { [weak self] in
                guard let self else { return }
                self.spotifyWindow = nil
                self.spotifySigningIn = false
                if let view = self.spotify { Platform.keepRunning(view) }
            }
            spotify.load(URLRequest(url: Self.spotifyLogin))
        }
    }

    /// The catalogue needs Spotify's own scripts and styles; its trackers, ads, fonts and pictures only delay the first answer.
    private static func catalogueRules() async -> WKContentRuleList? {
        let own = ["spotify", "spotifycdn"].map {
            #"{"trigger":{"url-filter":"^https://([a-z0-9-]+\\.)*\#($0)\\.com[:/]"},"action":{"type":"ignore-previous-rules"}}"#
        }.joined(separator: ",")
        let rules = #"[{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},\#(own),{"trigger":{"url-filter":".*","resource-type":["image","font","media"]},"action":{"type":"block"}}]"#
        return try? await WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "hum-spotify-catalogue", encodedContentRuleList: rules)
    }

    /// Puts the catalogue script in as soon as Spotify's page can run it. Waiting for everything the page goes on
    /// to load took longer than a request may on a slow connection.
    private func watchSpotify() {
        spotifyWatch?.cancel()
        spotifyWatch = Task { @MainActor [weak self] in
            let limit = Date.now + Self.spotifyPageLimit
            while Date.now < limit {
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled, let self, let view = self.spotify, !self.spotifyReady else { return }
                let ready = try? await view.evaluateJavaScript("location.origin === 'https://open.spotify.com' && document.readyState !== 'loading'") as? Bool
                guard !Task.isCancelled else { return }
                if ready == true { self.attachSpotify(view); return }
            }
            guard let self, !self.spotifyReady, self.spotifyWindow == nil else { return }
            self.spotify?.stopLoading()
            self.drainSpotify("Spotify took too long to open. Check your connection and retry.")
        }
    }

    private func attachSpotify(_ webView: WKWebView) {
        guard let asset = Bundle.main.url(forResource: "catalogue", withExtension: "js", subdirectory: "spotify"),
              let script = try? String(contentsOf: asset, encoding: .utf8) else {
            drainSpotify("Spotify’s catalogue is missing. Rebuild Hum to restore it.")
            return
        }
        webView.evaluateJavaScript("if (typeof window.humSpotifyCatalogue !== 'function') { window.humSpotifyCatalogue = "
            + script + "\n } void 0;") { [weak self, weak webView] _, error in
            guard let self, let webView, webView === self.spotify, webView.url?.host == "open.spotify.com" else { return }
            self.spotifyReady = error == nil
            self.drainSpotify(error == nil ? nil : "Spotify did not expose its catalogue.")
            if error == nil { self.finishSpotifySignIn() }
        }
    }

    private func drainSpotify(_ error: String? = nil) {
        spotifyLoading = false
        let calls = spotifyWaiting
        spotifyWaiting.removeAll()
        for (id, call) in calls {
            if let error { fail(id, error) } else { spotifyCall(id, method: call.0, args: call.1) }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if webView === engine { decisionHandler(url == enginePage ? .allow : .cancel); return }
        let mainFrame = action.targetFrame?.isMainFrame ?? true
        if !mainFrame {
            // Embedded frames (captcha, consent, passkey helpers) may load any secure page.
            decisionHandler(Self.secure(url) || ["about", "blob", "data"].contains(url.scheme ?? "") ? .allow : .cancel)
            return
        }
        if Self.refusedByGoogle(url) {
            let provider = webView === spotify ? "spotify" : "youtube"
            signInProblem?(provider, provider == "spotify"
                ? "Google won’t sign in here. Use your Spotify email or phone number instead."
                : "Google refused this sign-in. Close the window and try again.")
        }
        let allowed = Self.signInAllowed(url, spotify: webView === spotify)
        if !allowed, Self.secure(url), action.navigationType == .linkActivated {
            // Help and privacy links leave the sign-in flow: show them in the default browser.
            Platform.open(url)
        }
        if allowed, action.targetFrame == nil {
            decisionHandler(.cancel)
            webView.load(action.request)
            return
        }
        if allowed, Platform.opensAppLinks, entersApp(action, in: webView, url: url) {
            // An iPhone with the Spotify or YouTube app would hand this step of the sign-in to that app.
            // A page the app itself loads stays in Hum, so load it that way.
            keptInHum = url
            decisionHandler(.cancel)
            webView.load(action.request)
            return
        }
        decisionHandler(allowed ? .allow : .cancel)
    }

    private func entersApp(_ action: WKNavigationAction, in webView: WKWebView, url: URL) -> Bool {
        guard (webView === spotify ? spotifyWindow : youtubeWindow) != nil, url != keptInHum,
              action.request.httpMethod == "GET", webView.url?.host != url.host else { return false }
        return ["open.spotify.com", "music.youtube.com", "www.youtube.com", "m.youtube.com", "youtube.com"].contains(url.host ?? "")
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        if webView === spotify {
            spotifyReady = false
            spotifyLoading = true
            watchSpotify()
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === youtubeAccount { finishYouTubeSignIn(webView) }
        guard webView === spotify, !spotifyReady else { return }
        if webView.url?.host == "open.spotify.com" { attachSpotify(webView) }
        else { drainSpotify("Finish Spotify sign-in and verify the connection in Settings.") }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // 102: Hum itself stopped this load (see decidePolicyFor), usually to load it another way.
        if webView === spotify, !spotifyReady, ![NSURLErrorCancelled, 102].contains((error as NSError).code) {
            spotifyWatch?.cancel()
            drainSpotify("Could not open Spotify. Check your connection and retry.")
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        self.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView === engine {
            let session = youtubeSession, cookie = youtubeCookie
            resetYouTube()
            youtubeSession = session
            youtubeCookie = cookie
        } else if webView === spotify {
            spotifyReady = false
            drainSpotify("Spotify stopped responding. Retry to reload the catalogue.")
            webView.reload()
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let engine, message.webView === engine, message.frameInfo.isMainFrame,
              message.frameInfo.request.url == enginePage,
              let data = message.body as? [String: Any], let action = data["action"] as? String,
              let args = data["args"] as? [String], let id = args.first else { return }

        switch action {
        case "event" where id == "ready":
            engineReady = true
            let calls = pending
            pending.removeAll()
            for (id, call) in calls { youtubeCall(id, method: call.0, args: call.1) }
        case "event" where id == "metadata" && args.count == 2:
            if let metadata = Self.decode(args[1]) { youtubeMetadata?(metadata) }
        case "result" where args.count == 2:
            guard activeYouTubeCalls.remove(id) != nil else { return }
            if let result = Self.decode(args[1]) {
                if verifyingYouTube.remove(id) != nil {
                    if result["name"] is String {
                        UserDefaults.standard.set(true, forKey: youtubeRestoreKey)
                    } else if (result["error"] as? [String: Any])?["code"] as? String == "AUTH_REQUIRED", youtubeCookie != nil,
                              UserDefaults.standard.bool(forKey: youtubeRestoreKey), renewedYouTube.insert(id).inserted {
                        // YouTube renews its cookies while Hum runs, so the session read at launch can go stale: read it again, once.
                        resetYouTube()
                        youtubeRestoreAttempted = false
                        verifyingYouTube.insert(id)
                        call("youtube", id: id, method: "verify-session", args: [:])
                        return
                    }
                    renewedYouTube.remove(id)
                }
                finish(id, result)
            } else { fail(id, "YouTube Music returned an unreadable response.") }
        case "cancel":
            networkTasks.removeValue(forKey: id)?.cancel()
        case "http" where args.count == 3:
            let cookie = youtubeCookie, agent = browserAgent, session = network
            networkTasks[id] = Task { [weak self, weak engine] in
                guard let self, let engine else { return }
                let result = await Self.fetch(args[1], options: args[2], session: session, agent: agent, cookie: cookie)
                guard !Task.isCancelled, engine === self.engine else { return }
                self.networkTasks.removeValue(forKey: id)
                _ = try? await engine.callAsyncJavaScript("musicHttpResult(id, response)", arguments: ["id": id, "response": result],
                                                           in: nil, contentWorld: .page)
            }
        default: break
        }
    }

    private nonisolated static func fetch(_ location: String, options: String, session: URLSession,
                                          agent: String, cookie: String?) async -> [String: Any] {
        let networkFailure = ["error": true]
        guard let url = URL(string: location), ProviderTransport.permits(url),
              let options = Self.decode(options), let method = options["method"] as? String,
              ["GET", "POST", "HEAD"].contains(method) else { return networkFailure }
        var request = URLRequest(url: url)
        request.httpMethod = method
        let headers = (options["headers"] as? [String: String] ?? [:]).reduce(into: [String: String]()) {
            $0[$1.key.lowercased()] = $1.value
        }
        let anonymous = headers["x-music-anonymous"] == "1"
        let clientAgent = anonymous ? headers["x-music-user-agent"] : nil
        let validAgent = clientAgent.flatMap { (1...256).contains($0.utf8.count) && $0.utf8.allSatisfy { (32...126).contains($0) } ? $0 : nil }
        request.setValue(validAgent ?? agent, forHTTPHeaderField: "User-Agent")
        let accountRequest = !anonymous && ["music.youtube.com", "www.youtube.com"].contains(url.host ?? "")
        if accountRequest, let cookie {
            request.setValue(cookie, forHTTPHeaderField: "Cookie")
        }
        for (field, value) in headers {
            guard !["host", "content-length", "connection", "transfer-encoding", "cookie", "user-agent",
                    "x-music-anonymous", "x-music-user-agent"].contains(field) else { continue }
            if !accountRequest && ["authorization", "proxy-authorization", "x-youtube-identity-token",
                                   "x-goog-authuser", "x-goog-pageid", "x-goog-session-index"].contains(field) { continue }
            request.setValue(value, forHTTPHeaderField: field)
        }
        if method == "POST", let body = options["body"] as? String, body.utf8.count <= 512_000 { request.httpBody = Data(body.utf8) }
        do {
            let (body, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse, (200...599).contains(http.statusCode),
                  body.count <= 8 * 1024 * 1024 else { return networkFailure }
            var resultHeaders: [String: String] = [:]
            for field in ["Content-Type", "Location"] {
                resultHeaders[field] = http.value(forHTTPHeaderField: field)
            }
            return ["status": http.statusCode, "body": body.base64EncodedString(), "headers": resultHeaders]
        } catch { return networkFailure }
    }

    private nonisolated static func decode(_ json: String) -> [String: Any]? {
        guard json.utf8.count <= 8 * 1024 * 1024 else { return nil }
        return (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any]
    }

    private static func json(_ value: Any) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: value), let json = String(data: data, encoding: .utf8) else { return "null" }
        return json
    }
}
