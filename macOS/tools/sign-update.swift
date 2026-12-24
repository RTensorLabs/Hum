// Makes macOS/update.json, which tells installed copies of Hum for Mac about a new version (see MacUpdater.swift).
//   swift macOS/tools/sign-update.swift new-key <key file>                    prints the public key for MacUpdater.swift
//   swift macOS/tools/sign-update.swift <key file> <version> <zip> <notes>    prints update.json
// The key file stays out of the repository. Without it no update can be published, so keep a copy somewhere safe.
import CryptoKit
import Foundation

func stop(_ text: String) -> Never { FileHandle.standardError.write(Data((text + "\n").utf8)); exit(1) }
let args = Array(CommandLine.arguments.dropFirst())

if args.first == "new-key", args.count == 2 {
    let key = Curve25519.Signing.PrivateKey()
    guard !FileManager.default.fileExists(atPath: args[1]),
          FileManager.default.createFile(atPath: args[1], contents: Data(key.rawRepresentation.base64EncodedString().utf8), attributes: [.posixPermissions: 0o600])
    else { stop("Could not write a new key to \(args[1]). An existing key is never replaced.") }
    print(key.publicKey.rawRepresentation.base64EncodedString())
} else if args.count == 4 {
    guard let text = try? String(contentsOfFile: args[0], encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines),
          let raw = Data(base64Encoded: text), let key = try? Curve25519.Signing.PrivateKey(rawRepresentation: raw) else { stop("No usable key in \(args[0]).") }
    guard let zip = try? Data(contentsOf: URL(fileURLWithPath: args[2])) else { stop("Could not read \(args[2]).") }
    let (version, notes) = (args[1], args[3])
    let sum = SHA256.hash(data: zip).map { String(format: "%02x", $0) }.joined()
    let url = "https://github.com/RTensorLabs/Hum/releases/download/v\(version)-macos/\(URL(fileURLWithPath: args[2]).lastPathComponent)"
    // The same text as MacUpdate.signed in MacUpdater.swift.
    let signed = ["Hum for Mac update", version, url, String(zip.count), sum, notes].joined(separator: "\n")
    let update: [String: Any] = ["version": version, "notes": notes, "url": url, "size": zip.count, "sha256": sum,
                                 "signature": try key.signature(for: Data(signed.utf8)).base64EncodedString()]
    let json = try JSONSerialization.data(withJSONObject: update, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
    print(String(decoding: json, as: UTF8.self))
} else { stop("Use: new-key <key file>, or <key file> <version> <zip> <notes>") }
