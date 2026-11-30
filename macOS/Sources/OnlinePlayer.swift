import AVFoundation
import Foundation

@MainActor
final class OnlinePlayer {
    private typealias Stream = (url: URL, path: String, userAgent: String?)

    private let providers: ProviderRuntime
    private let player = AVPlayer()
    private let cache = AudioCache()
    private var prefetchRequest: String?
    private var prefetchID: String?
    private var nextPrefetchID: String?
    private var prefetched: (id: String, stream: Stream, expires: Date)?
    private var fromCache = false
    /// Plays reach YouTube Music history (Recently Played) unless the listener turned history off.
    var reportsHistory = true
    private var statusObservation: NSKeyValueObservation?
    private var timeObservation: NSKeyValueObservation?
    private var endObservers: [NSObjectProtocol] = []
    private var request: String?
    private var deadline: Task<Void, Never>?
    private var rejectedPaths: [String] = []
    private var path: String?
    private var wantsPlayback = false
    private var started = false
    private var soughtBeforeStart = false
    private var error: String?
    private(set) var videoID: String?
    var didChange: (() -> Void)?
    var didEnd: ((String) -> Void)?

    init(providers: ProviderRuntime) {
        self.providers = providers
        timeObservation = player.observe(\.timeControlStatus, options: [.new]) { [weak self] _, _ in
            Task { @MainActor in self?.updatePlaybackStatus() }
        }
        cache.didStore = { [weak self] id, url in
            guard let self, self.videoID == id, self.player.currentItem != nil, !self.fromCache,
                  !self.started, !self.soughtBeforeStart,
                  self.player.timeControlStatus != .playing, self.position == 0 else { return }
            self.startCached(url)
        }
    }

    var position: Double {
        let seconds = player.currentTime().seconds
        return seconds.isFinite ? max(0, seconds) : 0
    }

    func snapshot() -> [String: Any] {
        let duration = player.currentItem?.duration.seconds ?? 0
        return ["videoId": videoID as Any? ?? NSNull(), "position": position,
                "duration": duration.isFinite ? max(0, duration) : 0,
                "playing": player.timeControlStatus == .playing, "loading": wantsPlayback && player.timeControlStatus != .playing,
                "error": error as Any? ?? NSNull()]
    }

    func play(_ id: String) {
        guard id.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil else { return }
        let prepared = prefetched
        stop(notify: false)
        videoID = id
        wantsPlayback = true
        if let local = cache.cached(id) {
            startCached(local)
        } else if let prepared, prepared.id == id, prepared.expires > Date() {
            prepare(prepared.stream)
        } else {
            resolve(id)
        }
    }

    /// Resolve the next song once audio is playing. Fetch its bytes only on selection.
    func prefetch(_ id: String) {
        guard id.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil, id != videoID else { return }
        guard started else {
            nextPrefetchID = id
            return
        }
        guard !cache.isCached(id), !cache.isDownloading(id), prefetchID != id else { return }
        if let prefetched, prefetched.id == id, prefetched.expires > Date() { return }
        cancelPrefetch()
        prefetchID = id
        prefetchRequest = providers.youtubeRequest("resolve", args: ["videoId": id, "aacOnly": true, "rejectedPaths": [String]()]) { [weak self] result in
            guard let self, self.prefetchID == id else { return }
            self.prefetchRequest = nil
            self.prefetchID = nil
            guard let stream = Self.stream(result) else { return }
            let expire = URLComponents(url: stream.url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "expire" })?.value
            let ttl = Date().addingTimeInterval(600)
            var expires = ttl
            if let timestamp = expire.flatMap(Double.init), timestamp.isFinite {
                expires = min(ttl, Date(timeIntervalSince1970: timestamp - 60))
            }
            self.prefetched = (id, stream, expires)
        }
    }

    private func cancelPrefetch() {
        if let prefetchRequest { providers.cancelYouTubeRequest(prefetchRequest) }
        prefetchRequest = nil
        prefetchID = nil
        prefetched = nil
    }

    func stop(notify: Bool = true) {
        clearItem()
        cancelPrefetch()
        nextPrefetchID = nil
        videoID = nil
        error = nil
        wantsPlayback = false
        rejectedPaths.removeAll()
        if notify { didChange?() }
    }

    func toggle() {
        guard let id = videoID else { return }
        if error != nil || (player.currentItem == nil && request == nil) {
            play(id)
        } else if wantsPlayback {
            wantsPlayback = false
            player.pause()
        } else {
            wantsPlayback = true
            if let item = player.currentItem {
                if item.duration.seconds.isFinite, position >= item.duration.seconds { player.seek(to: .zero) }
                if started {
                    player.play()
                } else {
                    startBufferDeadline(for: item)
                    player.playImmediately(atRate: 1)
                }
            }
        }
        didChange?()
    }

    func seek(_ seconds: Double) {
        guard let duration = player.currentItem?.duration.seconds, duration.isFinite, seconds.isFinite else { return }
        if !started { soughtBeforeStart = true }
        player.seek(to: CMTime(seconds: min(duration, max(0, seconds)), preferredTimescale: 600))
    }

    func setVolume(_ value: Double) {
        player.volume = Float(min(1, max(0, value)))
    }

    private func resolve(_ id: String) {
        startDeadline(seconds: 30) { [weak self] in self?.fail("YouTube Music took too long to find an audio stream.") }
        request = providers.youtubeRequest("resolve", args: ["videoId": id, "aacOnly": true, "rejectedPaths": rejectedPaths]) { [weak self] result in
            guard let self, self.videoID == id else { return }
            self.request = nil
            self.deadline?.cancel()
            if let local = self.cache.cached(id) {
                self.startCached(local)
                return
            }
            if let error = result["error"] as? [String: Any], let message = error["message"] as? String {
                self.fail(message)
                return
            }
            guard let stream = Self.stream(result) else {
                self.fail("YouTube Music did not return a compatible audio stream.")
                return
            }
            self.prepare(stream)
        }
        didChange?()
    }

    private static func stream(_ result: [String: Any]) -> Stream? {
        guard result["mimeType"] as? String == "audio/mp4",
              let location = result["url"] as? String, let url = URL(string: location), url.scheme == "https",
              url.user == nil, url.password == nil, url.port == nil || url.port == 443,
              url.host?.hasSuffix(".googlevideo.com") == true, url.path == "/videoplayback",
              let path = result["playbackPath"] as? String else { return nil }
        let headers = result["headers"] as? [String: String] ?? [:]
        return (url, path, headers["User-Agent"])
    }

    private func prepare(_ stream: Stream) {
        guard let videoID else { return }
        self.path = stream.path
        fromCache = false
        let options = stream.userAgent.map { [AVURLAssetHTTPUserAgentKey: $0] } ?? [:]
        start(AVURLAsset(url: stream.url, options: options))
        // The same signed URL fills the disk cache, so the next play of this song needs no network.
        cache.store(videoID, from: stream.url, userAgent: stream.userAgent)
    }

    private func startCached(_ url: URL) {
        clearItem()
        fromCache = true
        start(AVURLAsset(url: url))
    }

    private func start(_ asset: AVURLAsset) {
        let item = AVPlayerItem(asset: asset)
        item.preferredForwardBufferDuration = 3
        statusObservation = item.observe(\.status, options: [.new]) { [weak self, weak item] _, _ in
            Task { @MainActor in
                guard let self, let item, item === self.player.currentItem else { return }
                if item.status == .failed { self.retry(item) }
                else { self.didChange?() }
            }
        }
        let center = NotificationCenter.default
        endObservers = [
            center.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main) { [weak self, weak item] _ in
                Task { @MainActor in
                    guard let self, let item, item === self.player.currentItem else { return }
                    self.wantsPlayback = false
                    self.reportHistory(seconds: item.duration.seconds)
                    self.didChange?()
                    if let videoID = self.videoID { self.didEnd?(videoID) }
                }
            },
            center.addObserver(forName: AVPlayerItem.failedToPlayToEndTimeNotification, object: item, queue: .main) { [weak self, weak item] _ in
                Task { @MainActor in
                    guard let item else { return }
                    self?.retry(item)
                }
            }
        ]
        startBufferDeadline(for: item)
        player.replaceCurrentItem(with: item)
        if wantsPlayback { player.playImmediately(atRate: 1) }
        didChange?()
    }

    private func updatePlaybackStatus() {
        if player.timeControlStatus == .playing {
            deadline?.cancel()
            if !started, videoID != nil {
                started = true
                if let videoID, let path {
                    _ = providers.youtubeRequest("confirm-playback", args: ["videoId": videoID, "playbackPath": path])
                }
                reportHistory(seconds: 0)
                if let id = nextPrefetchID {
                    nextPrefetchID = nil
                    prefetch(id)
                }
            }
        }
        didChange?()
    }

    private func reportHistory(seconds: Double) {
        guard reportsHistory, let videoID else { return }
        var args: [String: Any] = ["videoId": videoID]
        if seconds.isFinite, seconds > 0 { args["seconds"] = Int(seconds) }
        _ = providers.youtubeRequest("report-playback", args: args)
    }

    private func retry(_ item: AVPlayerItem) {
        guard item === player.currentItem, let videoID else { return }
        if !wantsPlayback && item.status != .failed { return }
        if fromCache {
            // A cached file that no longer plays is dropped and the song streams again.
            cache.remove(videoID)
            clearItem()
            fromCache = false
            resolve(videoID)
            return
        }
        guard let path else { return }
        if started || rejectedPaths.count >= 2 {
            fail("The audio stream stopped. Press Play to retry.")
            return
        }
        rejectedPaths.append(path)
        clearItem()
        resolve(videoID)
    }

    private func fail(_ message: String) {
        clearItem()
        error = message
        wantsPlayback = false
        didChange?()
    }

    private func clearItem() {
        deadline?.cancel()
        deadline = nil
        if let request { providers.cancelYouTubeRequest(request) }
        request = nil
        statusObservation = nil
        endObservers.forEach(NotificationCenter.default.removeObserver)
        endObservers.removeAll()
        player.pause()
        player.replaceCurrentItem(with: nil)
        started = false
        soughtBeforeStart = false
        path = nil
    }

    private func startDeadline(seconds: Int, action: @escaping () -> Void) {
        deadline?.cancel()
        deadline = Task { @MainActor in
            do { try await Task.sleep(for: .seconds(seconds)) } catch { return }
            action()
        }
    }

    private func startBufferDeadline(for item: AVPlayerItem) {
        startDeadline(seconds: 12) { [weak self, weak item] in
            guard let item else { return }
            self?.retry(item)
        }
    }
}
