// Checks which updates the Mac app accepts:
//   swiftc -swift-version 5 -parse-as-library macOS/Sources/Updates.swift macOS/Sources/MacUpdater.swift macOS/test/UpdatesTest.swift -o /tmp/updates-test
//   /tmp/updates-test
import CryptoKit
import Foundation

@main struct UpdatesTest {
    static func main() throws {
        var failed = false
        func check(_ passed: Bool, _ message: String) { print(passed ? "ok  " : "FAIL", message); if !passed { failed = true } }
        func newer(_ a: String, _ b: String) -> Bool { AppVersion(a)! > AppVersion(b)! }
        check(newer("0.1.10", "0.1.9") && newer("1.0", "0.9.9") && newer("0.2", "0.1.99") && !newer("0.1", "0.1.0") && !newer("0.1.0", "0.1"), "versions compare by number")
        check(["", "1.", "a.1", "1.2.3.4.5", "-1.0", "1.9999999"].allSatisfy { AppVersion($0) == nil }, "other text is no version")

        let key = Curve25519.Signing.PrivateKey(), open = key.publicKey.rawRepresentation.base64EncodedString()
        let good = "https://github.com/RTensorLabs/Hum/releases/download/v0.2.0-macos/Hum-macOS-0.2.0.zip"
        func file(_ url: String = good, size: Int = 10, version: String = "0.2.0", signer: Curve25519.Signing.PrivateKey? = nil, change: (inout [String: Any]) -> Void = { _ in }) throws -> Data {
            let signature = try (signer ?? key).signature(for: MacUpdate.signed(version: version, notes: "New.", url: url, size: size, sha256: "ab"))
            var json: [String: Any] = ["version": version, "notes": "New.", "url": url, "size": size, "sha256": "ab", "signature": signature.base64EncodedString()]
            change(&json)
            return try JSONSerialization.data(withJSONObject: json)
        }
        func accepts(_ data: Data) -> Bool { (try? MacUpdate.read(data, key: open)) != nil }
        check(try accepts(file()), "a signed update is accepted")
        check(try !accepts(file(signer: .init())), "one signed with another key is not")
        for (name, value) in ["version": "0.3.0", "notes": "Other.", "url": good + "x", "size": 11, "sha256": "ac", "signature": "AAAA"] as [String: Any] {
            check(try !accepts(file { $0[name] = value }), "a changed \(name) is refused")
        }
        for url in ["http://github.com/RTensorLabs/Hum/releases/download/v1/a.zip", "https://github.com/Other/Hum/releases/download/v1/a.zip", "https://example.com/RTensorLabs/Hum/releases/download/a.zip",
                    "https://github.com/RTensorLabs/Hum/releases/download/../../../x/a.zip", "https://a@github.com/RTensorLabs/Hum/releases/download/v1/a.zip"] {
            check(try !accepts(file(url)), "refused: \(url)")
        }
        check(try !accepts(file(size: 0)) && !accepts(Data("{}".utf8)), "an empty update is refused")
        exit(failed ? 1 : 0)
    }
}
