import Accelerate
import AVFoundation

enum SurroundMode: String, Codable {
    case downmix, front
}

protocol SurroundRenderer {
    var title: String { get }
    var latencyFrames: Int { get }
    var tailFrames: Int { get }
    func reset(to mode: SurroundMode) throws
    func render(_ input: AVAudioPCMBuffer, to output: AVAudioPCMBuffer,
                from previous: SurroundMode, to mode: SurroundMode) throws
}

struct StereoDownmix: SurroundRenderer {
    let title = "Built-in downmix"
    let latencyFrames = 0
    let tailFrames = 0

    private static let descriptionsOffset = MemoryLayout<AudioChannelLayout>.offset(of: \.mChannelDescriptions)!
    private let frontLeft: Int
    private let frontRight: Int
    private let left: [Float]
    private let right: [Float]
    private let gain: Float

    init?(format: AVAudioFormat) {
        guard let labels = Self.speakerLabels(for: format),
              let frontLeft = labels.firstIndex(of: kAudioChannelLabel_Left),
              let frontRight = labels.firstIndex(of: kAudioChannelLabel_Right) else { return nil }

        let coefficients = labels.compactMap(Self.coefficients)
        guard coefficients.count == labels.count else { return nil }
        self.frontLeft = frontLeft
        self.frontRight = frontRight
        // Use one gain for both channels and both modes. Correlated full-scale inputs
        // cannot clip the fold-down, and the front pair has the same gain in each mode.
        let headroom = 1 / max(coefficients.map(\.0).reduce(0, +), coefficients.map(\.1).reduce(0, +))
        gain = headroom
        left = coefficients.map { $0.0 * headroom }
        right = coefficients.map { $0.1 * headroom }
    }

    func reset(to mode: SurroundMode) {}

    func render(_ input: AVAudioPCMBuffer, to output: AVAudioPCMBuffer,
                from previous: SurroundMode, to mode: SurroundMode) {
        output.frameLength = input.frameLength
        guard let source = input.floatChannelData, let stereo = output.floatChannelData else { return }
        let frames = Int(input.frameLength)
        let length = vDSP_Length(frames)
        for (side, front, weights) in [(0, frontLeft, left), (1, frontRight, right)] {
            let samples = stereo[side]
            var frontGain = gain
            vDSP_vsmul(source[front], 1, &frontGain, samples, 1, length)

            if previous == .downmix || mode == .downmix {
                let fadeFrames = min(frames, max(1, Int(input.format.sampleRate * 0.010)))
                for channel in weights.indices where channel != front && weights[channel] != 0 {
                    var weight = weights[channel]
                    let signal = source[channel]
                    if previous == mode {
                        vDSP_vsma(signal, 1, &weight, samples, 1, samples, 1, length)
                    } else {
                        for frame in 0..<fadeFrames {
                            let progress = Float(frame + 1) / Float(fadeFrames)
                            let blend = mode == .downmix ? progress : 1 - progress
                            samples[frame] += signal[frame] * weight * blend
                        }
                        if mode == .downmix, frames > fadeFrames {
                            let tail = samples + fadeFrames
                            vDSP_vsma(signal + fadeFrames, 1, &weight, tail, 1, tail, 1,
                                      vDSP_Length(frames - fadeFrames))
                        }
                    }
                }
            }
            for frame in 0..<frames {
                let sample = samples[frame]
                samples[frame] = sample.isFinite ? min(1, max(-1, sample)) : 0
            }
        }
    }

    private static func coefficients(_ label: AudioChannelLabel) -> (Float, Float)? {
        let minus3dB: Float = 0.70710678
        switch label {
        case kAudioChannelLabel_Left: return (1, 0)
        case kAudioChannelLabel_Right: return (0, 1)
        case kAudioChannelLabel_Center: return (minus3dB, minus3dB)
        case kAudioChannelLabel_LFEScreen, kAudioChannelLabel_LFE2, kAudioChannelLabel_LFE3:
            return (0, 0)
        case kAudioChannelLabel_LeftSurround, kAudioChannelLabel_LeftSurroundDirect,
             kAudioChannelLabel_RearSurroundLeft, kAudioChannelLabel_LeftSideSurround,
             kAudioChannelLabel_LeftBackSurround, kAudioChannelLabel_LeftCenter, kAudioChannelLabel_LeftWide,
             kAudioChannelLabel_LeftTopFront, kAudioChannelLabel_LeftTopMiddle, kAudioChannelLabel_LeftTopRear,
             kAudioChannelLabel_LeftTopSurround, kAudioChannelLabel_TopBackLeft:
            return (minus3dB, 0)
        case kAudioChannelLabel_RightSurround, kAudioChannelLabel_RightSurroundDirect,
             kAudioChannelLabel_RearSurroundRight, kAudioChannelLabel_RightSideSurround,
             kAudioChannelLabel_RightBackSurround, kAudioChannelLabel_RightCenter, kAudioChannelLabel_RightWide,
             kAudioChannelLabel_RightTopFront, kAudioChannelLabel_RightTopMiddle, kAudioChannelLabel_RightTopRear,
             kAudioChannelLabel_RightTopSurround, kAudioChannelLabel_TopBackRight:
            return (0, minus3dB)
        case kAudioChannelLabel_CenterSurround, kAudioChannelLabel_CenterSurroundDirect,
             kAudioChannelLabel_CenterTopFront, kAudioChannelLabel_CenterTopMiddle,
             kAudioChannelLabel_CenterTopRear, kAudioChannelLabel_TopBackCenter:
            return (0.5, 0.5)
        default: return nil
        }
    }

    static func speakerLabels(for format: AVAudioFormat) -> [AudioChannelLabel]? {
        let count = Int(format.channelCount)
        guard (3...16).contains(count), let layout = format.channelLayout,
              let labels = labels(in: layout.layout, count: count),
              Set(labels).count == count else { return nil }
        return labels
    }

    private static func labels(in layout: UnsafePointer<AudioChannelLayout>,
                               count: Int) -> [AudioChannelLabel]? {
        if layout.pointee.mChannelLayoutTag == kAudioChannelLayoutTag_UseChannelDescriptions {
            return describedLabels(in: layout, count: count)
        }
        let bitmap = layout.pointee.mChannelLayoutTag == kAudioChannelLayoutTag_UseChannelBitmap
        let property = bitmap ? kAudioFormatProperty_ChannelLayoutForBitmap : kAudioFormatProperty_ChannelLayoutForTag
        var specifier = bitmap ? layout.pointee.mChannelBitmap.rawValue : layout.pointee.mChannelLayoutTag
        let specifierSize = UInt32(MemoryLayout<UInt32>.size)
        var size: UInt32 = 0
        guard AudioFormatGetPropertyInfo(property, specifierSize, &specifier, &size) == noErr else { return nil }
        let requiredSize = descriptionsOffset + count * MemoryLayout<AudioChannelDescription>.stride
        guard size >= requiredSize else { return nil }
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioChannelLayout>.alignment)
        defer { buffer.deallocate() }
        guard AudioFormatGetProperty(property, specifierSize, &specifier, &size, buffer) == noErr,
              size >= requiredSize else { return nil }
        return describedLabels(in: buffer.assumingMemoryBound(to: AudioChannelLayout.self), count: count)
    }

    private static func describedLabels(in layout: UnsafePointer<AudioChannelLayout>,
                                        count: Int) -> [AudioChannelLabel]? {
        guard layout.pointee.mNumberChannelDescriptions == count else { return nil }
        let first = (UnsafeRawPointer(layout) + descriptionsOffset).assumingMemoryBound(to: AudioChannelDescription.self)
        return (0..<count).map { first[$0].mChannelLabel }
    }
}
