import AppKit
import NaturalLanguage
import SwiftUI
import Translation

@available(macOS 15.0, *)
@MainActor
enum LyricTranslation {
    static func english(_ lines: [String], in window: NSWindow) async throws -> [String]? {
        let recognizer = NLLanguageRecognizer()
        recognizer.processString(lines.joined(separator: "\n"))
        guard let language = recognizer.dominantLanguage, language != .undetermined else {
            throw Failure.unknownLanguage
        }
        if language == .english { return nil }

        let source = Locale.Language(identifier: language.rawValue)
        let target = Locale.Language(identifier: "en")
        let availability = await LanguageAvailability().status(from: source, to: target)
        guard availability != .unsupported else { throw Failure.unsupported }
        if #available(macOS 26.0, *), availability == .installed {
            return try await translate(lines, using: TranslationSession(installedSource: source, target: target))
        }

        guard window.attachedSheet == nil else { throw Failure.windowBusy }
        return try await withCheckedThrowingContinuation { continuation in
            let sheet = NSWindow()
            var result: Result<[String], Error> = .failure(Failure.cancelled)
            sheet.contentViewController = NSHostingController(rootView: DownloadView(
                source: source, target: target,
                cancel: { [weak window, weak sheet] in
                    guard let sheet else { return }
                    window?.endSheet(sheet, returnCode: .cancel)
                },
                translate: { [weak window, weak sheet] session in
                    do {
                        result = .success(try await translate(lines, using: session))
                    } catch {
                        result = .failure(error)
                    }
                    guard let sheet, window?.attachedSheet === sheet else { return }
                    window?.endSheet(sheet, returnCode: .OK)
                }
            ))
            window.beginSheet(sheet) { [weak sheet] response in
                sheet?.contentViewController = nil
                continuation.resume(with: response == .OK ? result : .failure(Failure.cancelled))
            }
        }
    }

    private static func translate(_ lines: [String], using session: TranslationSession) async throws -> [String] {
        let requests = lines.enumerated().map {
            TranslationSession.Request(sourceText: $0.element, clientIdentifier: String($0.offset))
        }
        let responses = try await session.translations(from: requests)
        var translations = Array(repeating: "", count: lines.count)
        for response in responses {
            guard let id = response.clientIdentifier, let index = Int(id),
                  translations.indices.contains(index) else { continue }
            translations[index] = response.targetText
        }
        guard translations.allSatisfy({ !$0.isEmpty }) else { throw Failure.incomplete }
        return translations
    }

    private struct DownloadView: View {
        let source: Locale.Language
        let target: Locale.Language
        let cancel: () -> Void
        let translate: (TranslationSession) async -> Void

        var body: some View {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 12) {
                    ProgressView().controlSize(.small)
                    Text("Translating lyrics into English").font(.headline)
                }
                Text("macOS may ask to download a language for on-device translation.")
                    .foregroundStyle(.secondary)
                Button("Cancel", action: cancel)
                    .keyboardShortcut(.cancelAction)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .padding(20)
            .frame(width: 370)
            .translationTask(source: source, target: target, action: translate)
        }
    }

    private enum Failure: LocalizedError {
        case unknownLanguage, unsupported, windowBusy, cancelled, incomplete

        var errorDescription: String? {
            switch self {
            case .unknownLanguage: "Hum couldn’t identify the lyrics’ language."
            case .unsupported: "macOS doesn’t support English translation from this language."
            case .windowBusy: "Close the current sheet and try translating again."
            case .cancelled: "Translation cancelled."
            case .incomplete: "Some lyrics could not be translated. Try again."
            }
        }
    }
}
