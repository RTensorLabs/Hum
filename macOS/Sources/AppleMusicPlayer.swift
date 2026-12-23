import AudioToolbox
import AVFoundation
import CoreAudio
import Foundation
import MusicKit

@MainActor
final class AppleMusicPlayer {
    private let player = ApplicationMusicPlayer.shared
    private var previewPlayer: AVPlayer?
    private var previewVolume: Float = 1
    private var previewObserver: Any?
    private var statusTask: Task<Void, Never>?
    private var currentTrack: (id: MusicItemID, videoId: String)?
    private var currentSong: Song?
    private var wantsPlayback = false
    private var error: String?
    private var authorized = false
    private var subscribed = false
    private var hasLocalLibrary = false
    private(set) var channelCount: Int = 2
    private(set) var isSpatialAudio = false
    private var playingFromLibrary = false
    private var playingPreview = false
    private var previewDuration: Double = 0

    var didChange: (() -> Void)?
    var didEnd: ((String) -> Void)?

    /// Which of these recordings is the song: the page answers with its place in the list, or nothing.
    var choose: ((_ item: [String: Any], _ candidates: [[String: Any]]) async -> Int?)?
    /// Raised whenever another song, or none, is wanted; work begun for an earlier one then ends quietly.
    private var generation = 0
    private var requestedVideoID: String?
    private var usesMusicPlayer = false

    var videoID: String? { requestedVideoID }

    var position: Double {
        let seconds = playingPreview ? previewPlayer?.currentTime().seconds ?? 0 : usesMusicPlayer ? player.playbackTime : 0
        return seconds.isFinite ? max(0, seconds) : 0
    }

    func snapshot() -> [String: Any] {
        let playing: Bool
        let loading: Bool
        let duration: Double

        if playingPreview {
            playing = previewPlayer?.rate ?? 0 > 0
            loading = wantsPlayback && !playing && error == nil
            duration = previewDuration
        } else {
            playing = usesMusicPlayer && player.state.playbackStatus == .playing
            loading = wantsPlayback && !playing && error == nil
            duration = currentSong?.duration ?? 0
        }

        return [
            "videoId": videoID as Any? ?? NSNull(),
            "position": position,
            "duration": duration,
            "playing": playing,
            "loading": loading,
            "error": error as Any? ?? NSNull(),
            "source": playingPreview ? "preview" : (playingFromLibrary ? "library" : "appleMusic"),
            "quality": qualityDescription(),
            "channels": channelCount,
            "spatial": isSpatialAudio
        ]
    }

    func qualityDescription() -> String {
        guard let song = currentSong else {
            return ""
        }
        var parts: [String] = []

        if playingPreview {
            parts.append("Preview")
        } else if let variants = song.audioVariants {
            if variants.contains(.highResolutionLossless) {
                parts.append("Hi-Res Lossless")
            } else if variants.contains(.lossless) {
                parts.append("Lossless")
            }
            if variants.contains(.dolbyAtmos) {
                parts.append(isSpatialAudio ? "Dolby Atmos" : "Atmos Available")
            }
        }

        if playingFromLibrary && !playingPreview {
            parts.insert("Library", at: 0)
        }
        return parts.joined(separator: " · ")
    }

    private func updateAudioConfiguration() {
        // Get default output device channel count using Core Audio
        var deviceID = AudioObjectID(kAudioObjectSystemObject)
        var propertySize = UInt32(MemoryLayout<AudioObjectID>.size)
        var address = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )

        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &propertySize, &deviceID) == noErr else {
            return
        }

        // Get channel count from stream configuration
        address.mSelector = kAudioDevicePropertyStreamConfiguration
        address.mScope = kAudioDevicePropertyScopeOutput

        var bufferListSize: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(deviceID, &address, 0, nil, &bufferListSize) == noErr else {
            return
        }

        // The list is longer than AudioBufferList itself declares: one buffer follows for every stream of the device.
        guard bufferListSize >= UInt32(MemoryLayout<AudioBufferList>.size) else { return }
        let memory = UnsafeMutableRawPointer.allocate(byteCount: Int(bufferListSize), alignment: MemoryLayout<AudioBufferList>.alignment)
        defer { memory.deallocate() }
        guard AudioObjectGetPropertyData(deviceID, &address, 0, nil, &bufferListSize, memory) == noErr else { return }
        let buffers = UnsafeMutableAudioBufferListPointer(memory.assumingMemoryBound(to: AudioBufferList.self))
        channelCount = buffers.reduce(0) { $0 + Int($1.mNumberChannels) }
        // Spatial audio is active when output has more than 2 channels (e.g., HomePod, AirPods with Atmos)
        isSpatialAudio = channelCount > 2 && currentSong?.audioVariants?.contains(.dolbyAtmos) == true
    }

    /// With `prompt` false, only reads the permission already given, so launch never shows a dialog.
    func checkAuthorization(prompt: Bool = true) async -> (authorized: Bool, subscribed: Bool, hasLibrary: Bool, name: String?) {
        let status = prompt ? await MusicAuthorization.request() : MusicAuthorization.currentStatus
        authorized = status == .authorized
        guard authorized else {
            return (false, false, false, nil)
        }
        do {
            let subscription = try await MusicSubscription.current
            subscribed = subscription.canPlayCatalogContent

            // Check if user has local library content (purchased/ripped songs)
            var libraryRequest = MusicLibraryRequest<Song>()
            libraryRequest.limit = 1
            let libraryResponse = try await libraryRequest.response()
            hasLocalLibrary = !libraryResponse.items.isEmpty

            // Name reflects what's available - everyone can at least play previews
            let name: String
            if subscribed {
                name = "Apple Music"
            } else if hasLocalLibrary {
                name = "Music Library"
            } else {
                name = "Apple Music Previews"
            }
            return (authorized, subscribed, hasLocalLibrary, name)
        } catch {
            subscribed = false
            hasLocalLibrary = false
            // Even without subscription, previews are available
            return (authorized, false, false, "Apple Music Previews")
        }
    }

    /// Plays the song the page asked for, or reports an error and lets the page play it from YouTube Music.
    /// Looking a song up takes a while: when another one was chosen meanwhile, this one must not start.
    func play(videoId: String, title: String, artist: String, durationMs: Double) async {
        stop(notify: false)
        let mine = generation
        requestedVideoID = videoId
        wantsPlayback = true
        guard authorized else { fail("Authorize Apple Music in Settings."); return }
        didChange?()

        do {
            let item: [String: Any] = ["title": title, "artist": artist, "durationMs": durationMs]
            // The library first: it works for non-subscribers with purchased or ripped music.
            var song = try await findInLibrary(item, title: title)
            guard mine == generation else { return }
            let fromLibrary = song != nil
            if song == nil {
                var request = MusicCatalogSearchRequest(term: "\(title) \(artist)", types: [Song.self])
                request.limit = 10
                let songs = try await request.response().songs
                guard mine == generation else { return }
                song = await pick(item, from: Array(songs))
                guard mine == generation else { return }
            }
            guard let song else { fail("Song not found on Apple Music."); return }

            playingFromLibrary = fromLibrary
            currentTrack = (song.id, videoId)
            currentSong = song

            if !fromLibrary && !subscribed {
                guard let url = song.previewAssets?.first?.hlsURL ?? song.previewAssets?.first?.url else {
                    fail("No preview available. Subscribe for full playback.")
                    return
                }
                try await playPreview(url: url, generation: mine)
            } else {
                // Subscriber or library: use MusicKit's player for full quality.
                player.queue = [song]
                usesMusicPlayer = true
                try await player.prepareToPlay()
                guard mine == generation else { return }
                if wantsPlayback { try await player.play() }
                guard mine == generation else { return }
                updateAudioConfiguration()
                startStatusMonitor()
                didChange?()
            }
        } catch {
            guard mine == generation else { return }
            fail(error.localizedDescription)
        }
    }

    private func fail(_ message: String) {
        error = message
        wantsPlayback = false
        didChange?()
    }

    private func playPreview(url: URL, generation mine: Int) async throws {
        playingPreview = true
        let playerItem = AVPlayerItem(url: url)
        let preview = AVPlayer(playerItem: playerItem)
        preview.volume = previewVolume
        previewPlayer = preview
        let duration = try await playerItem.asset.load(.duration).seconds
        guard mine == generation else { return }
        previewDuration = duration.isFinite ? max(0, duration) : 0

        previewObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: playerItem,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                guard let self, mine == self.generation, let videoId = self.videoID else { return }
                self.stop(notify: false)
                self.didEnd?(videoId)
            }
        }

        if wantsPlayback { preview.play() }
        updateAudioConfiguration()
        startPreviewMonitor()
        didChange?()
    }

    private func startPreviewMonitor() {
        statusTask?.cancel()
        statusTask = Task { @MainActor [weak self] in
            var wasPlaying: Bool?
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled, let self, let rate = self.previewPlayer?.rate else { return }
                if (rate > 0) != wasPlaying {
                    wasPlaying = rate > 0
                    self.didChange?()
                }
            }
        }
    }

    private func findInLibrary(_ item: [String: Any], title: String) async throws -> Song? {
        var request = MusicLibraryRequest<Song>()
        request.filter(matching: \.title, contains: title)
        request.limit = 20
        return await pick(item, from: Array(try await request.response().items))
    }

    /// The candidate that is the same recording, by the rules every other song is matched with; nil when none is.
    private func pick(_ item: [String: Any], from songs: [Song]) async -> Song? {
        guard !songs.isEmpty, let choose else { return nil }
        let candidates = songs.map { song -> [String: Any] in
            ["title": song.title, "artist": song.artistName, "durationMs": (song.duration ?? 0) * 1000]
        }
        guard let index = await choose(item, candidates), songs.indices.contains(index) else { return nil }
        return songs[index]
    }

    func stop(notify: Bool = true) {
        generation += 1
        statusTask?.cancel()
        statusTask = nil
        if let previewObserver { NotificationCenter.default.removeObserver(previewObserver) }
        previewObserver = nil
        previewPlayer?.pause()
        previewPlayer = nil
        previewDuration = 0
        playingPreview = false
        // Reaching for MusicKit's player starts the system's music service, so only when it is in use.
        if usesMusicPlayer { player.stop() }
        usesMusicPlayer = false
        playingFromLibrary = false
        requestedVideoID = nil
        currentTrack = nil
        currentSong = nil
        error = nil
        wantsPlayback = false
        if notify { didChange?() }
    }

    func toggle() {
        guard currentTrack != nil else { return }
        if error != nil {
            return
        }

        if playingPreview {
            if let previewPlayer, previewPlayer.rate > 0 {
                wantsPlayback = false
                previewPlayer.pause()
            } else {
                wantsPlayback = true
                previewPlayer?.play()
            }
            didChange?()
        } else {
            if wantsPlayback {
                wantsPlayback = false
                player.pause()
            } else {
                wantsPlayback = true
                let mine = generation
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    do { try await self.player.play() } catch {
                        if mine == self.generation { self.fail(error.localizedDescription) }
                    }
                }
            }
            didChange?()
        }
    }

    func seek(_ seconds: Double) {
        guard seconds.isFinite else { return }
        if playingPreview {
            previewPlayer?.seek(to: CMTime(seconds: max(0, seconds), preferredTimescale: 1000))
        } else if usesMusicPlayer {
            player.playbackTime = max(0, seconds)
        }
    }

    func setVolume(_ value: Double) {
        previewVolume = Float(max(0, min(1, value)))
        previewPlayer?.volume = previewVolume
        // MusicKit uses system volume
    }

    private func startStatusMonitor() {
        statusTask?.cancel()
        let mine = generation
        statusTask = Task { @MainActor [weak self] in
            // The entry's id can differ from the song's own, so the first one seen is this song.
            var entry: MusicItemID?
            var lastStatus: MusicKit.MusicPlayer.PlaybackStatus?
            var lastPosition = 0.0

            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled, let self, mine == self.generation else { return }

                let status = self.player.state.playbackStatus
                let now = self.player.queue.currentEntry?.item?.id
                let halted = status == .paused || status == .stopped
                let length = self.currentSong?.duration ?? 0
                let ranOut = halted && self.wantsPlayback && length > 0 && lastPosition >= length - 1.5
                if entry != nil && now != entry || ranOut {
                    guard let videoID = self.videoID else { return }
                    self.stop(notify: false)
                    self.didEnd?(videoID)
                    return
                }
                entry = entry ?? now
                lastPosition = self.player.playbackTime

                // Headphones may have been connected, or the system's own controls used.
                let channels = self.channelCount
                self.updateAudioConfiguration()
                if status != lastStatus || self.channelCount != channels {
                    if halted, lastStatus == .playing { self.wantsPlayback = false }
                    if status == .playing { self.wantsPlayback = true }
                    lastStatus = status
                    self.didChange?()
                }
            }
        }
    }
}
