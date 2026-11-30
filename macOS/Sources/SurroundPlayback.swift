import Accelerate
import AVFoundation

@MainActor
protocol TrackPlayback: AnyObject {
    var currentTime: TimeInterval { get set }
    var duration: TimeInterval { get }
    var volume: Float { get set }

    func play() -> Bool
    func pause()
    func stop()
}

extension AVAudioPlayer: TrackPlayback {}

@MainActor
final class SurroundPlayback: TrackPlayback {
    var onFinish: ((SurroundPlayback, String?) -> Void)?
    var mode: SurroundMode
    let channels: AVAudioChannelCount
    let duration: TimeInterval
    var rendererTitle: String { renderer.title }

    private let file: AVAudioFile
    private let renderer: any SurroundRenderer
    private let stereoFormat: AVAudioFormat
    private let blockSize: AVAudioFrameCount
    private let input: AVAudioPCMBuffer
    private let engine = AVAudioEngine()
    private let node = AVAudioPlayerNode()
    private var renderedMode: SurroundMode
    private var startFrame: AVAudioFramePosition = 0
    private var pausedTime: TimeInterval = 0
    private var generation = 0
    private var primed = false
    private var reachedEnd = false
    private var sourceEnded = false
    private var tailRemaining = 0
    private var playing = false
    private var outputObserver: (any NSObjectProtocol)?
    private(set) var failure: String?

    init?(url: URL, mode: SurroundMode) throws {
        guard let file = try? AVAudioFile(forReading: url, commonFormat: .pcmFormatFloat32, interleaved: false)
        else { return nil }
        let format = file.processingFormat
        let rate = format.sampleRate
        guard file.length > 0, rate.isFinite, rate > 0, rate <= 768_000,
              let stereo = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2) else { return nil }
        let blockSize = AVAudioFrameCount(min(8192, max(1, rate * 0.060)))
        guard let renderer = try Self.selectRenderer(format: format, blockSize: blockSize),
              let input = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: blockSize) else { return nil }

        self.file = file
        self.channels = format.channelCount
        self.duration = Double(file.length) / rate
        self.renderer = renderer
        self.stereoFormat = stereo
        self.blockSize = input.frameCapacity
        self.input = input
        self.mode = mode
        self.renderedMode = mode
        self.tailRemaining = renderer.tailFrames

        engine.attach(node)
        engine.connect(node, to: engine.mainMixerNode, format: stereoFormat)
        outputObserver = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
        ) { [weak self] _ in
            Task { @MainActor [weak self] in self?.recoverOutput() }
        }
    }

    private static func selectRenderer(format: AVAudioFormat, blockSize: AVAudioFrameCount) throws -> (any SurroundRenderer)? {
        #if canImport(HumPrivateDownmix)
        if let original = try OriginalDownmix(format: format, blockSize: blockSize) { return original }
        #endif
        return StereoDownmix(format: format)
    }

    var volume: Float {
        get { node.volume }
        set { node.volume = newValue }
    }

    var currentTime: TimeInterval {
        get {
            guard playing else { return pausedTime }
            guard let renderTime = node.lastRenderTime, let time = node.playerTime(forNodeTime: renderTime),
                  time.sampleTime >= 0 else { return pausedTime }
            let played = max(0, time.sampleTime - AVAudioFramePosition(renderer.latencyFrames))
            let position = Double(startFrame + played) / stereoFormat.sampleRate
            pausedTime = max(pausedTime, min(duration, position))
            return pausedTime
        }
        set {
            let resume = playing
            reset(at: newValue)
            if resume, !play() { onFinish?(self, failure ?? "Unable to seek in surround playback.") }
        }
    }

    func play() -> Bool {
        do {
            if !engine.isRunning { try engine.start() }
            if !primed {
                try renderer.reset(to: mode)
                renderedMode = mode
                try scheduleBlock()
                if !reachedEnd { try scheduleBlock() }
                primed = true
            }
            node.play()
            playing = true
            failure = nil
            return true
        } catch {
            fail(error)
            return false
        }
    }

    func pause() {
        _ = currentTime
        playing = false
        node.pause()
    }

    func stop() {
        if let outputObserver {
            NotificationCenter.default.removeObserver(outputObserver)
            self.outputObserver = nil
        }
        reset(at: 0)
        engine.stop()
    }

    private func reset(at time: TimeInterval) {
        generation += 1
        node.stop()
        playing = false
        primed = false
        reachedEnd = false
        sourceEnded = false
        tailRemaining = renderer.tailFrames
        pausedTime = max(0, min(duration, time))
        startFrame = min(file.length, AVAudioFramePosition(pausedTime * stereoFormat.sampleRate))
        file.framePosition = startFrame
        renderedMode = mode
    }

    private func scheduleBlock() throws {
        if file.framePosition == file.length && !sourceEnded {
            // A seek exactly to EOF still follows the regular completion path.
            reachedEnd = true
            let token = generation
            Task { @MainActor [weak self] in self?.completeBlock(token: token, final: true) }
            return
        }
        if sourceEnded {
            let frames = min(tailRemaining, Int(blockSize))
            input.frameLength = AVAudioFrameCount(frames)
            for channel in 0..<Int(channels) {
                vDSP_vclr(input.floatChannelData![channel], 1, vDSP_Length(frames))
            }
            tailRemaining -= frames
        } else {
            try file.read(into: input, frameCount: blockSize)
            sourceEnded = file.framePosition >= file.length || input.frameLength < blockSize
        }
        guard input.frameLength > 0,
              let output = AVAudioPCMBuffer(pcmFormat: stereoFormat, frameCapacity: input.frameLength) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        try renderer.render(input, to: output, from: renderedMode, to: mode)
        renderedMode = mode

        let token = generation
        let final = sourceEnded && tailRemaining == 0
        reachedEnd = final
        node.scheduleBuffer(output, completionCallbackType: final ? .dataPlayedBack : .dataRendered) { [weak self] _ in
            Task { @MainActor [weak self] in self?.completeBlock(token: token, final: final) }
        }
    }

    private func completeBlock(token: Int, final: Bool) {
        guard token == generation else { return }
        if final {
            node.stop()
            playing = false
            onFinish?(self, nil)
        } else if !reachedEnd {
            do { try scheduleBlock() }
            catch {
                fail(error)
                onFinish?(self, failure)
            }
        }
    }

    private func recoverOutput() {
        guard !engine.isRunning, primed else { return }
        let resume = playing
        reset(at: pausedTime)
        if resume, !play() { onFinish?(self, failure) }
    }

    private func fail(_ error: Error) {
        reset(at: currentTime)
        engine.stop()
        failure = "Surround playback failed: \(error.localizedDescription)"
    }
}
