import Foundation

/// A version such as 0.1.14, compared number by number.
struct AppVersion: Comparable, CustomStringConvertible {
    let parts: [Int]
    init?(_ text: String) {
        let found = text.split(separator: ".", omittingEmptySubsequences: false).map { $0.count < 7 && $0.allSatisfy(\.isNumber) ? Int($0) : nil }
        guard (1...4).contains(found.count), !found.contains(nil) else { return nil }
        parts = found.compactMap { $0 }
    }
    static var installed: AppVersion? { (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String).flatMap(AppVersion.init) }
    var description: String { parts.map(String.init).joined(separator: ".") }
    static func < (a: AppVersion, b: AppVersion) -> Bool {
        for index in 0..<max(a.parts.count, b.parts.count) {
            let (x, y) = (index < a.parts.count ? a.parts[index] : 0, index < b.parts.count ? b.parts[index] : 0)
            if x != y { return x < y }
        }
        return false
    }
    static func == (a: AppVersion, b: AppVersion) -> Bool { !(a < b) && !(b < a) }
}

/// Looks for a newer Hum and tells the page. How it is installed differs per platform.
@MainActor
final class Updates {
    struct Release { let version: AppVersion, notes: String, url: URL, size: Int }
    /// A failure with a sentence for the listener.
    struct Problem: LocalizedError { let errorDescription: String?; init(_ text: String) { errorDescription = text } }

    /// Where the published version is listed, and how that file is read.
    private let feed: URL
    private let read: (Data) throws -> Release
    private(set) var release: Release?
    private var checking = false
    private(set) var message = ""
    /// Percent downloaded while an update is on its way.
    var progress: Int? { didSet { if progress != oldValue { didChange?() } } }
    var didChange: (() -> Void)?
    private let checkedKey = "HumCheckedForUpdate"
    private static let interval: TimeInterval = 12 * 60 * 60

    init(feed: URL, read: @escaping (Data) throws -> Release) {
        self.feed = feed
        self.read = read
    }

    /// Now and then by itself; a failure then stays quiet, since the listener did not ask.
    func checkIfDue() {
        let last = UserDefaults.standard.object(forKey: checkedKey) as? Date ?? .distantPast
        // A date in the future comes from a clock that was wrong.
        if abs(last.timeIntervalSinceNow) > Self.interval { check(quiet: true) }
    }

    func check(quiet: Bool = false) {
        guard !checking, progress == nil else { return }
        checking = true
        message = ""
        didChange?()
        Task { @MainActor in
            defer { checking = false; didChange?() }
            do {
                let found = try read(try await Self.load(feed))
                UserDefaults.standard.set(Date(), forKey: checkedKey)
                release = AppVersion.installed.map { found.version > $0 } == true ? found : nil
                if release == nil { message = "You’re up to date." }
            } catch {
                if !quiet { message = error is Problem ? error.localizedDescription : "Could not check for updates. Check your connection and try again." }
            }
        }
    }

    func fail(_ text: String) {
        progress = nil
        message = text
        didChange?()
    }

    var snapshot: [String: Any] {
        ["installed": AppVersion.installed?.description ?? "", "available": release?.version.description as Any? ?? NSNull(),
         "notes": release?.notes ?? "", "checking": checking, "progress": progress as Any? ?? NSNull(), "message": message]
    }

    private static func load(_ url: URL) async throws -> Data {
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.setValue("Hum", forHTTPHeaderField: "User-Agent")
        let (data, response) = try await URLSession(configuration: .ephemeral).data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count < 1 << 20 else { throw URLError(.badServerResponse) }
        return data
    }

    /// Releases are only ever downloaded from Hum's own page on GitHub.
    nonisolated static func isRelease(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == "github.com" && url.user == nil && url.port == nil && url.query == nil && url.fragment == nil
            && url.path.hasPrefix("/RTensorLabs/Hum/releases/download/") && !url.pathComponents.contains("..")
    }
}
