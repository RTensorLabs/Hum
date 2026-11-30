#if canImport(HumPrivateDownmix)
import Accelerate
import AVFoundation
import HumPrivateDownmix

final class OriginalDownmix: SurroundRenderer {
    let title = "Downmix Renderer"
    let latencyFrames: Int
    let tailFrames: Int

    private let engine: OpaquePointer
    private let channels: Int
    private let fadeFrames: Int
    private var interleavedInput: [Float]
    private var interleavedOutput: [Float]

    init?(format: AVAudioFormat, blockSize: AVAudioFrameCount) throws {
        let rate = format.sampleRate
        guard [48_000.0, 96_000.0, 192_000.0].contains(rate),
              let labels = StereoDownmix.speakerLabels(for: format) else { return nil }
        let positions = labels.compactMap(Self.speakerPosition)
        guard positions.count == labels.count, Set(positions).count == positions.count,
              positions.contains(Int32(RTDSP_FL.rawValue)),
              positions.contains(Int32(RTDSP_FR.rawValue)) else { return nil }

        guard rtdsp_abi_version() == 3 else { throw Self.failure("Unsupported renderer ABI") }
        let layout = positions.contains(where: { $0 >= Int32(RTDSP_BLC.rawValue) })
            ? RTDSP_SHARUR_916 : RTDSP_WINDOWS_71
        var handle: OpaquePointer?
        let created = rtdsp_create(UInt32(rate), positions, UInt32(positions.count),
                                   layout.rawValue, blockSize, 0, &handle)
        try Self.check(created, operation: "Configure")
        guard let handle else { throw Self.failure("Renderer returned no stream") }

        let upmix = rtdsp_set_upmix_916(handle, 0)
        if upmix != 0 {
            rtdsp_destroy(handle)
            try Self.check(upmix, operation: "Disable synthetic upmix")
        }
        self.engine = handle
        self.channels = positions.count
        self.fadeFrames = Int(rate * 0.010)
        let latency = Int(rtdsp_latency_frames(handle))
        self.latencyFrames = latency
        self.tailFrames = latency + Int(rate * 0.050)
        self.interleavedInput = Array(repeating: 0, count: Int(blockSize) * positions.count)
        self.interleavedOutput = Array(repeating: 0, count: Int(blockSize) * 2)
    }

    deinit { rtdsp_destroy(engine) }

    func reset(to mode: SurroundMode) throws {
        try Self.check(rtdsp_reset(engine), operation: "Reset")
        try setMode(mode)
    }

    func render(_ input: AVAudioPCMBuffer, to output: AVAudioPCMBuffer,
                from previous: SurroundMode, to mode: SurroundMode) throws {
        output.frameLength = input.frameLength
        guard let source = input.floatChannelData, let stereo = output.floatChannelData else {
            throw Self.failure("Expected float PCM")
        }
        let frames = Int(input.frameLength)
        interleavedInput.withUnsafeMutableBufferPointer { interleaved in
            for channel in 0..<channels {
                // The portable core rejects non-finite input rather than advancing its history.
                let signal = source[channel]
                for frame in 0..<frames {
                    let sample = signal[frame]
                    interleaved[frame * channels + channel] = sample.isFinite ? sample : 0
                }
            }
        }

        if previous == mode {
            try process(start: 0, count: frames)
        } else {
            let fadeOut = min(fadeFrames, frames / 2)
            let fadeIn = min(fadeFrames, frames - fadeOut)
            try process(start: 0, count: fadeOut)
            try setMode(mode)
            try process(start: fadeOut, count: frames - fadeOut)
            for frame in 0..<(fadeOut + fadeIn) {
                let gain = frame < fadeOut
                    ? 1 - Float(frame + 1) / Float(fadeOut)
                    : Float(frame - fadeOut + 1) / Float(fadeIn)
                interleavedOutput[2 * frame] *= gain
                interleavedOutput[2 * frame + 1] *= gain
            }
        }

        interleavedOutput.withUnsafeBufferPointer { interleaved in
            vDSP_mmov(interleaved.baseAddress!, stereo[0], 1, vDSP_Length(frames), 2, 1)
            vDSP_mmov(interleaved.baseAddress! + 1, stereo[1], 1, vDSP_Length(frames), 2, 1)
        }
    }

    private func process(start: Int, count: Int) throws {
        guard count > 0 else { return }
        let status = interleavedInput.withUnsafeBufferPointer { input in
            interleavedOutput.withUnsafeMutableBufferPointer { output in
                rtdsp_process(engine, input.baseAddress! + start * channels, count * channels,
                              output.baseAddress! + start * 2, count * 2, UInt32(count))
            }
        }
        try Self.check(status, operation: "Render")
    }

    private func setMode(_ mode: SurroundMode) throws {
        try Self.check(rtdsp_set_compare(engine, mode == .front ? 1 : 0), operation: "Switch listening mode")
    }

    private static func check(_ status: Int32, operation: String) throws {
        guard status == 0 else { throw failure("\(operation) failed (\(status))") }
    }

    private static func failure(_ message: String) -> Error {
        NSError(domain: "Hum Downmix Renderer", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }

    private static func speakerPosition(_ label: AudioChannelLabel) -> Int32? {
        let position: rtdsp_speaker
        switch label {
        case kAudioChannelLabel_Left: position = RTDSP_FL
        case kAudioChannelLabel_Right: position = RTDSP_FR
        case kAudioChannelLabel_Center: position = RTDSP_FC
        case kAudioChannelLabel_LFEScreen: position = RTDSP_LFE
        case kAudioChannelLabel_RearSurroundLeft, kAudioChannelLabel_LeftBackSurround: position = RTDSP_BL
        case kAudioChannelLabel_RearSurroundRight, kAudioChannelLabel_RightBackSurround: position = RTDSP_BR
        case kAudioChannelLabel_LeftSurround, kAudioChannelLabel_LeftSurroundDirect, kAudioChannelLabel_LeftSideSurround:
            position = RTDSP_SL
        case kAudioChannelLabel_RightSurround, kAudioChannelLabel_RightSurroundDirect, kAudioChannelLabel_RightSideSurround:
            position = RTDSP_SR
        case kAudioChannelLabel_LeftTopFront: position = RTDSP_TFL
        case kAudioChannelLabel_RightTopFront: position = RTDSP_TFR
        case kAudioChannelLabel_LeftTopMiddle, kAudioChannelLabel_LeftTopSurround: position = RTDSP_TSL
        case kAudioChannelLabel_RightTopMiddle, kAudioChannelLabel_RightTopSurround: position = RTDSP_TSR
        case kAudioChannelLabel_LeftTopRear, kAudioChannelLabel_TopBackLeft: position = RTDSP_TBL
        case kAudioChannelLabel_RightTopRear, kAudioChannelLabel_TopBackRight: position = RTDSP_TBR
        default: return nil
        }
        return Int32(position.rawValue)
    }
}
#endif
