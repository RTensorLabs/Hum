import AppKit
import MediaPlayer

/// Publishes what the player bar shows to macOS Now Playing and turns media keys,
/// Control Center and headphone buttons into the same actions as Hum's own controls.
@MainActor
final class NowPlaying {
    /// A system command: "toggle", "play", "pause", "next", "previous" or "seek" with a position in seconds.
    var command: ((String, Double?) -> Void)?
    /// The cover of a song on this Mac, by the name in its hum-cover address.
    var localCover: ((String) -> Data?)?
    private var artworkSource = ""
    private var artwork: MPMediaItemArtwork?
    private var artworkTask: Task<Void, Never>?

    init() {
        let center = MPRemoteCommandCenter.shared()
        let routes: [(MPRemoteCommand, String)] = [
            (center.togglePlayPauseCommand, "toggle"), (center.playCommand, "play"), (center.pauseCommand, "pause"),
            (center.nextTrackCommand, "next"), (center.previousTrackCommand, "previous")
        ]
        for (remote, name) in routes {
            remote.isEnabled = true
            remote.addTarget { [weak self] _ in
                Task { @MainActor in self?.command?(name, nil) }
                return .success
            }
        }
        center.changePlaybackPositionCommand.isEnabled = true
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            let position = event.positionTime
            Task { @MainActor in self?.command?("seek", position) }
            return .success
        }
    }

    func update(_ info: [String: Any]) {
        let center = MPNowPlayingInfoCenter.default()
        guard let title = info["title"] as? String else {
            artworkTask?.cancel()
            artworkSource = ""
            artwork = nil
            center.nowPlayingInfo = nil
            center.playbackState = .stopped
            return
        }
        let playing = info["playing"] as? Bool ?? false
        let duration = max(0, info["duration"] as? Double ?? 0)
        let position = min(max(0, info["position"] as? Double ?? 0), duration > 0 ? duration : .infinity)
        var values: [String: Any] = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: info["artist"] as? String ?? "",
            MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue
        ]
        if let source = info["artwork"] as? String, source != artworkSource {
            artworkSource = source
            artwork = nil
            loadArtwork(source)
        }
        if let artwork { values[MPMediaItemPropertyArtwork] = artwork }
        center.nowPlayingInfo = values
        center.playbackState = playing ? .playing : .paused
    }

    private func loadArtwork(_ source: String) {
        artworkTask?.cancel()
        guard !source.isEmpty else { return }
        artworkTask = Task { [weak self] in
            var data: Data?
            if let url = URL(string: source), url.scheme == LocalPlayer.coverScheme {
                data = self?.localCover?(url.lastPathComponent)
            } else if let url = URL(string: source), url.scheme == "https" {
                data = try? await URLSession.shared.data(from: url).0
            }
            guard !Task.isCancelled, let data, let image = NSImage(data: data), let self,
                  self.artworkSource == source else { return }
            let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
            self.artwork = artwork
            let center = MPNowPlayingInfoCenter.default()
            if var values = center.nowPlayingInfo {
                values[MPMediaItemPropertyArtwork] = artwork
                center.nowPlayingInfo = values
            }
        }
    }
}
