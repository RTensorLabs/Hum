import AVFoundation
import UIKit

/// Keeps Hum playing with the screen locked, and steps aside for calls and unplugged headphones.
@MainActor
final class AudioSession {
    private enum Source { case online, local }

    private let bridge: PlayerBridge
    private let session = AVAudioSession.sharedInstance()
    private var observers: [NSObjectProtocol] = []
    /// What a call or another app stopped, to pick up again when it ends.
    private var interrupted: Source?
    private var hold = UIBackgroundTaskIdentifier.invalid
    private var release: Task<Void, Never>?
    private var betweenSongs = false

    init(bridge: PlayerBridge) {
        self.bridge = bridge
        try? session.setCategory(.playback, mode: .default)
        let center = NotificationCenter.default
        observers = [
            center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: .main) { [weak self] note in
                let type = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
                let options = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
                MainActor.assumeIsolated {
                    if type == .began { self?.interrupt() }
                    if type == .ended { self?.endInterruption(resume: options.contains(.shouldResume)) }
                }
            },
            center.addObserver(forName: AVAudioSession.routeChangeNotification, object: session, queue: .main) { [weak self] note in
                let reason = (note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt).flatMap(AVAudioSession.RouteChangeReason.init)
                // Headphones were unplugged or went out of range: never carry on from the speaker.
                if reason == .oldDeviceUnavailable { MainActor.assumeIsolated { _ = self?.pause() } }
            },
            center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: session, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated {
                    _ = self?.pause()
                    try? self?.session.setCategory(.playback, mode: .default)
                }
            }
        ]
        bridge.playbackChanged = { [weak self] in self?.holdBackgroundTime() }
        bridge.songEnded = { [weak self] in
            self?.holdBackgroundTime(songEnded: true)
        }
    }

    deinit { observers.forEach(NotificationCenter.default.removeObserver) }

    /// Take over the phone's audio; called for everything that can start a song.
    func activate() {
        interrupted = nil
        try? session.setActive(true)
    }

    private func pause() -> Source? {
        if bridge.online.wantsPlayback { bridge.online.toggle(); return .online }
        if bridge.player.isPlaying { bridge.player.toggle(); return .local }
        return nil
    }

    func interrupt() {
        // A second interruption during the first must not forget what was playing.
        interrupted = pause() ?? interrupted
    }

    func endInterruption(resume: Bool) {
        guard let source = interrupted else { return }
        interrupted = nil
        guard resume else { return }
        try? session.setActive(true)
        switch source {
        case .online where bridge.online.videoID != nil && !bridge.online.wantsPlayback: bridge.online.toggle()
        case .local where !bridge.player.isPlaying: bridge.player.toggle()
        default: break
        }
    }

    /// iOS suspends an app soon after its audio stops. Between two songs there is a moment of silence
    /// while the next stream is found, so ask for the time to find it.
    private func holdBackgroundTime(songEnded: Bool = false) {
        let online = bridge.online
        if songEnded { betweenSongs = true }
        else if online.isPlaying || bridge.player.isPlaying { betweenSongs = false }
        guard betweenSongs || (online.wantsPlayback && !online.isPlaying) else { releaseHold(); return }
        guard hold == .invalid else { return }
        hold = UIApplication.shared.beginBackgroundTask(withName: "Next song") { [weak self] in
            MainActor.assumeIsolated { self?.releaseHold() }
        }
        release = Task { [weak self] in
            try? await Task.sleep(for: .seconds(28))
            if !Task.isCancelled { self?.releaseHold() }
        }
    }

    private func releaseHold() {
        betweenSongs = false
        release?.cancel()
        release = nil
        guard hold != .invalid else { return }
        UIApplication.shared.endBackgroundTask(hold)
        hold = .invalid
    }
}
