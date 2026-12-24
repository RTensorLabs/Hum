import AVFoundation
import Foundation

/// YouTube's best audio is Opus in a WebM file. Apple's player decodes Opus but cannot open WebM, so this shows it the
/// same packets as an MP4 file.
///
/// An MP4 file lists the size of every packet at its front, before the packets have been downloaded. Opus allows any
/// packet to be padded, which decoders skip, so every packet is padded to one size: the whole file is then known from
/// the WebM file's index alone, and any part of it can be made from the ten seconds of WebM ("cluster") it lies in.
struct OpusLayout {
    enum Problem: Error { case unsupported, incomplete }
    /// `source` is the cluster's place in the WebM file, `packets` the 20 ms packets it holds.
    struct Cluster { let source: Range<Int>, packets: Range<Int> }

    static let rate = 48_000
    static let packet = 960
    /// The largest Opus frame with its first byte, and room for the padding's own three bytes at most.
    static let largest = 1276
    static let stride = 1280

    let header: Data
    let clusters: [Cluster]
    var packets: Int { clusters.last!.packets.upperBound }
    var size: Int { header.count + packets * Self.stride }
    var seconds: Double { Double(packets * Self.packet) / Double(Self.rate) }

    /// Reads the front of a WebM file of `total` bytes. Throws `incomplete` when `data` ends before the index does.
    init(webM data: Data, total: Int) throws {
        let file = EBML(data)
        guard let top = try file.element(at: 0), top.id == 0x1A45DFA3,
              let segment = try file.element(at: top.end), segment.id == 0x18538067 else { throw Problem.unsupported }
        var at = segment.body, scale = 1_000_000, length: Double?, head: [UInt8]?, times: [(time: Int, offset: Int)] = []
        while true {
            guard let part = try file.element(at: at) else { throw Problem.incomplete }
            if part.id == 0x1F43B675 { break }
            guard part.end <= file.bytes.count else { throw Problem.incomplete }
            switch part.id {
            case 0x1549A966:
                for item in try file.children(part) {
                    if item.id == 0x2AD7B1 { scale = file.int(item) }
                    if item.id == 0x4489 { length = file.float(item) }
                }
            case 0x1654AE6B:
                let tracks = try file.children(part).filter { $0.id == 0xAE }
                guard tracks.count == 1 else { throw Problem.unsupported }
                let items = try file.children(tracks[0])
                guard let codec = items.first(where: { $0.id == 0x86 }), file.data(codec) == Array("A_OPUS".utf8),
                      let setup = items.first(where: { $0.id == 0x63A2 }), !items.contains(where: { $0.id == 0x6D80 })
                else { throw Problem.unsupported }
                head = file.data(setup)
            case 0x1C53BB6B:
                for cue in try file.children(part) where cue.id == 0xBB {
                    let items = try file.children(cue)
                    guard let time = items.first(where: { $0.id == 0xB3 }), let place = items.first(where: { $0.id == 0xB7 }),
                          let offset = try file.children(place).first(where: { $0.id == 0xF1 }) else { throw Problem.unsupported }
                    times.append((file.int(time), segment.body + file.int(offset)))
                }
            default: break
            }
            at = part.end
        }
        // Mono or stereo without a channel table; anything else is left to the AAC version.
        guard scale == 1_000_000, let length, length.isFinite, length > 0, length < 1e9,
              let head, head.count >= 19, head.prefix(8).elementsEqual("OpusHead".utf8), (1...2).contains(head[9]), head[18] == 0,
              times.first?.offset == at, times.count < 65_536 else { throw Problem.unsupported }

        for (this, next) in zip(times, times.dropFirst()) where next.offset <= this.offset { throw Problem.unsupported }
        let ends = times.dropFirst().map(\.offset) + [total], starts = times.map { Self.packets($0.time) }
        guard starts[0] == 0, ends[times.count - 1] > times[times.count - 1].offset else { throw Problem.unsupported }
        // The last cluster's packets are only counted once it arrives; the length says how many to expect.
        let last = max(Self.packets(Int(length.rounded())), starts[times.count - 1] + 1)
        clusters = try times.indices.map { index in
            let end = index + 1 < times.count ? starts[index + 1] : last
            guard end > starts[index] else { throw Problem.unsupported }
            return Cluster(source: times[index].offset..<ends[index], packets: starts[index]..<end)
        }
        guard last * Self.stride < Int(UInt32.max) - (1 << 24) else { throw Problem.unsupported }
        header = MP4.header(opus: head, packets: last)
    }

    /// WebM times are whole milliseconds; packets are 20 ms, so the nearest packet is the exact one.
    private static func packets(_ milliseconds: Int) -> Int { (milliseconds + 10) / 20 }

    /// The bytes of the MP4 file that a cluster fills.
    func target(_ index: Int) -> Range<Int> {
        header.count + clusters[index].packets.lowerBound * Self.stride..<header.count + clusters[index].packets.upperBound * Self.stride
    }

    /// The cluster holding a byte of the MP4 file after its header.
    func cluster(at offset: Int) -> Int? {
        let packet = (offset - header.count) / Self.stride
        guard offset >= header.count, packet < packets else { return nil }
        var low = 0, high = clusters.count - 1
        while low < high {
            let middle = (low + high) / 2
            if clusters[middle].packets.upperBound > packet { high = middle } else { low = middle + 1 }
        }
        return low
    }

    /// A downloaded cluster as its part of the MP4 file.
    func padded(_ index: Int, from data: Data) throws -> Data {
        let file = EBML(data), cluster = clusters[index]
        guard data.count == cluster.source.count, try file.element(at: 0)?.id == 0x1F43B675 else { throw Problem.unsupported }
        var out = Data(capacity: cluster.packets.count * Self.stride), count = 0, silence: UInt8 = 0xFC, at = 0
        func add(_ packet: ArraySlice<UInt8>) {
            guard count < cluster.packets.count else { return }
            // One frame with padding: 254 bytes for each 255, then the rest.
            let first = packet[packet.startIndex], room = Self.stride - 1 - packet.count - 1
            out.append(contentsOf: [first | 3, 0x41])
            out.append(contentsOf: repeatElement(255, count: room / 255))
            out.append(UInt8(room % 255))
            out.append(contentsOf: packet.dropFirst())
            count += 1
            out.append(Data(count: count * Self.stride - out.count))
        }
        while at < file.bytes.count, let part = try file.element(at: at) {
            guard part.end <= file.bytes.count else { throw Problem.unsupported }
            if part.id == 0x1F43B675 {
                for item in try file.children(part) {
                    guard let block = item.id == 0xA3 ? item : item.id == 0xA0 ? try file.children(item).first(where: { $0.id == 0xA1 }) : nil else { continue }
                    let packet = file.bytes[try file.packet(block)]
                    silence = packet[packet.startIndex]
                    add(packet)
                }
            }
            at = part.end
        }
        guard count > 0 else { throw Problem.unsupported }
        // A packet missing from the file: an empty one, which Opus decoders bridge.
        while count < cluster.packets.count { add([silence]) }
        return out
    }
}

/// The few parts of the WebM (EBML) format that an audio file from YouTube uses.
private struct EBML {
    struct Element { let id: Int, body: Int, end: Int }
    let bytes: [UInt8]
    init(_ data: Data) { bytes = [UInt8](data) }

    /// The element at `at`, or nil when the data ends inside its header. Its body may reach past the data.
    func element(at: Int) throws -> Element? {
        guard at < bytes.count else { return nil }
        let idLength = bytes[at].leadingZeroBitCount + 1
        guard idLength <= 4 else { throw OpusLayout.Problem.unsupported }
        guard at + idLength < bytes.count else { return nil }
        let sizeAt = at + idLength, sizeLength = bytes[sizeAt].leadingZeroBitCount + 1
        guard sizeLength <= 8 else { throw OpusLayout.Problem.unsupported }
        guard sizeAt + sizeLength <= bytes.count else { return nil }
        let id = number(at, idLength), size = number(sizeAt, sizeLength) & (1 << (7 * sizeLength) - 1)
        // All ones means "unknown size", which only live recordings use.
        guard size != 1 << (7 * sizeLength) - 1, size < 1 << 40 else { throw OpusLayout.Problem.unsupported }
        return Element(id: id, body: sizeAt + sizeLength, end: sizeAt + sizeLength + size)
    }

    func children(_ parent: Element) throws -> [Element] {
        var found: [Element] = [], at = parent.body
        while at < parent.end {
            guard let item = try element(at: at), item.end <= parent.end, item.end <= bytes.count else { throw OpusLayout.Problem.unsupported }
            found.append(item)
            at = item.end
        }
        return found
    }

    func data(_ item: Element) -> [UInt8] { Array(bytes[item.body..<item.end]) }
    func int(_ item: Element) -> Int { item.end - item.body <= 7 ? number(item.body, item.end - item.body) : .max / 2 }
    func float(_ item: Element) -> Double? {
        switch item.end - item.body {
        case 4: return Double(Float(bitPattern: UInt32(number(item.body, 4))))
        case 8: return Double(bitPattern: bytes[item.body..<item.end].reduce(0) { $0 << 8 | UInt64($1) })
        default: return nil
        }
    }
    private func number(_ at: Int, _ count: Int) -> Int { bytes[at..<at + count].reduce(0) { $0 << 8 | Int($1) } }

    /// The Opus packet in a block: one frame of 20 ms, which is all YouTube uses.
    func packet(_ block: Element) throws -> Range<Int> {
        guard block.end - block.body > 4, bytes[block.body] & 0x80 != 0, bytes[block.body + 3] & 0x06 == 0 else { throw OpusLayout.Problem.unsupported }
        let start = block.body + 4, first = bytes[start], mode = first >> 3
        let long = mode < 12 ? mode & 3 == 1 : mode < 16 ? mode & 1 == 1 : mode & 3 == 3
        guard long, first & 3 == 0, block.end - start <= OpusLayout.largest else { throw OpusLayout.Problem.unsupported }
        return start..<block.end
    }
}

private enum MP4 {
    private static func be(_ value: Int, _ count: Int) -> Data { Data((0..<count).reversed().map { UInt8(truncatingIfNeeded: value >> ($0 * 8)) }) }
    private static func box(_ type: String, _ parts: Data...) -> Data {
        let body = parts.reduce(Data(), +)
        return be(body.count + 8, 4) + Data(type.utf8) + body
    }

    /// Everything before the packets: `packets` of them, each `OpusLayout.stride` bytes and 20 ms long.
    static func header(opus head: [UInt8], packets: Int) -> Data {
        let empty = movie(opus: head, packets: packets, at: 0)
        return movie(opus: head, packets: packets, at: empty.count)
    }

    private static func movie(opus head: [UInt8], packets: Int, at start: Int) -> Data {
        let rate = OpusLayout.rate, none = Data(count: 4), length = be(packets * OpusLayout.packet, 4)
        let matrix = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x4000_0000].reduce(Data()) { $0 + be($1, 4) }
        // The same fields as in the WebM file's Opus header, which stores them the other way around.
        let setup = box("dOps", Data([0, head[9], head[11], head[10], head[15], head[14], head[13], head[12], head[17], head[16], 0]))
        let entry = box("Opus", Data(count: 6) + be(1, 2) + Data(count: 8) + be(Int(head[9]), 2) + be(16, 2) + none + be(rate << 16, 4), setup)
        // The packets are listed in groups of one second, so the player need not load more than that to begin.
        let group = 50, rest = packets % group, groups = packets / group
        var runs: [Data] = []
        if groups > 0 { runs.append(be(1, 4) + be(group, 4) + be(1, 4)) }
        if rest > 0 { runs.append(be(groups + 1, 4) + be(rest, 4) + be(1, 4)) }
        var places = Data()
        for first in stride(from: 0, to: packets, by: group) { places += be(start + first * OpusLayout.stride, 4) }
        let table = box("stbl", box("stsd", none + be(1, 4), entry),
                        box("stts", none + be(1, 4) + be(packets, 4) + be(OpusLayout.packet, 4)),
                        box("stsc", none + be(runs.count, 4) + runs.reduce(Data(), +)),
                        box("stsz", none + be(OpusLayout.stride, 4) + be(packets, 4)),
                        box("stco", none + be(places.count / 4, 4) + places))
        let media = box("mdia", box("mdhd", Data(count: 12) + be(rate, 4) + length + be(0x55C4, 2) + be(0, 2)),
                        box("hdlr", none + none + Data("soun".utf8) + Data(count: 12) + Data("Hum\0".utf8)),
                        box("minf", box("smhd", none + none), box("dinf", box("dref", none + be(1, 4), box("url ", be(1, 4)))), table))
        let time = be(rate, 4) + length
        var film = Data(count: 12) + time
        film += be(0x10000, 4) + be(0x100, 2) + Data(count: 10)
        film += matrix + Data(count: 24) + be(2, 4)
        var track = be(3, 4) + Data(count: 8) + be(1, 4)
        track += none + length + Data(count: 12)
        track += be(0x100, 2) + be(0, 2) + matrix + none + none
        var out = box("ftyp", Data("iso6".utf8), none, Data("iso6mp41".utf8))
        out += box("moov", box("mvhd", film), box("trak", box("tkhd", track), media))
        out += be(packets * OpusLayout.stride + 8, 4) + Data("mdat".utf8)
        return out
    }
}

/// Plays one song's WebM file through AVPlayer while it downloads, or from a finished download.
/// Everything mutable is only touched on `queue`.
final class OpusStream: NSObject, AVAssetResourceLoaderDelegate, @unchecked Sendable {
    /// Bytes of the WebM file for a range (cut at its end), with the file's full length.
    typealias Fetch = @Sendable (Range<Int>) async throws -> (data: Data, total: Int)
    enum Failure: Error { case unsupported, refused(Int), network }

    let asset = AVURLAsset(url: URL(string: "hum-opus://song/\(UUID().uuidString).mp4")!)
    private let queue = DispatchQueue(label: "hum.opus")
    private let file: URL
    private let handle: FileHandle
    private var layout: OpusLayout?
    /// Which clusters are in the file.
    private var filled: [Bool] = []
    private var made: (cluster: Int, data: Data)?
    /// Newest first: that one is what the listener wants now.
    private var waiting: [AVAssetResourceLoadingRequest] = []
    private var work: Task<Void, Never>?
    private var transfer: (clusters: Range<Int>, task: Task<(data: Data, total: Int), Error>)?
    /// How much to ask for at once; grows while the song simply downloads on, so a long song needs few requests.
    private var step = OpusStream.front
    private var problem: Failure?
    private var stopped = false
    private var pacing = false
    private static let front = 256 * 1024
    private static let most = 1024 * 1024

    /// Why the song cannot go on; nil while it is fine.
    var failure: Failure? { queue.sync { problem } }
    /// Some of the song has arrived.
    var hasAudio: Bool { queue.sync { filled.contains(true) } }

    /// Downloads into `file`. `complete` gets the finished file on the main queue, which then belongs to the caller.
    init?(file: URL, fetch: @escaping Fetch, complete: @escaping @MainActor (URL) -> Void) {
        guard FileManager.default.createFile(atPath: file.path, contents: nil), let handle = try? FileHandle(forUpdating: file) else { return nil }
        self.file = file
        self.handle = handle
        super.init()
        asset.resourceLoader.setDelegate(self, queue: queue)
        work = Task.detached(priority: .userInitiated) { [weak self] in await self?.download(fetch, complete) }
    }

    /// Plays a finished download.
    init?(saved file: URL) {
        guard let handle = try? FileHandle(forReadingFrom: file) else { return nil }
        self.file = file
        self.handle = handle
        do {
            let total = Int(try handle.seekToEnd())
            try handle.seek(toOffset: 0)
            let layout = try OpusLayout(webM: handle.read(upToCount: Self.most) ?? Data(), total: total)
            self.layout = layout
            filled = Array(repeating: true, count: layout.clusters.count)
        } catch { return nil }
        super.init()
        asset.resourceLoader.setDelegate(self, queue: queue)
    }

    /// Ends the download and removes an unfinished file.
    func stop() {
        queue.async { [self] in
            guard !stopped else { return }
            stopped = true
            work?.cancel()
            transfer?.task.cancel()
            waiting.forEach { $0.finishLoading(with: URLError(.cancelled)) }
            waiting.removeAll()
            if filled.isEmpty || filled.contains(false) { try? FileManager.default.removeItem(at: file) }
        }
    }

    // MARK: Download

    private func download(_ fetch: @escaping Fetch, _ complete: @MainActor (URL) -> Void) async {
        do {
            var (front, total) = try await Self.load(0..<Self.front, fetch)
            var known: OpusLayout
            do { known = try OpusLayout(webM: front, total: total) } catch OpusLayout.Problem.incomplete {
                // A recording of many hours has a longer index.
                guard front.count < min(total, Self.most) else { throw Failure.unsupported }
                front += try await Self.load(front.count..<Self.most, fetch).data
                known = try OpusLayout(webM: front, total: total)
            }
            let layout = known
            let whole = layout.clusters.prefix { $0.source.upperBound <= front.count }.count
            try queue.sync {
                guard !stopped else { throw CancellationError() }
                filled = Array(repeating: false, count: layout.clusters.count)
                self.layout = layout
                try store(0..<whole, front, at: 0)
            }
            while let clusters = queue.sync(execute: { next() }) {
                try Task.checkCancellation()
                let range = layout.clusters[clusters.lowerBound].source.lowerBound..<layout.clusters[clusters.upperBound - 1].source.upperBound
                let task = Task { try await Self.load(range, fetch) }
                queue.sync { transfer = (clusters, task) }
                let result = await withTaskCancellationHandler { await task.result } onCancel: { task.cancel() }
                queue.sync { transfer = nil }
                if case .failure(let error) = result, error is CancellationError { continue } // The listener sought elsewhere.
                let part = try result.get()
                guard part.total == total, part.data.count == range.count else { throw Failure.network }
                try queue.sync { try store(clusters, part.data, at: range.lowerBound) }
            }
            if queue.sync(execute: { !stopped && !filled.contains(false) }) { await complete(file) }
        } catch is CancellationError {
        } catch { queue.sync { fail(error as? Failure ?? .unsupported) } }
    }

    private static func load(_ range: Range<Int>, _ fetch: Fetch) async throws -> (data: Data, total: Int) {
        var attempt = 0
        while true {
            do { return try await fetch(range) } catch let error as URLError {
                if error.code == .cancelled || Task.isCancelled { throw CancellationError() }
                attempt += 1
                guard attempt < 3 else { throw Failure.network }
                try await Task.sleep(for: .milliseconds(400 * attempt))
            }
        }
    }

    private func store(_ clusters: Range<Int>, _ data: Data, at offset: Int) throws {
        guard !stopped else { throw CancellationError() }
        try handle.seek(toOffset: UInt64(offset))
        try handle.write(contentsOf: data)
        for index in clusters { filled[index] = true }
        serve()
    }

    /// What to fetch next: what the player waits for and what follows it, then anything skipped.
    private func next() -> Range<Int>? {
        guard let layout, !stopped else { return nil }
        let wanted = waiting.compactMap { missing(for: $0) }.first ?? 0
        guard let first = filled[wanted...].firstIndex(of: false) ?? filled.firstIndex(of: false) else { return nil }
        var end = first + 1
        while end < filled.count, !filled[end], layout.clusters[end].source.upperBound - layout.clusters[first].source.lowerBound <= step { end += 1 }
        step = min(step * 2, Self.most)
        return first..<end
    }

    // MARK: Player requests, on `queue`

    func resourceLoader(_ loader: AVAssetResourceLoader, shouldWaitForLoadingOfRequestedResource request: AVAssetResourceLoadingRequest) -> Bool {
        guard !stopped else { return false }
        waiting.insert(request, at: 0)
        serve()
        if waiting.contains(request), let transfer, let index = missing(for: request), !transfer.clusters.contains(index) {
            // Sought past what is on its way: start with that place, in small parts again.
            step = Self.front
            transfer.task.cancel()
        }
        return true
    }

    func resourceLoader(_ loader: AVAssetResourceLoader, didCancel request: AVAssetResourceLoadingRequest) {
        waiting.removeAll { $0 === request }
    }

    /// The cluster a request waits for.
    private func missing(for request: AVAssetResourceLoadingRequest) -> Int? {
        guard let layout, let data = request.dataRequest, let index = layout.cluster(at: Int(data.currentOffset)) else { return nil }
        return filled[index] ? nil : index
    }

    private func fail(_ failure: Failure) {
        problem = failure
        serve()
    }

    private func serve() {
        waiting.removeAll { request in
            do {
                guard try answer(request) else {
                    // What is already here still plays after a failure.
                    if let problem, layout == nil || missing(for: request) != nil { throw problem }
                    return false
                }
                request.finishLoading()
            } catch { request.finishLoading(with: error) }
            return true
        }
    }

    /// Gives a request what is there; true once it has everything.
    private func answer(_ request: AVAssetResourceLoadingRequest) throws -> Bool {
        guard let layout else { return false }
        if let information = request.contentInformationRequest {
            information.contentType = AVFileType.mp4.rawValue
            information.contentLength = Int64(layout.size)
            information.isByteRangeAccessSupported = true
        }
        guard let data = request.dataRequest else { return true }
        var given = 0
        let end = data.requestsAllDataToEndOfResource ? layout.size : min(layout.size, Int(data.requestedOffset) + data.requestedLength)
        while Int(data.currentOffset) < end, !request.isCancelled {
            let at = Int(data.currentOffset)
            if at < layout.header.count {
                data.respond(with: layout.header[at..<min(end, layout.header.count)])
                continue
            }
            guard let index = layout.cluster(at: at) else { return true }
            guard filled[index] else { return false }
            // The player takes in all it is given at once, so an hour of music is handed over in steps.
            guard given < 2 else { pace(); return false }
            given += 1
            let bytes = try padded(index, layout), start = layout.target(index).lowerBound
            data.respond(with: bytes[at - start..<min(end - start, bytes.count)])
        }
        return true
    }

    private func pace() {
        guard !pacing else { return }
        pacing = true
        queue.asyncAfter(deadline: .now() + .milliseconds(50)) { [weak self] in
            self?.pacing = false
            self?.serve()
        }
    }

    private func padded(_ index: Int, _ layout: OpusLayout) throws -> Data {
        if let made, made.cluster == index { return made.data }
        let source = layout.clusters[index].source
        try handle.seek(toOffset: UInt64(source.lowerBound))
        do {
            let data = try layout.padded(index, from: handle.read(upToCount: source.count) ?? Data())
            made = (index, data)
            return data
        } catch {
            problem = .unsupported
            throw Failure.unsupported
        }
    }
}
