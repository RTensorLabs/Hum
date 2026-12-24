// Plays and checks a WebM file through OpusStream without any network:
//   swiftc -swift-version 5 -parse-as-library macOS/Sources/OpusStream.swift macOS/test/OpusStreamTest.swift -o /tmp/opus-test
//   /tmp/opus-test macOS/test/fixtures/tone.webm [the same song as an MP4 file]
import AVFoundation

private func check(_ passed: Bool, _ message: String) {
    print(passed ? "ok  " : "FAIL", message)
    if !passed { failed = true }
}
nonisolated(unsafe) private var failed = false

private final class Server: @unchecked Sendable {
    let bytes: Data, delay: Int, broken: Int?
    private let lock = NSLock()
    private var log: [Range<Int>] = []
    var asked: [Range<Int>] { lock.withLock { log } }
    init(_ bytes: Data, delay: Int = 0, broken: Int? = nil) { self.bytes = bytes; self.delay = delay; self.broken = broken }
    func fetch(_ range: Range<Int>) async throws -> (data: Data, total: Int) {
        lock.withLock { log.append(range) }
        try await Task.sleep(for: .milliseconds(delay))
        if let broken, range.upperBound > broken { throw OpusStream.Failure.refused(403) }
        return (bytes[range.clamped(to: 0..<bytes.count)], bytes.count)
    }
}

@main @MainActor struct OpusStreamTest {
    static let unbuffered: Void = { setvbuf(stdout, nil, _IONBF, 0) }()
    static func target() -> URL { FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a") }
    static func until(_ seconds: Double, _ done: () -> Bool) async -> Bool {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end { if done() { return true }; try? await Task.sleep(for: .milliseconds(20)) }
        return done()
    }
    static func player(_ asset: AVURLAsset) -> AVPlayer {
        let player = AVPlayer(playerItem: AVPlayerItem(asset: asset))
        player.isMuted = true
        return player
    }

    static func decode(_ file: URL) async throws -> [Float] {
        let asset = AVURLAsset(url: file), reader = try AVAssetReader(asset: asset)
        let output = AVAssetReaderTrackOutput(track: try await asset.loadTracks(withMediaType: .audio)[0], outputSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsNonInterleaved: false, AVNumberOfChannelsKey: 1, AVSampleRateKey: 48000])
        reader.add(output)
        reader.startReading()
        var sound: [Float] = []
        while let block = output.copyNextSampleBuffer()?.dataBuffer {
            var part = [Float](repeating: 0, count: block.dataLength / 4)
            _ = part.withUnsafeMutableBytes { CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: $0.count, destination: $0.baseAddress!) }
            sound += part
        }
        check(reader.status == .completed, "\(file.lastPathComponent.suffix(12)) decodes")
        return sound
    }

    static func main() async throws {
        _ = unbuffered
        let source = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
        let layout = try OpusLayout(webM: source, total: source.count)
        check(layout.clusters.count > 2, "\(layout.clusters.count) clusters, \(layout.seconds) s")
        check(zip(layout.clusters, layout.clusters.dropFirst()).allSatisfy { $0.packets.upperBound == $1.packets.lowerBound && $0.source.upperBound == $1.source.lowerBound }, "clusters follow each other")
        check((0..<layout.size).filter { $0 % 997 == 0 && $0 >= layout.header.count }.allSatisfy { layout.target(layout.cluster(at: $0)!).contains($0) }, "every byte finds its cluster")

        // The MP4 file as a whole: every packet there, and sound in it.
        let copy = target()
        var bytes = layout.header
        for (index, cluster) in layout.clusters.enumerated() {
            let part = try layout.padded(index, from: source[cluster.source])
            check(part.count == layout.target(index).count, "cluster \(index) fills its place")
            bytes += part
        }
        check(bytes.count == layout.size, "planned size")
        try bytes.write(to: copy)
        let sound = try await decode(copy)
        check(abs(Double(sound.count) / 48000 - layout.seconds) < 0.05, "decodes to \(Double(sound.count) / 48000) s")
        if CommandLine.arguments.count > 2 {
            // The same packets unpadded, e.g. from: ffmpeg -i song.webm -c copy song.mp4
            let plain = try await decode(URL(fileURLWithPath: CommandLine.arguments[2]))
            let shared = min(plain.count, sound.count), shift = (0...400).first { offset in (20000..<20400).allSatisfy { sound[$0 + offset] == plain[$0] } }
            check(shift != nil, "lines up with the unpadded copy (shift \(shift ?? -1))")
            if let shift { check((0..<shared - 500).allSatisfy { sound[$0 + shift] == plain[$0] }, "\(shared) samples identical to the unpadded copy, of \(sound.count) and \(plain.count)") }
        }
        try FileManager.default.removeItem(at: copy)

        // The whole download, then the finished file.
        var finished: URL?
        let server = Server(source), file = target()
        let whole = OpusStream(file: file, fetch: { try await server.fetch($0) }, complete: { finished = $0 })!
        let first = player(whole.asset)
        first.play()
        check(await until(5) { first.currentTime().seconds > 0.3 }, "plays while it downloads")
        check(await until(20) { finished != nil }, "download completes")
        let shown = first.currentItem!.duration.seconds
        check(abs(shown - layout.seconds) < 0.05, "player shows the real length: \(shown)")
        first.pause()
        whole.stop()
        try await Task.sleep(for: .milliseconds(100))
        check(try Data(contentsOf: file) == source, "the finished file is YouTube's own")

        guard let again = OpusStream(saved: file) else { check(false, "saved file opens"); exit(1) }
        let replay = player(again.asset)
        check(await until(5) { replay.currentItem?.status == .readyToPlay }, "saved file opens")
        await replay.seek(to: CMTime(seconds: layout.seconds - 3, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
        var ended = false
        let token = NotificationCenter.default.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: replay.currentItem, queue: .main) { _ in ended = true }
        replay.play()
        check(await until(6) { ended }, "saved file plays to its end after a seek")
        NotificationCenter.default.removeObserver(token)
        again.stop()

        // A slow connection: a seek to the end fetches the end first.
        if source.count > 1_000_000 {
            let slow = Server(source, delay: 700), file = target()
            let stream = OpusStream(file: file, fetch: { try await slow.fetch($0) }, complete: { _ in })!
            let seeker = player(stream.asset), start = Date()
            seeker.play()
            check(await until(5) { seeker.currentTime().seconds > 0.1 }, "slow connection: starts after \(Date().timeIntervalSince(start)) s")
            let goal = layout.seconds - 20
            await seeker.seek(to: CMTime(seconds: goal, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
            check(await until(4) { seeker.currentTime().seconds > goal + 0.3 }, "slow connection: seeks ahead")
            stream.stop()
            check(await until(1) { !FileManager.default.fileExists(atPath: file.path) }, "an unfinished file is removed")
        }

        // The connection is refused half way: what is there plays, then the player hears of it.
        if source.count > 1_000_000 {
            let half = Server(source, broken: source.count / 2), file = target()
            let stream = OpusStream(file: file, fetch: { try await half.fetch($0) }, complete: { _ in })!
            let player = player(stream.asset)
            player.play()
            check(await until(5) { player.currentTime().seconds > 0.5 }, "refused half way: starts")
            check(stream.failure.map { "\($0)" } == "refused(403)", "refused half way: known")
            stream.stop()
        }

        // Refused by the server, and a file this cannot repackage.
        for (name, server, expected) in [("refused", Server(source, broken: 0), "refused(403)"), ("other format", Server(Data(source.reversed())), "unsupported"),
                                         ("damaged index", Server(source.prefix(60)), "unsupported")] {
            let file = target()
            let stream = OpusStream(file: file, fetch: { try await server.fetch($0) }, complete: { _ in })!
            let player = player(stream.asset)
            player.play()
            check(await until(5) { player.currentItem?.status == .failed }, "\(name): the player hears of it")
            check(stream.failure.map { "\($0)" } == expected, "\(name): \(stream.failure.map { "\($0)" } ?? "none")")
            stream.stop()
            check(await until(1) { !FileManager.default.fileExists(atPath: file.path) }, "\(name): nothing is left behind")
        }
        // Damaged audio must never crash the app.
        for step in stride(from: 40, to: source.count, by: max(1, source.count / 400)) {
            var bad = source
            bad[step] ^= 0xFF
            if let layout = try? OpusLayout(webM: bad, total: bad.count) {
                for (index, cluster) in layout.clusters.enumerated() where cluster.source.upperBound <= bad.count { _ = try? layout.padded(index, from: bad[cluster.source]) }
            }
        }
        check(true, "damaged files are turned down quietly")
        try? FileManager.default.removeItem(at: file)
        exit(failed ? 1 : 0)
    }
}
