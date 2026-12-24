import UIKit

/// Tells the listener about a newer Hum. iOS only lets the app that installed Hum replace it, so SideStore or AltStore
/// does that; Hum hands it the file. Both read the same `sidestore.json`.
@MainActor
final class PhoneUpdater {
    let updates = Updates(feed: URL(string: "https://raw.githubusercontent.com/RTensorLabs/Hum/ios/iOS/sidestore.json")!, read: PhoneUpdater.read)
    private static let guide = URL(string: "https://github.com/RTensorLabs/Hum/blob/ios/iOS/INSTALL.md")!
    private static let stores = [("sidestore", "SideStore"), ("altstore", "AltStore")]

    nonisolated static func read(_ data: Data) throws -> Updates.Release {
        struct Source: Decodable {
            struct App: Decodable { let bundleIdentifier: String, versions: [Version] }
            struct Version: Decodable { let version: String, localizedDescription: String?, downloadURL: String, size: Int, minOSVersion: String? }
            let apps: [App]
        }
        let system = ProcessInfo.processInfo.operatingSystemVersion
        let current = AppVersion("\(system.majorVersion).\(system.minorVersion)")
        let releases: [Updates.Release] = try JSONDecoder().decode(Source.self, from: data).apps
            .first { $0.bundleIdentifier == "com.rtensorlabs.hum.ios" }?.versions.compactMap { item in
                guard let version = AppVersion(item.version), let url = URL(string: item.downloadURL), Updates.isRelease(url) else { return nil }
                // Not offered where it would not open.
                if let needed = item.minOSVersion.flatMap(AppVersion.init), let current, current < needed { return nil }
                return .init(version: version, notes: item.localizedDescription ?? "", url: url, size: item.size)
            } ?? []
        guard let newest = releases.max(by: { $0.version < $1.version }) else { throw Updates.Problem("Could not read the list of versions.") }
        return newest
    }

    /// The installers on this iPhone, or the guide where there is none (Hum came by cable).
    private var ways: [[String]] {
        let found = Self.stores.filter { UIApplication.shared.canOpenURL(URL(string: $0.0 + "://")!) }.map { [$0.0, "Update with " + $0.1] }
        return found.isEmpty ? [["guide", "How to Update"]] : found
    }

    var snapshot: [String: Any] { updates.snapshot.merging(["ways": ways]) { $1 } }

    func install(with way: String) {
        guard let release = updates.release else { return }
        guard Self.stores.contains(where: { $0.0 == way }) else { UIApplication.shared.open(Self.guide); return }
        var link = URLComponents()
        link.scheme = way
        link.host = "install"
        link.percentEncodedQuery = "url=" + (release.url.absoluteString.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")
        guard let url = link.url else { return }
        UIApplication.shared.open(url) { [weak self] opened in
            if !opened { self?.updates.fail("Could not open the app that installed Hum. Update Hum there.") }
        }
    }
}
