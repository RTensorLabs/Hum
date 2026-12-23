import AVFoundation
import Foundation

/// Played and prefetched YouTube Music audio, kept on disk like Android's 128 MB playback cache.
/// A song is written to a `.part` file and only renamed to `<id>.m4a` once every byte has arrived,
/// so a cached file is always complete. Least recently played songs are evicted first.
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
            .appendingPathComponent("playback-audio", isDirectory: true)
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

    private func file(_ id: String) -> URL { directory.appendingPathComponent(id + ".m4a") }

    /// The complete cached song, marked as just played.
    func cached(_ id: String) -> URL? {
        guard Self.valid(id) else { return nil }
        let url = file(id)
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
        return url
    }

    func isCached(_ id: String) -> Bool {
        Self.valid(id) && FileManager.default.fileExists(atPath: file(id).path)
    }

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
        guard Self.valid(id) else { return }
        cancel(id)
        try? FileManager.default.removeItem(at: file(id))
    }

    /// Download a resolved stream in the background. A second request for the same song is ignored.
    func store(_ id: String, from url: URL, userAgent: String?) {
        guard Self.valid(id), downloads[id] == nil, !isCached(id) else { return }
        let target = file(id)
        downloadCount += 1
        let number = downloadCount
        let partial = directory.appendingPathComponent("\(id).\(number).part")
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
            evict(keeping: id)
            didStore?(id, target)
        } catch { try? FileManager.default.removeItem(at: partial) }
    }

    /// Ranged requests, the way YouTube's own players fetch audio; one unranged request is throttled.
    private nonisolated static func download(_ url: URL, userAgent: String?, to partial: URL, session: URLSession) async -> Bool {
        FileManager.default.createFile(atPath: partial.path, contents: nil)
        guard let handle = try? FileHandle(forWritingTo: partial) else { return false }
        defer { try? handle.close() }
        var offset: Int64 = 0
        var total: Int64?
        while total == nil || offset < total! {
            if Task.isCancelled { return false }
            var request = URLRequest(url: url)
            request.setValue("bytes=\(offset)-\(offset + chunk - 1)", forHTTPHeaderField: "Range")
            if let userAgent { request.setValue(userAgent, forHTTPHeaderField: "User-Agent") }
            guard let (data, response) = try? await session.data(for: request),
                  let http = response as? HTTPURLResponse, http.statusCode == 206, !data.isEmpty,
                  let range = http.value(forHTTPHeaderField: "Content-Range"),
                  let size = range.split(separator: "/").last.flatMap({ Int64($0) }),
                  size > 0, size <= limit / 4 else { return false }
            total = size
            do { try handle.write(contentsOf: data) } catch { return false }
            offset += Int64(data.count)
        }
        return offset == total
    }

    private func evict(keeping current: String) {
        let keys: [URLResourceKey] = [.contentModificationDateKey, .fileSizeKey]
        let files = ((try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: keys)) ?? [])
            .filter { $0.pathExtension == "m4a" }
            .compactMap { url -> (URL, Date, Int64)? in
                guard let values = try? url.resourceValues(forKeys: Set(keys)) else { return nil }
                return (url, values.contentModificationDate ?? .distantPast, Int64(values.fileSize ?? 0))
            }
            .sorted { $0.1 < $1.1 }
        var used = files.reduce(0) { $0 + $1.2 }
        for (url, _, size) in files where used > Self.limit && url != file(current) {
            try? FileManager.default.removeItem(at: url)
            used -= size
        }
    }
}
