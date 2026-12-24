import AVFoundation
import Foundation

/// Played and prefetched YouTube Music audio, kept on disk like Android's 128 MB playback cache.
/// A song is written to a `.part` file and only renamed to `<id>.webm` (Opus) or `<id>.m4a` (AAC, for songs without
/// Opus) once every byte has arrived, so a cached file is always complete. Least recently played songs are evicted first.
@MainActor
final class AudioCache {
    nonisolated static let limit: Int64 = 256 * 1024 * 1024
    private nonisolated static let chunk: Int64 = 2 * 1024 * 1024

    private let directory: URL
    private let session: URLSession
    /// The number tells a download apart from an earlier one of the same song that is still winding down.
    private var downloads: [String: (number: Int, task: Task<Void, Never>)] = [:]
    private var downloadCount = 0
    var didStore: ((String, URL) -> Void)?

    init() {
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        directory = caches.appendingPathComponent(Bundle.main.bundleIdentifier ?? "com.rtensorlabs.hum.mac")
            .appendingPathComponent("songs", isDirectory: true)
        // Until 0.1.13 every song was kept as AAC, also those with better audio; they are fetched again.
        try? FileManager.default.removeItem(at: directory.deletingLastPathComponent().appendingPathComponent("playback-audio"))
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 20
        configuration.httpMaximumConnectionsPerHost = 2
        session = URLSession(configuration: configuration)
        // Partial files from an interrupted run are never complete; discard them.
        for file in (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
        where file.pathExtension == "part" { try? FileManager.default.removeItem(at: file) }
    }

    private static func valid(_ id: String) -> Bool {
        id.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil
    }

    private func file(_ id: String, _ type: String) -> URL { directory.appendingPathComponent(id + "." + type) }
    private func saved(_ id: String) -> URL? {
        guard Self.valid(id) else { return nil }
        return ["webm", "m4a"].map { file(id, $0) }.first { FileManager.default.fileExists(atPath: $0.path) }
    }

    /// The complete cached song, marked as just played.
    func cached(_ id: String) -> URL? {
        guard let url = saved(id) else { return nil }
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
        return url
    }

    func isCached(_ id: String) -> Bool { saved(id) != nil }

    func isDownloading(_ id: String) -> Bool { downloads[id] != nil }

    /// Stops fetching a song nobody is listening to any more.
    func cancel(_ id: String) { downloads.removeValue(forKey: id)?.task.cancel() }

    /// Clear History also removes the songs themselves; the one playing goes on from its open file.
    func removeAll() {
        for id in downloads.keys { cancel(id) }
        for url in (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? [] {
            try? FileManager.default.removeItem(at: url)
        }
    }

    func remove(_ id: String) {
        cancel(id)
        while let url = saved(id), (try? FileManager.default.removeItem(at: url)) != nil {}
    }

    /// A place for a song that downloads as it plays; `keep` takes it over once it is complete.
    func partial(_ id: String) -> URL? {
        guard Self.valid(id) else { return nil }
        downloadCount += 1
        return file("\(id).\(downloadCount)", "part")
    }

    func keep(_ id: String, _ partial: URL) {
        let size = (try? partial.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        let target = file(id, "webm")
        try? FileManager.default.removeItem(at: target)
        guard size > 0, size <= Self.limit / 4, (try? FileManager.default.moveItem(at: partial, to: target)) != nil else {
            try? FileManager.default.removeItem(at: partial)
            return
        }
        evict(keeping: target)
    }

    /// Download a resolved stream in the background. A second request for the same song is ignored.
    func store(_ id: String, from url: URL, userAgent: String?) {
        guard Self.valid(id), downloads[id] == nil, !isCached(id) else { return }
        let target = file(id, "m4a")
        downloadCount += 1
        let number = downloadCount
        let partial = file("\(id).\(number)", "part")
        let session = session
        let task = Task.detached(priority: .utility) {
            await AudioCache.download(url, userAgent: userAgent, to: partial, session: session)
        }
        downloads[id] = (number, Task { [weak self] in
            let complete = await withTaskCancellationHandler { await task.value } onCancel: { task.cancel() }
            self?.finish(id, number: number, complete: complete && !Task.isCancelled, partial: partial, target: target)
        })
    }

    private func finish(_ id: String, number: Int, complete: Bool, partial: URL, target: URL) {
        let current = downloads[id]?.number == number
        if current { downloads.removeValue(forKey: id) }
        guard complete, current else { try? FileManager.default.removeItem(at: partial); return }
        try? FileManager.default.removeItem(at: target)
        do {
            try FileManager.default.moveItem(at: partial, to: target)
            evict(keeping: target)
            didStore?(id, target)
        } catch { try? FileManager.default.removeItem(at: partial) }
    }

    /// Ranged requests, the way YouTube's own players fetch audio; one unranged request is throttled.
    private nonisolated static func part(_ range: Range<Int64>, of url: URL, userAgent: String?, session: URLSession) async throws -> (Data, Int64) {
        var request = URLRequest(url: url)
        request.setValue("bytes=\(range.lowerBound)-\(range.upperBound - 1)", forHTTPHeaderField: "Range")
        if let userAgent { request.setValue(userAgent, forHTTPHeaderField: "User-Agent") }
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 206, let place = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Range"),
              let size = place.split(separator: "/").last.flatMap({ Int64($0) }), size > 0 else { throw OpusStream.Failure.refused(status) }
        return (data, size)
    }

    /// One part of a song of known length, asked for like Android and YouTube's own web player do.
    func part(_ range: Range<Int>, of url: URL, length: Int, userAgent: String?) async throws -> Data {
        guard var link = URLComponents(url: url, resolvingAgainstBaseURL: false) else { throw URLError(.badURL) }
        let range = range.clamped(to: 0..<length)
        // The signed query stays as it is, byte for byte.
        let query = (link.percentEncodedQuery ?? "").split(separator: "&").filter { !$0.hasPrefix("range=") }
        link.percentEncodedQuery = (query + ["range=\(range.lowerBound)-\(range.upperBound - 1)"]).joined(separator: "&")
        guard let place = link.url else { throw URLError(.badURL) }
        var request = URLRequest(url: place)
        if let userAgent { request.setValue(userAgent, forHTTPHeaderField: "User-Agent") }
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 || status == 206 else { throw OpusStream.Failure.refused(status) }
        guard data.count == range.count else { throw URLError(.networkConnectionLost) }
        return data
    }

    private nonisolated static func download(_ url: URL, userAgent: String?, to partial: URL, session: URLSession) async -> Bool {
        FileManager.default.createFile(atPath: partial.path, contents: nil)
        guard let handle = try? FileHandle(forWritingTo: partial) else { return false }
        defer { try? handle.close() }
        var offset: Int64 = 0
        var total: Int64?
        while total == nil || offset < total! {
            if Task.isCancelled { return false }
            guard let (data, size) = try? await part(offset..<offset + chunk, of: url, userAgent: userAgent, session: session),
                  !data.isEmpty, size <= limit / 4 else { return false }
            total = size
            do { try handle.write(contentsOf: data) } catch { return false }
            offset += Int64(data.count)
        }
        return offset == total
    }

    private func evict(keeping current: URL) {
        let keys: [URLResourceKey] = [.contentModificationDateKey, .fileSizeKey]
        let files = ((try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: keys)) ?? [])
            .filter { $0.pathExtension != "part" }
            .compactMap { url -> (URL, Date, Int64)? in
                guard let values = try? url.resourceValues(forKeys: Set(keys)) else { return nil }
                return (url, values.contentModificationDate ?? .distantPast, Int64(values.fileSize ?? 0))
            }
            .sorted { $0.1 < $1.1 }
        var used = files.reduce(0) { $0 + $1.2 }
        for (url, _, size) in files where used > Self.limit && url.lastPathComponent != current.lastPathComponent {
            try? FileManager.default.removeItem(at: url)
            used -= size
        }
    }
}
