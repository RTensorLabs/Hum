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

    var videoID: String? { currentTrack?.videoId }

    var position: Double {
        let seconds = playingPreview ? previewPlayer?.currentTime().seconds ?? 0 : player.playbackTime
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
            let state = player.state
            playing = state.playbackStatus == .playing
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

        let bufferListPointer = UnsafeMutablePointer<AudioBufferList>.allocate(capacity: Int(bufferListSize))
        defer { bufferListPointer.deallocate() }

        guard AudioObjectGetPropertyData(deviceID, &address, 0, nil, &bufferListSize, bufferListPointer) == noErr else {
            return
        }

        var channels: UInt32 = 0
        let bufferList = bufferListPointer.pointee
        withUnsafePointer(to: bufferList.mBuffers) { ptr in
            for i in 0..<Int(bufferList.mNumberBuffers) {
                let buffer = ptr.advanced(by: i).pointee
                channels += buffer.mNumberChannels
            }
        }

        channelCount = Int(channels)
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

    func play(videoId: String, title: String, artist: String) async {
        guard authorized else {
            self.error = "Authorize Apple Music in Settings."
            didChange?()
            return
        }

        stop(notify: false)
        wantsPlayback = true
        playingFromLibrary = false
        playingPreview = false
        didChange?()

        do {
            var song: Song?
            var usePreview = false

            // Try local library first (works for non-subscribers with purchased/ripped music)
            if let librarySong = try await findInLibrary(title: title, artist: artist) {
                song = librarySong
                playingFromLibrary = true
            } else {
                // Search catalog for everyone (subscribers get full playback, others get preview)
                let query = "\(title) \(artist)"
                var request = MusicCatalogSearchRequest(term: query, types: [Song.self])
                request.limit = 10
                let response = try await request.response()
                song = findBestMatch(response.songs, title: title, artist: artist)
                usePreview = !subscribed && song != nil
            }

            guard let song else {
                self.error = "Song not found on Apple Music."
                wantsPlayback = false
                didChange?()
                return
            }

            currentTrack = (song.id, videoId)
            currentSong = song

            if usePreview {
                // Non-subscriber: try to play preview via AVPlayer
                if let previewURL = song.previewAssets?.first?.hlsURL ?? song.previewAssets?.first?.url {
                    try await playPreview(url: previewURL)
                } else {
                    self.error = "No preview available. Subscribe for full playback."
                    wantsPlayback = false
                    didChange?()
                }
            } else {
                // Subscriber or library: use MusicKit player for full quality
                player.queue = [song]
                try await player.prepareToPlay()
                try await player.play()
                updateAudioConfiguration()
                startStatusMonitor()
                didChange?()
            }
        } catch {
            self.error = error.localizedDescription
            wantsPlayback = false
            didChange?()
        }
    }

    private func playPreview(url: URL) async throws {
        playingPreview = true
        let playerItem = AVPlayerItem(url: url)
        previewPlayer = AVPlayer(playerItem: playerItem)
        previewPlayer?.volume = previewVolume

        // Get duration
        let asset = playerItem.asset
        let duration = try await asset.load(.duration)
        previewDuration = CMTimeGetSeconds(duration)

        // Observe when playback ends
        previewObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: playerItem,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                guard let self, let videoId = self.currentTrack?.videoId else { return }
                self.didEnd?(videoId)
                self.stop(notify: true)
            }
        }

        previewPlayer?.play()
        updateAudioConfiguration()
        startPreviewMonitor()
        didChange?()
    }

    private func startPreviewMonitor() {
        statusTask?.cancel()
        statusTask = Task { @MainActor [weak self] in
            guard let self else { return }
            var lastPlaying = (self.previewPlayer?.rate ?? 0) > 0

            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled else { break }

                let nowPlaying = (self.previewPlayer?.rate ?? 0) > 0
                if nowPlaying != lastPlaying {
                    lastPlaying = nowPlaying
                    self.didChange?()
                }
            }
        }
    }

    private func findInLibrary(title: String, artist: String) async throws -> Song? {
        var request = MusicLibraryRequest<Song>()
        request.filter(matching: \.title, contains: title)
        request.limit = 20
        let response = try await request.response()

        // Find best match from library results
        return findBestMatch(response.items, title: title, artist: artist)
    }

    private func findBestMatch<C: Collection>(_ songs: C, title: String, artist: String) -> Song? where C.Element == Song {
        let normalizedTitle = normalize(title)
        let normalizedArtist = normalize(artist)

        for song in songs {
            let songTitle = normalize(song.title)
            let songArtist = normalize(song.artistName)

            if songTitle == normalizedTitle && songArtist == normalizedArtist {
                return song
            }
        }

        for song in songs {
            let songTitle = normalize(song.title)
            let songArtist = normalize(song.artistName)

            if songTitle.contains(normalizedTitle) || normalizedTitle.contains(songTitle) {
                if songArtist.contains(normalizedArtist) || normalizedArtist.contains(songArtist) {
                    return song
                }
            }
        }

        return songs.first { _ in true }
    }

    private func normalize(_ string: String) -> String {
        string.lowercased()
            .replacingOccurrences(of: " - ", with: " ")
            .replacingOccurrences(of: "(", with: "")
            .replacingOccurrences(of: ")", with: "")
            .replacingOccurrences(of: "[", with: "")
            .replacingOccurrences(of: "]", with: "")
            .replacingOccurrences(of: "feat.", with: "")
            .replacingOccurrences(of: "ft.", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func stop(notify: Bool = true) {
        statusTask?.cancel()
        statusTask = nil

        if playingPreview {
            previewPlayer?.pause()
            if let observer = previewObserver {
                NotificationCenter.default.removeObserver(observer)
                previewObserver = nil
            }
            previewPlayer = nil
            playingPreview = false
        } else {
            player.stop()
        }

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
                Task {
                    do {
                        try await player.play()
                    } catch {
                        self.error = error.localizedDescription
                    }
                    didChange?()
                }
            }
            didChange?()
        }
    }

    func seek(_ seconds: Double) {
        guard seconds.isFinite else { return }
        if playingPreview {
            previewPlayer?.seek(to: CMTime(seconds: max(0, seconds), preferredTimescale: 1000))
        } else {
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
        statusTask = Task { @MainActor [weak self] in
            guard let self else { return }
            var lastStatus = self.player.state.playbackStatus
            var lastTrack = self.currentTrack?.id
            var lastChannels = self.channelCount

            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled else { break }

                let state = self.player.state
                let nowTrack = self.player.queue.currentEntry?.item?.id

                // Check for audio configuration changes (e.g., headphones connected)
                self.updateAudioConfiguration()
                let configChanged = self.channelCount != lastChannels
                lastChannels = self.channelCount

                if state.playbackStatus != lastStatus || nowTrack != lastTrack || configChanged {
                    lastStatus = state.playbackStatus

                    if nowTrack != lastTrack {
                        if let old = self.currentTrack?.videoId {
                            self.didEnd?(old)
                        }
                        lastTrack = nowTrack
                        if nowTrack == nil {
                            self.currentTrack = nil
                        }
                    }

                    self.didChange?()
                }
            }
        }
    }

    func searchMatch(title: String, artist: String, durationMs: Int) async -> (found: Bool, hasLossless: Bool, hasAtmos: Bool, inLibrary: Bool, hasPreview: Bool)? {
        guard authorized else { return nil }

        do {
            var song: Song?
            var inLibrary = false
            var hasPreview = false

            // Check local library first
            if let librarySong = try await findInLibrary(title: title, artist: artist) {
                let songDuration = Int((librarySong.duration ?? 0) * 1000)
                if abs(songDuration - durationMs) < 5000 {
                    song = librarySong
                    inLibrary = true
                }
            }

            // Always check catalog (for quality info and preview availability)
            let query = "\(title) \(artist)"
            var request = MusicCatalogSearchRequest(term: query, types: [Song.self])
            request.limit = 5
            let response = try await request.response()

            if let catalogSong = findBestMatch(response.songs, title: title, artist: artist) {
                let songDuration = Int((catalogSong.duration ?? 0) * 1000)
                if abs(songDuration - durationMs) < 5000 {
                    hasPreview = catalogSong.previewAssets?.first?.url != nil ||
                                 catalogSong.previewAssets?.first?.hlsURL != nil

                    // Prefer catalog if subscriber and it has better quality, or we don't have library match
                    if subscribed {
                        let catalogLossless = catalogSong.audioVariants?.contains(.lossless) == true ||
                                              catalogSong.audioVariants?.contains(.highResolutionLossless) == true
                        let catalogAtmos = catalogSong.audioVariants?.contains(.dolbyAtmos) == true
                        if song == nil || catalogLossless || catalogAtmos {
                            song = catalogSong
                        }
                    } else if song == nil {
                        song = catalogSong
                    }
                }
            }

            guard let song else {
                return (false, false, false, false, false)
            }

            let hasLossless = song.audioVariants?.contains(.lossless) == true ||
                              song.audioVariants?.contains(.highResolutionLossless) == true
            let hasAtmos = song.audioVariants?.contains(.dolbyAtmos) == true

            return (true, hasLossless, hasAtmos, inLibrary, hasPreview)
        } catch {
            return nil
        }
    }
}
