import AVFoundation
import Foundation

@MainActor
final class OnlinePlayer {
    private struct Stream {
        let url: URL, path: String, userAgent: String?, type: String
        /// Which of YouTube's versions of the song this is, so that a fresh link can be for exactly the same bytes.
        let format: Int, length: Int
        var isOpus: Bool { type == "audio/webm" }
    }

    private let providers: ProviderRuntime
    private let player = AVPlayer()
    private let cache = AudioCache()
    private var prefetchRequest: String?
    private var prefetchID: String?
    private var nextPrefetchID: String?
    private var prefetched: (id: String, stream: Stream, expires: Date)?
    private var fromCache = false
    /// The current song's Opus audio, which is better than the AAC version; nil while it plays as AAC.
    private var opus: OpusStream?
    /// Songs whose Opus audio did not work here; they play as AAC.
    private var aacOnly = Set<String>()
    /// Plays reach YouTube Music history (Recently Played) unless the listener turned history off.
    var reportsHistory = true
    private var statusObservation: NSKeyValueObservation?
    private var loadedObservation: NSKeyValueObservation?
    private var timeObservation: NSKeyValueObservation?
    private var endObservers: [NSObjectProtocol] = []
    private var request: String?
    private var deadline: Task<Void, Never>?
    private var rejectedPaths: [String] = []
    private var path: String?
    private(set) var wantsPlayback = false
    var isPlaying: Bool { player.timeControlStatus == .playing }
    private var started = false
    private var soughtBeforeStart = false
    /// The song started but is waiting for more audio, with a deadline running.
    private var waitingForAudio = false
    private var error: String?
    /// The engine's code for a failure, so the page can tell a song nobody can play from a lost connection.
    private var problem: String?
    /// Where a song picks up again after its stream drops mid-way, and how often it has recovered.
    private var resumeAt: Double?
    private var recoveries = 0
    private var recovered = false
    private(set) var videoID: String?
    /// AVFoundation reports twice the real length for YouTube's fragmented MP4 audio, so the
    /// true length comes from the file's own header or from YouTube's metadata.
    private var knownDurations: [String: Double] = [:]
    var didChange: (() -> Void)?
    var didEnd: ((String) -> Void)?

    init(providers: ProviderRuntime) {
        self.providers = providers
        timeObservation = player.observe(\.timeControlStatus, options: [.new]) { [weak self] _, _ in
            Task { @MainActor in self?.updatePlaybackStatus() }
        }
        cache.didStore = { [weak self] id, url in
            guard let self, self.videoID == id, self.player.currentItem != nil, !self.fromCache,
                  !self.started, !self.soughtBeforeStart, self.resumeAt == nil,
                  self.player.timeControlStatus != .playing, self.position == 0 else { return }
            self.startCached(url)
        }
    }

    var position: Double {
        if let resumeAt, !started { return resumeAt }
        let seconds = player.currentTime().seconds
        return seconds.isFinite ? max(0, seconds) : 0
    }

    /// The real length of the current song, in seconds, or nil while unknown.
    var duration: Double? {
        let reported = player.currentItem?.duration.seconds
        let item = reported.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
        if opus != nil, let item { return item }
        if let id = videoID, let known = knownDurations[id] { return item.map { min($0, known) } ?? known }
        return item
    }

    /// Record YouTube's own length for a song and trim playback to it.
    func noteDuration(_ id: String, seconds: Double) {
        guard seconds.isFinite, seconds > 1 else { return }
        // The file header is exact; YouTube's metadata is whole seconds, so it only fills a gap.
        if knownDurations[id] == nil { knownDurations[id] = seconds }
        if knownDurations.count > 64, let first = knownDurations.keys.first(where: { $0 != id }) {
            knownDurations.removeValue(forKey: first)
        }
        if id == videoID { applyEndTime(); didChange?() }
    }

    private func applyEndTime() {
        guard opus == nil, let item = player.currentItem, let id = videoID, let known = knownDurations[id] else { return }
        // A second of slack: YouTube rounds its metadata length to whole seconds.
        item.forwardPlaybackEndTime = CMTime(seconds: known + 1, preferredTimescale: 600)
    }

    /// Read the movie length from an MP4 file's mvhd box.
    nonisolated static func headerDuration(of url: URL) -> Double? {
        guard let handle = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? handle.close() }
        guard let data = try? handle.read(upToCount: 1 << 16) else { return nil }
        let bytes = [UInt8](data)
        func int(_ at: Int, _ count: Int) -> UInt64? {
            guard at >= 0, at + count <= bytes.count else { return nil }
            return bytes[at..<at + count].reduce(0) { $0 << 8 | UInt64($1) }
        }
        func find(_ type: String, from start: Int, to end: Int) -> (body: Int, end: Int)? {
            var at = start
            while at + 8 <= end, let size32 = int(at, 4) {
                let name = String(decoding: bytes[at + 4..<at + 8], as: UTF8.self)
                var header = 8, size = Int(size32)
                if size32 == 1, let large = int(at + 8, 8) { size = Int(large); header = 16 }
                if size32 == 0 { size = end - at }
                guard size >= header else { return nil }
                if name == type { return (at + header, min(end, at + size)) }
                at += size
            }
            return nil
        }
        guard let moov = find("moov", from: 0, to: bytes.count),
              let mvhd = find("mvhd", from: moov.body, to: moov.end),
              let version = int(mvhd.body, 1) else { return nil }
        let timescale = version == 1 ? int(mvhd.body + 20, 4) : int(mvhd.body + 12, 4)
        let length = version == 1 ? int(mvhd.body + 24, 8) : int(mvhd.body + 16, 4)
        guard let timescale, let length, timescale > 0, length > 0 else { return nil }
        return Double(length) / Double(timescale)
    }

    func snapshot() -> [String: Any] {
        let duration = self.duration ?? 0
        return ["videoId": videoID as Any? ?? NSNull(), "position": position,
                "duration": duration.isFinite ? max(0, duration) : 0,
                "playing": isPlaying, "loading": wantsPlayback && !isPlaying,
                "error": error as Any? ?? NSNull(), "problem": problem as Any? ?? NSNull()]
    }

    func play(_ id: String, from seconds: Double? = nil) {
        guard id.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil else { return }
        let prepared = prefetched
        stop(notify: false)
        videoID = id
        if let seconds, seconds > 1 { resumeAt = seconds }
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
        prefetchRequest = providers.youtubeRequest("resolve", args: ["videoId": id, "apple": wanted(id), "rejectedPaths": [String]()]) { [weak self] result in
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

    func clearCache() { cache.removeAll() }

    func stop(notify: Bool = true) {
        clearItem()
        if let videoID { cache.cancel(videoID) }
        cancelPrefetch()
        nextPrefetchID = nil
        videoID = nil
        error = nil
        problem = nil
        wantsPlayback = false
        rejectedPaths.removeAll()
        resumeAt = nil
        recoveries = 0
        recovered = false
        if notify { didChange?() }
    }

    func toggle() {
        guard let id = videoID else { return }
        if error != nil || (player.currentItem == nil && request == nil) {
            // A retry carries on from where the song stopped.
            play(id, from: resumeAt)
        } else if wantsPlayback {
            wantsPlayback = false
            if waitingForAudio {
                deadline?.cancel()
                waitingForAudio = false
            }
            player.pause()
        } else {
            wantsPlayback = true
            if let item = player.currentItem {
                if let duration, position >= duration - 0.25 { player.seek(to: .zero) }
                if started {
                    player.play()
                } else {
                    startBufferDeadline(for: item)
                    if resumeAt == nil { player.playImmediately(atRate: 1) }
                }
            }
        }
        didChange?()
    }

    func seek(_ seconds: Double) {
        guard videoID != nil, seconds.isFinite else { return }
        guard started else {
            // Nothing is audible yet: remember the place, and go there once the audio can play.
            soughtBeforeStart = true
            resumeAt = max(0, duration.map { min($0, seconds) } ?? seconds)
            if let item = player.currentItem, item.status == .readyToPlay { resumeIfNeeded(item) }
            return
        }
        guard let duration else { return }
        player.seek(to: CMTime(seconds: min(duration, max(0, seconds)), preferredTimescale: 600))
    }

    func setVolume(_ value: Double) {
        player.volume = Float(min(1, max(0, value)))
    }

    private func wanted(_ id: String) -> String { aacOnly.contains(id) ? "aac" : "opus" }

    private func resolve(_ id: String) {
        startDeadline(seconds: 30) { [weak self] in self?.fail("YouTube Music took too long to find an audio stream.") }
        request = providers.youtubeRequest("resolve", args: ["videoId": id, "apple": wanted(id), "rejectedPaths": rejectedPaths]) { [weak self] result in
            guard let self, self.videoID == id else { return }
            self.request = nil
            self.deadline?.cancel()
            if let local = self.cache.cached(id) {
                self.startCached(local)
                return
            }
            if let error = result["error"] as? [String: Any], let message = error["message"] as? String {
                self.fail(message, problem: error["code"] as? String)
                return
            }
            guard let stream = Self.stream(result) else {
                self.fail("YouTube Music did not return a compatible audio stream.", problem: "FORMAT_UNAVAILABLE")
                return
            }
            self.prepare(stream)
        }
        didChange?()
    }

    private static func stream(_ result: [String: Any]) -> Stream? {
        guard let type = result["mimeType"] as? String, ["audio/mp4", "audio/webm"].contains(type),
              let location = result["url"] as? String, let url = URL(string: location), url.scheme == "https",
              url.user == nil, url.password == nil, url.port == nil || url.port == 443,
              url.host?.hasSuffix(".googlevideo.com") == true, url.path == "/videoplayback",
              let path = result["playbackPath"] as? String else { return nil }
        let headers = result["headers"] as? [String: String] ?? [:]
        let length = result["contentLength"] as? Int ?? 0
        guard type == "audio/mp4" || length > 0 else { return nil }
        return Stream(url: url, path: path, userAgent: headers["User-Agent"], type: type, format: result["formatId"] as? Int ?? 0, length: length)
    }

    private func prepare(_ stream: Stream) {
        guard let videoID else { return }
        self.path = stream.path
        fromCache = false
        if stream.isOpus {
            // The part files are made and named by the cache, which also takes over the finished song.
            guard let file = cache.partial(videoID), let song = OpusStream(file: file, fetch: parts(of: videoID, stream),
                                                                           complete: { [weak self] in self?.cache.keep(videoID, $0) }) else {
                playAsAAC(videoID)
                return
            }
            opus = song
            start(song.asset)
            return
        }
        let options = stream.userAgent.map { [AVURLAssetHTTPUserAgentKey: $0] } ?? [:]
        start(AVURLAsset(url: stream.url, options: options))
        // The same signed URL fills the disk cache, so the next play of this song needs no network.
        cache.store(videoID, from: stream.url, userAgent: stream.userAgent)
    }

    private func startCached(_ url: URL) {
        clearItem()
        fromCache = true
        if url.pathExtension == "webm" {
            guard let song = OpusStream(saved: url) else {
                fromCache = false
                if let videoID { cache.remove(videoID); resolve(videoID) }
                return
            }
            opus = song
            start(song.asset)
            return
        }
        if let videoID, let seconds = Self.headerDuration(of: url) {
            knownDurations[videoID] = seconds
        }
        start(AVURLAsset(url: url))
    }

    /// Reads a song in parts. When YouTube refuses one, a fresh link to the same recording goes on from that very byte,
    /// as on Android: by the same route once if the old link had worked so far, by another route otherwise.
    private func parts(of id: String, _ stream: Stream) -> OpusStream.Fetch {
        final class Link { var stream: Stream, worked = false, renewed = false; init(_ stream: Stream) { self.stream = stream } }
        let link = Link(stream), cache = cache
        return { @MainActor [weak self] range in
            while true {
                let current = link.stream
                do {
                    let data = try await cache.part(range, of: current.url, length: current.length, userAgent: current.userAgent)
                    link.worked = true
                    return (data, current.length)
                } catch OpusStream.Failure.refused(let status) {
                    try Task.checkCancellation()
                    let sameRoute = link.worked && !link.renewed
                    link.renewed = link.renewed || sameRoute
                    guard let next = await self?.replacement(for: id, current, sameRoute: sameRoute) else { throw OpusStream.Failure.refused(status) }
                    link.stream = next
                }
            }
        }
    }

    private func replacement(for id: String, _ refused: Stream, sameRoute: Bool) async -> Stream? {
        guard videoID == id, !rejectedPaths.contains(refused.path), rejectedPaths.count < 5 else { return nil }
        if !sameRoute { rejectedPaths.append(refused.path) }
        // Finding a route takes a moment; the player's own patience starts over.
        if !started || waitingForAudio, let item = player.currentItem { startBufferDeadline(for: item) }
        let result: [String: Any] = await withCheckedContinuation { waiting in
            var answered = false
            func answer(_ result: [String: Any]) { if !answered { answered = true; waiting.resume(returning: result) } }
            let request = providers.youtubeRequest("resolve", args: ["videoId": id, "apple": "opus", "rejectedPaths": rejectedPaths, "requiredFormat":
                ["formatId": refused.format, "mimeType": refused.type, "contentLength": refused.length]]) { answer($0) }
            Task { @MainActor in
                try? await Task.sleep(for: .seconds(20))
                if !answered { providers.cancelYouTubeRequest(request); answer([:]) }
            }
        }
        guard videoID == id, let next = Self.stream(result), next.format == refused.format, next.length == refused.length else { return nil }
        path = next.path
        return next
    }

    private func playAsAAC(_ id: String) {
        aacOnly.insert(id)
        clearItem()
        resolve(id)
    }

    private func start(_ asset: AVURLAsset) {
        let item = AVPlayerItem(asset: asset)
        item.preferredForwardBufferDuration = 3
        statusObservation = item.observe(\.status, options: [.new]) { [weak self, weak item] _, _ in
            Task { @MainActor in
                guard let self, let item, item === self.player.currentItem else { return }
                if item.status == .failed { self.retry(item) }
                else {
                    if item.status == .readyToPlay { self.resumeIfNeeded(item) }
                    self.updatePlaybackStatus()
                }
            }
        }
        loadedObservation = item.observe(\.loadedTimeRanges, options: [.new]) { [weak self, weak item] _, _ in
            Task { @MainActor in
                guard let self, let item, item === self.player.currentItem, !self.started else { return }
                self.updatePlaybackStatus()
            }
        }
        let center = NotificationCenter.default
        endObservers = [
            center.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main) { [weak self, weak item] _ in
                Task { @MainActor in
                    guard let self, let item, item === self.player.currentItem else { return }
                    self.wantsPlayback = false
                    self.reportHistory(seconds: self.duration ?? item.duration.seconds)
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
        applyEndTime()
        // A recovering song waits to seek back to its place, so it never sounds from 0:00.
        if wantsPlayback && resumeAt == nil { player.playImmediately(atRate: 1) }
        didChange?()
    }

    private func resumeIfNeeded(_ item: AVPlayerItem) {
        guard let seconds = resumeAt, item === player.currentItem else { return }
        soughtBeforeStart = true
        let at = CMTime(seconds: duration.map { min(seconds, max(0, $0 - 1)) } ?? seconds, preferredTimescale: 600)
        player.seek(to: at, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self, weak item] _ in
            Task { @MainActor in
                guard let self, let item, item === self.player.currentItem else { return }
                self.resumeAt = nil
                if self.wantsPlayback { self.player.playImmediately(atRate: 1) }
                self.didChange?()
            }
        }
    }

    private func updatePlaybackStatus() {
        // playImmediately reports "playing" before any audio arrives, so a song only counts as started
        // (and its route as working) once the player has real audio loaded.
        if player.timeControlStatus == .playing, let item = player.currentItem,
           item.status == .readyToPlay, !item.loadedTimeRanges.isEmpty {
            deadline?.cancel()
            waitingForAudio = false
            if !started, videoID != nil {
                started = true
                if let videoID, let path {
                    _ = providers.youtubeRequest("confirm-playback", args: ["videoId": videoID, "playbackPath": path])
                }
                if !recovered { reportHistory(seconds: 0) }
                if let id = nextPrefetchID {
                    nextPrefetchID = nil
                    prefetch(id)
                }
            }
        } else if started, wantsPlayback, player.timeControlStatus == .waitingToPlayAtSpecifiedRate,
                  !waitingForAudio, let item = player.currentItem {
            // The download already gave up and what had arrived is played: waiting longer brings nothing.
            if opus?.failure != nil { retry(item); return }
            // AVPlayer waits without an error when a connection drops, so a long wait counts as a drop.
            waitingForAudio = true
            startBufferDeadline(for: item)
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
        if started { resumeAt = position }
        if fromCache {
            // A cached file that no longer plays is dropped and the song streams again.
            cache.remove(videoID)
            clearItem()
            fromCache = false
            resolve(videoID)
            return
        }
        guard let path else { return }
        if let opus {
            // A lost connection is tried again below; anything else is about the Opus audio itself.
            switch opus.failure {
            case .network: break
            case .refused:
                // Every route to it was tried.
                rejectedPaths.removeAll()
                playAsAAC(videoID)
                return
            case .unsupported: playAsAAC(videoID); return
            case nil where item.status == .failed || (!started && opus.hasAudio): playAsAAC(videoID); return
            case nil: break
            }
        }
        if started {
            // The stream played, then dropped (an expired link, a lost connection): fetch a fresh one
            // and carry on from the same place, a few times before giving up.
            guard recoveries < 3 else {
                fail("The audio stream stopped. Press Play to retry.")
                return
            }
            recoveries += 1
            recovered = true
            clearItem()
            if let local = cache.cached(videoID) { startCached(local) } else { resolve(videoID) }
            return
        }
        // No audio ever came from this route (YouTube refused the link): try the song's other routes.
        // The engine says when none are left; a route it offers again after being refused ends the search too.
        let refusedBefore = rejectedPaths.contains(path)
        if !refusedBefore { rejectedPaths.append(path) }
        if refusedBefore || rejectedPaths.count > 5 {
            fail("The audio stream stopped. Press Play to retry.")
            return
        }
        clearItem()
        resolve(videoID)
    }

    private func fail(_ message: String, problem: String? = nil) {
        clearItem()
        error = message
        self.problem = problem
        wantsPlayback = false
        didChange?()
    }

    private func clearItem() {
        deadline?.cancel()
        deadline = nil
        if let request { providers.cancelYouTubeRequest(request) }
        request = nil
        statusObservation = nil
        loadedObservation = nil
        endObservers.forEach(NotificationCenter.default.removeObserver)
        endObservers.removeAll()
        player.pause()
        player.replaceCurrentItem(with: nil)
        opus?.stop()
        opus = nil
        started = false
        soughtBeforeStart = false
        waitingForAudio = false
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
