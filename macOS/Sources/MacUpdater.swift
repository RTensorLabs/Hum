import AppKit
import CryptoKit

/// The Mac app's update file, `macOS/update.json` on the `mac` branch, made by `tools/sign-update.swift`.
/// Hum has no Apple Developer signature to go by, so every update is signed with a key of its own: only the holder of
/// that key can publish something this app installs, whatever happens to the web page it came from.
struct MacUpdate: Codable {
    let version: String, notes: String, url: String, size: Int, sha256: String, signature: String

    static let publicKey = "p5yXKIT7Q3Wvs6YbRPjPtLxJYj6W7bhpch575Iv22hA="
    /// Everything the signature covers.
    static func signed(version: String, notes: String, url: String, size: Int, sha256: String) -> Data {
        Data(["Hum for Mac update", version, url, String(size), sha256, notes].joined(separator: "\n").utf8)
    }

    static func read(_ data: Data, key: String = publicKey) throws -> (MacUpdate, Updates.Release) {
        let update = try JSONDecoder().decode(MacUpdate.self, from: data)
        guard let raw = Data(base64Encoded: key), let key = try? Curve25519.Signing.PublicKey(rawRepresentation: raw),
              let signature = Data(base64Encoded: update.signature),
              key.isValidSignature(signature, for: signed(version: update.version, notes: update.notes, url: update.url, size: update.size, sha256: update.sha256)),
              let version = AppVersion(update.version), let url = URL(string: update.url), Updates.isRelease(url),
              (1...200_000_000).contains(update.size) else { throw Updates.Problem("The update could not be verified, so it was not used.") }
        return (update, .init(version: version, notes: update.notes, url: url, size: update.size))
    }
}

/// Downloads a newer Hum, checks it, puts it in this app's place and opens it.
@MainActor
final class MacUpdater {
    private var update: MacUpdate?
    private(set) lazy var updates = Updates(feed: feed) { [weak self] data in
        let (update, release) = try MacUpdate.read(data)
        self?.update = update
        return release
    }
    private let feed: URL
    private var timer: Timer?

    init(feed: URL = URL(string: "https://raw.githubusercontent.com/RTensorLabs/Hum/mac/macOS/update.json")!) { self.feed = feed }

    func start() {
        updates.checkIfDue()
        timer = Timer.scheduledTimer(withTimeInterval: 60 * 60, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.updates.checkIfDue() }
        }
    }

    func install() {
        guard updates.progress == nil, let update, let release = updates.release else { return }
        updates.progress = 0
        Task { @MainActor in
            do {
                try await install(update, release)
            } catch {
                updates.fail(error is Updates.Problem ? error.localizedDescription : "The update could not be installed. Try again, or download it from GitHub.")
            }
        }
    }

    private func install(_ update: MacUpdate, _ release: Updates.Release) async throws {
        let app = Bundle.main.bundleURL, files = FileManager.default
        // macOS runs an app opened straight from Downloads from a hidden read-only copy.
        guard app.pathExtension == "app", !app.path.contains("/AppTranslocation/"), files.isWritableFile(atPath: app.deletingLastPathComponent().path) else {
            throw Updates.Problem("Move Hum to your Applications folder and open it from there, then update.")
        }
        // On the same disk as the app, so that putting it in place is a single step that cannot stop half way.
        let folder = try files.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: app, create: true)
        defer { try? files.removeItem(at: folder) }
        let archive = try await download(release, to: folder.appendingPathComponent("Hum.zip"))
        let fresh = try await Task.detached { try Self.unpack(archive, update, in: folder) }.value
        _ = try files.replaceItemAt(app, withItemAt: fresh)
        reopen(app)
    }

    private func download(_ release: Updates.Release, to file: URL) async throws -> URL {
        let watcher = Progress(size: release.size) { [weak self] share in
            Task { @MainActor in if let self, self.updates.progress != nil { self.updates.progress = share } }
        }
        let (part, response) = try await URLSession(configuration: .ephemeral).download(from: release.url, delegate: watcher)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        try FileManager.default.moveItem(at: part, to: file)
        return file
    }

    /// The new app, once its size, checksum, code signature, identity and version are what the signed update says.
    private nonisolated static func unpack(_ archive: URL, _ update: MacUpdate, in folder: URL) throws -> URL {
        let broken = Updates.Problem("The update did not arrive intact. Try again.")
        let data = try Data(contentsOf: archive, options: .mappedIfSafe)
        guard data.count == update.size, SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == update.sha256.lowercased() else { throw broken }
        let target = folder.appendingPathComponent("new", isDirectory: true)
        let ditto = Process()
        ditto.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        ditto.arguments = ["-x", "-k", archive.path, target.path]
        try ditto.run()
        ditto.waitUntilExit()
        let app = target.appendingPathComponent("Hum.app", isDirectory: true)
        guard ditto.terminationStatus == 0, let bundle = Bundle(url: app), bundle.bundleIdentifier == Bundle.main.bundleIdentifier,
              bundle.infoDictionary?["CFBundleShortVersionString"] as? String == update.version, let program = bundle.executableURL,
              FileManager.default.isExecutableFile(atPath: program.path) else { throw broken }
        var code: SecStaticCode?
        let flags = SecCSFlags(rawValue: kSecCSCheckAllArchitectures | kSecCSStrictValidate | kSecCSCheckNestedCode)
        guard SecStaticCodeCreateWithPath(app as CFURL, [], &code) == errSecSuccess, let code,
              SecStaticCodeCheckValidity(code, flags, nil) == errSecSuccess else { throw broken }
        if let needed = (bundle.infoDictionary?["LSMinimumSystemVersion"] as? String).flatMap(AppVersion.init) {
            let system = ProcessInfo.processInfo.operatingSystemVersion
            guard AppVersion("\(system.majorVersion).\(system.minorVersion)").map({ $0 >= needed }) == true else {
                throw Updates.Problem("This update needs macOS \(needed) or later.")
            }
        }
        return app
    }

    /// Opens the new Hum once this one has quit; two at a time would share the same library.
    private func reopen(_ app: URL) {
        let helper = Process()
        helper.executableURL = URL(fileURLWithPath: "/bin/sh")
        helper.arguments = ["-c", "while /bin/kill -0 \"$1\" 2>/dev/null; do /bin/sleep 0.2; done; exec /usr/bin/open \"$2\"", "hum-update",
                            String(ProcessInfo.processInfo.processIdentifier), app.path]
        do {
            try helper.run()
            NSApp.terminate(nil)
        } catch { updates.fail("The update is installed. Quit Hum and open it again to use it.") }
    }

    private final class Progress: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
        private let size: Int
        private let report: @Sendable (Int) -> Void
        private var watch: NSKeyValueObservation?
        init(size: Int, report: @escaping @Sendable (Int) -> Void) { self.size = size; self.report = report }
        func urlSession(_ session: URLSession, didCreateTask task: URLSessionTask) {
            let (size, report) = (Int64(size), report)
            watch = task.observe(\.countOfBytesReceived) { task, _ in report(Int(min(99, task.countOfBytesReceived * 100 / size))) }
        }
    }
}
