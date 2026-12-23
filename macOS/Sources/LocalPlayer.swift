import AppKit
import AVFoundation
import CryptoKit
import Foundation
import ImageIO
import UniformTypeIdentifiers

@MainActor
final class LocalPlayer: NSObject, AVAudioPlayerDelegate {
    var didChange: (() -> Void)?

    private struct TrackRecord: Codable, Equatable {
        let id: String
        var title: String
        var artist: String
        var album: String
        var duration: Double
        let storedFilename: String
        let sourcePath: String?
        /// The cover's file name in Covers. Songs of one album share a file.
        var cover: String?
        /// Covers used to be kept in library.json itself; `moveCoversOut` turns them into files.
        var artwork: Data?

        func toSnapshotDictionary() -> [String: Any] {
            var entry: [String: Any] = [
                "id": id,
                "title": title,
                "artist": artist,
                "album": album,
                "duration": duration.isFinite && duration >= 0 ? duration : 0.0
            ]
            if let cover { entry["artwork"] = "\(LocalPlayer.coverScheme)://art/\(cover)" }
            return entry
        }
    }

    private struct LibraryState: Codable {
        var tracks: [TrackRecord]
        var currentID: String?
        var queue: [String]
        var volume: Double
        var surroundMode: SurroundMode?
    }

    private struct ExtractedMetadata {
        let title: String
        let artist: String
        let album: String
        let duration: Double
        let artwork: Data?
    }

    private nonisolated static let defaultVolume: Double = 0.68
    private static let maxHistoryCount = 50
    private static let saveDebounceNanoseconds: UInt64 = 250_000_000

    private let fileManager = FileManager.default
    private let libraryDirectory: URL
    private let tracksDirectory: URL
    private let coversDirectory: URL
    nonisolated static let coverScheme = "hum-cover"
    private let manifestURL: URL
    /// library.json exists but could not be read. It is set aside, not overwritten, by the next save.
    private var manifestUnreadable = false

    private var tracks: [TrackRecord] = []
    private var currentID: String?
    private var queue: [String] = []
    private var history: [String] = []
    private var isPlaying: Bool = false
    private var volume: Double = LocalPlayer.defaultVolume
    private var error: String?
    private var surroundMode: SurroundMode = .downmix
    private var sourceChannels: Int?

    private var player: (any TrackPlayback)?
    /// The song was started for the online queue, which decides what plays after it.
    private var playsAlone = false
    var didEnd: ((String) -> Void)?
    private(set) var catalogueRevision = 0
    var position: Double { currentPosition() }
    private var saveTask: Task<Void, Never>?
    private var importTask: Task<Void, Never>?

    init(libraryDirectory: URL? = nil) {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
        let libraryDir = libraryDirectory ?? appSupport
            .appendingPathComponent("Hum", isDirectory: true)
            .appendingPathComponent("LocalLibrary", isDirectory: true)
        self.libraryDirectory = libraryDir
        self.tracksDirectory = libraryDir.appendingPathComponent("Tracks", isDirectory: true)
        self.coversDirectory = libraryDir.appendingPathComponent("Covers", isDirectory: true)
        self.manifestURL = libraryDir.appendingPathComponent("library.json", isDirectory: false)
        super.init()
        loadPersistedLibrary()
    }

    deinit {
        saveTask?.cancel()
        importTask?.cancel()
    }

    func importFiles(chooseFolder: Bool = false) {
        guard importTask == nil, NSApp?.keyWindow?.attachedSheet == nil else { return }
        let panel = NSOpenPanel()
        panel.canChooseFiles = !chooseFolder
        panel.canChooseDirectories = chooseFolder
        panel.allowsMultipleSelection = true
        if !chooseFolder { panel.allowedContentTypes = [.audio] }
        panel.prompt = "Import"
        panel.message = chooseFolder ? "Choose folders containing audio files." : "Choose audio files to add to your Hum library."

        let handleSelection: (NSApplication.ModalResponse) -> Void = { [weak self] response in
            guard response == .OK, !panel.urls.isEmpty else { return }
            let urls = panel.urls
            Task { @MainActor [weak self] in
                if chooseFolder {
                    let files = await Task.detached(priority: .userInitiated) {
                        urls.flatMap { directory -> [URL] in
                            let keys: [URLResourceKey] = [.isRegularFileKey, .contentTypeKey]
                            guard let contents = FileManager.default.enumerator(at: directory, includingPropertiesForKeys: keys,
                                    options: [.skipsHiddenFiles, .skipsPackageDescendants]) else { return [] }
                            return contents.compactMap { item in
                                guard let url = item as? URL,
                                      let values = try? url.resourceValues(forKeys: Set(keys)),
                                      values.isRegularFile == true, values.contentType?.conforms(to: .audio) == true
                                else { return nil }
                                return url
                            }.sorted { $0.path.localizedStandardCompare($1.path) == .orderedAscending }
                        }
                    }.value
                    if files.isEmpty {
                        self?.error = "No audio files were found in the selected folders."
                        self?.didChange?()
                    } else { self?.startImport(files) }
                } else { self?.startImport(urls) }
            }
        }

        if let window = NSApp?.keyWindow ?? NSApp?.mainWindow {
            panel.beginSheetModal(for: window, completionHandler: handleSelection)
        } else {
            panel.begin(completionHandler: handleSelection)
        }
    }

    func play(_ id: String, then remaining: [String] = []) {
        queue.insert(contentsOf: remaining.filter { trackIndex(for: $0) != nil }, at: 0)
        if !remaining.isEmpty { scheduleSave() }
        startPlaying(id, recordHistory: true)
    }

    func playAlone(_ id: String) {
        startPlaying(id, recordHistory: true, alone: true)
    }

    func playQueued(at index: Int) {
        guard queue.indices.contains(index) else { return }
        let id = queue[index]
        queue.removeFirst(index + 1)
        scheduleSave()
        startPlaying(id, recordHistory: true)
    }

    func toggle() {
        if isPlaying, let player = player {
            player.pause()
            isPlaying = false
            didChange?()
            return
        }

        if let player = player {
            player.volume = Float(volume)
            if player.play() {
                isPlaying = true
                error = nil
            } else {
                isPlaying = false
                error = (player as? SurroundPlayback)?.failure ?? "Unable to resume playback."
            }
            didChange?()
            return
        }

        if let currentID = currentID, trackIndex(for: currentID) != nil {
            startPlaying(currentID, recordHistory: false)
            return
        }

        if let queuedID = popNextValidQueuedID() {
            scheduleSave()
            startPlaying(queuedID, recordHistory: false)
            return
        }

        if let first = tracks.first {
            startPlaying(first.id, recordHistory: false)
        }
    }

    func pauseIfPlaying() {
        if isPlaying { toggle() }
    }

    func next() {
        if let queuedID = popNextValidQueuedID() {
            scheduleSave()
            startPlaying(queuedID, recordHistory: true)
            return
        }

        guard !tracks.isEmpty else { return }
        let nextIndex: Int
        if let currentID = currentID, let idx = trackIndex(for: currentID) {
            nextIndex = (idx + 1) % tracks.count
        } else {
            nextIndex = 0
        }
        startPlaying(tracks[nextIndex].id, recordHistory: true)
    }

    func previous() {
        guard !tracks.isEmpty else { return }

        if currentPosition() > 3.0, let player = player {
            player.currentTime = 0
            didChange?()
            return
        }

        while let previousID = history.popLast() {
            if previousID != currentID, trackIndex(for: previousID) != nil {
                startPlaying(previousID, recordHistory: false)
                return
            }
        }

        if let currentID = currentID, let idx = trackIndex(for: currentID) {
            if tracks.count == 1 {
                if let player = player {
                    player.currentTime = 0
                    didChange?()
                } else {
                    startPlaying(tracks[0].id, recordHistory: false)
                }
                return
            }
            let prevIndex = (idx - 1 + tracks.count) % tracks.count
            startPlaying(tracks[prevIndex].id, recordHistory: false)
            return
        }

        startPlaying(tracks[0].id, recordHistory: false)
    }

    func seek(_ seconds: Double) {
        guard seconds.isFinite else { return }
        guard let player = player else { return }

        let knownDuration = resolvedDuration(for: player, trackID: currentID)
        let clamped: Double
        if knownDuration > 0 {
            clamped = min(max(0.0, seconds), knownDuration)
        } else {
            clamped = max(0.0, seconds)
        }
        player.currentTime = clamped
        didChange?()
    }

    func setVolume(_ volume: Double) {
        guard volume.isFinite else { return }
        let clamped = Self.clampVolume(volume)
        self.volume = clamped
        player?.volume = Float(clamped)
        scheduleSave()
        didChange?()
    }

    func setSurroundMode(_ mode: SurroundMode, for id: String) {
        guard id == currentID, let surround = player as? SurroundPlayback else { return }
        surround.mode = mode
        surroundMode = mode
        scheduleSave()
        didChange?()
    }

    func enqueue(_ id: String, next: Bool) {
        guard trackIndex(for: id) != nil else {
            error = "Cannot queue unknown track."
            didChange?()
            return
        }
        if next {
            queue.insert(id, at: 0)
        } else {
            queue.append(id)
        }
        scheduleSave()
        didChange?()
    }

    func removeFromQueue(at index: Int) {
        guard queue.indices.contains(index) else { return }
        queue.remove(at: index)
        scheduleSave()
        didChange?()
    }

    func clearQueue() {
        guard !queue.isEmpty else { return }
        queue.removeAll()
        scheduleSave()
        didChange?()
    }

    func moveInQueue(from: Int, to: Int) {
        guard queue.indices.contains(from), to >= 0, to <= queue.count, from != to else {
            return
        }
        let item = queue.remove(at: from)
        let destination = min(to, queue.count)
        queue.insert(item, at: destination)
        scheduleSave()
        didChange?()
    }

    func snapshot(includeCatalogue: Bool = true) -> [String: Any] {
        let currentValue: Any = currentID ?? NSNull()
        let errorValue: Any = error ?? NSNull()
        let position = currentPosition()
        var state: [String: Any] = [
            "currentID": currentValue,
            "position": position.isFinite && position >= 0 ? position : 0.0,
            "playing": isPlaying,
            "volume": Self.clampVolume(volume),
            "sourceChannels": sourceChannels as Any? ?? NSNull(),
            "surroundMode": (player as? SurroundPlayback)?.mode.rawValue as Any? ?? NSNull(),
            "surroundRenderer": (player as? SurroundPlayback)?.rendererTitle as Any? ?? NSNull(),
            "queue": queue,
            "error": errorValue
        ]
        if includeCatalogue { state["tracks"] = tracks.map { $0.toSnapshotDictionary() } }
        return state
    }

    // MARK: - AVAudioPlayerDelegate

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        let playerID = ObjectIdentifier(player)
        Task { @MainActor [weak self] in
            self?.handlePlaybackFinished(playerID: playerID, successfully: flag)
        }
    }

    nonisolated func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
        let playerID = ObjectIdentifier(player)
        let message = error?.localizedDescription ?? "Audio decoding failed."
        Task { @MainActor [weak self] in
            self?.handleDecodeError(playerID: playerID, message: message)
        }
    }

    // MARK: - Playback Internals

    private func startPlaying(_ id: String, recordHistory: Bool, alone: Bool = false) {
        playsAlone = alone
        guard let idx = trackIndex(for: id) else {
            error = "Track not found in library."
            didChange?()
            return
        }

        let track = tracks[idx]
        let fileURL = tracksDirectory.appendingPathComponent(track.storedFilename, isDirectory: false)
        guard fileManager.fileExists(atPath: fileURL.path) else {
            stopCurrentPlayer()
            isPlaying = false
            error = "Audio file for \"\(track.title)\" is missing."
            didChange?()
            return
        }

        let original: AVAudioPlayer
        let surround: SurroundPlayback?
        do {
            original = try AVAudioPlayer(contentsOf: fileURL)
            surround = original.numberOfChannels > 2 ? try SurroundPlayback(url: fileURL, mode: surroundMode) : nil
        } catch {
            stopCurrentPlayer()
            isPlaying = false
            self.error = "Failed to open \"\(track.title)\": \(error.localizedDescription)"
            didChange?()
            return
        }

        stopCurrentPlayer()
        let newPlayer: any TrackPlayback
        if let surround {
            surround.onFinish = { [weak self] player, failure in
                if let failure {
                    self?.handleDecodeError(playerID: ObjectIdentifier(player), message: failure)
                } else {
                    self?.handlePlaybackFinished(playerID: ObjectIdentifier(player), successfully: true)
                }
            }
            newPlayer = surround
        } else {
            original.delegate = self
            newPlayer = original
        }
        newPlayer.volume = Float(volume)

        guard ((newPlayer as? AVAudioPlayer)?.prepareToPlay() ?? true), newPlayer.play() else {
            newPlayer.stop()
            isPlaying = false
            error = (newPlayer as? SurroundPlayback)?.failure ?? "Unable to start playback for \"\(track.title)\"."
            didChange?()
            return
        }

        if recordHistory, let previousID = currentID, previousID != id {
            history.append(previousID)
            if history.count > Self.maxHistoryCount {
                history.removeFirst(history.count - Self.maxHistoryCount)
            }
        }

        player = newPlayer
        sourceChannels = Int(original.numberOfChannels)
        currentID = id
        isPlaying = true
        error = nil

        if tracks[idx].duration <= 0, newPlayer.duration.isFinite, newPlayer.duration > 0 {
            tracks[idx].duration = newPlayer.duration
            catalogueRevision += 1
        }

        scheduleSave()
        didChange?()
    }

    private func handlePlaybackFinished(playerID: ObjectIdentifier, successfully flag: Bool) {
        guard let currentPlayer = player, ObjectIdentifier(currentPlayer) == playerID else { return }

        if !flag {
            isPlaying = false
            error = error ?? "Playback ended unexpectedly."
            didChange?()
            return
        }

        if playsAlone, let currentID {
            isPlaying = false
            currentPlayer.currentTime = 0
            didChange?()
            didEnd?(currentID)
            return
        }

        if let queuedID = popNextValidQueuedID() {
            scheduleSave()
            startPlaying(queuedID, recordHistory: true)
            return
        }

        if let currentID = currentID,
           let idx = trackIndex(for: currentID),
           idx + 1 < tracks.count {
            startPlaying(tracks[idx + 1].id, recordHistory: true)
            return
        }

        isPlaying = false
        currentPlayer.currentTime = 0
        didChange?()
    }

    private func handleDecodeError(playerID: ObjectIdentifier, message: String) {
        guard let currentPlayer = player, ObjectIdentifier(currentPlayer) == playerID else { return }
        isPlaying = false
        error = message
        didChange?()
    }

    private func stopCurrentPlayer() {
        (player as? AVAudioPlayer)?.delegate = nil
        player?.stop()
        player = nil
        sourceChannels = nil
    }

    private func popNextValidQueuedID() -> String? {
        while !queue.isEmpty {
            let candidate = queue.removeFirst()
            if trackIndex(for: candidate) != nil {
                return candidate
            }
        }
        return nil
    }

    private func trackIndex(for id: String) -> Int? {
        tracks.firstIndex { $0.id == id }
    }

    private func currentPosition() -> Double {
        guard let player = player else { return 0.0 }
        let time = player.currentTime
        guard time.isFinite, time >= 0 else { return 0.0 }
        let duration = resolvedDuration(for: player, trackID: currentID)
        return duration > 0 ? min(time, duration) : time
    }

    private func resolvedDuration(for player: any TrackPlayback, trackID: String?) -> Double {
        if player.duration.isFinite, player.duration > 0 {
            return player.duration
        }
        if let trackID = trackID, let idx = trackIndex(for: trackID), tracks[idx].duration > 0 {
            return tracks[idx].duration
        }
        return 0.0
    }

    // MARK: - Import & Metadata

    func startImport(_ urls: [URL]) {
        guard !urls.isEmpty, importTask == nil else { return }
        importTask = Task { @MainActor [weak self] in
            await self?.processImportedURLs(urls)
            self?.importTask = nil
        }
    }

    private func processImportedURLs(_ urls: [URL]) async {
        do {
            try ensureStorageDirectories()
        } catch {
            self.error = "Unable to prepare local library storage: \(error.localizedDescription)"
            didChange?()
            return
        }

        let existingSourcePaths = Set(tracks.compactMap { record -> String? in
            guard let path = record.sourcePath else { return nil }
            let localURL = tracksDirectory.appendingPathComponent(record.storedFilename, isDirectory: false)
            return fileManager.fileExists(atPath: localURL.path) ? path : nil
        })

        let tracksDir = tracksDirectory, coversDir = coversDirectory
        let currentImport = Task { () -> ([TrackRecord], [String]) in
            var imported: [TrackRecord] = []
            var failures: [String] = []
            var seenSources = existingSourcePaths

            for sourceURL in urls {
                if Task.isCancelled { break }
                let canonicalPath = sourceURL.standardizedFileURL.path
                if seenSources.contains(canonicalPath) {
                    continue
                }

                let didAccess = sourceURL.startAccessingSecurityScopedResource()
                defer {
                    if didAccess {
                        sourceURL.stopAccessingSecurityScopedResource()
                    }
                }

                let id = UUID().uuidString
                let storedFilename = Self.makeStoredFilename(for: sourceURL, id: id)
                let destinationURL = tracksDir.appendingPathComponent(storedFilename, isDirectory: false)

                do {
                    try await Self.copyFile(from: sourceURL, to: destinationURL)
                    let metadata = try await Self.extractMetadata(localURL: destinationURL, originalURL: sourceURL)
                    let record = TrackRecord(
                        id: id,
                        title: metadata.title,
                        artist: metadata.artist,
                        album: metadata.album,
                        duration: metadata.duration,
                        storedFilename: storedFilename,
                        sourcePath: canonicalPath,
                        cover: metadata.artwork.flatMap { Self.storeCover($0, in: coversDir) }
                    )
                    imported.append(record)
                    seenSources.insert(canonicalPath)
                } catch {
                    try? FileManager.default.removeItem(at: destinationURL)
                    failures.append("\(sourceURL.lastPathComponent): \(error.localizedDescription)")
                }
            }

            return (imported, failures)
        }

        let (imported, failures) = await currentImport.value

        if !imported.isEmpty {
            tracks.append(contentsOf: imported)
            catalogueRevision += 1
        }

        if failures.isEmpty {
            if !imported.isEmpty {
                error = nil
            }
        } else if imported.isEmpty {
            error = failures.first ?? "Failed to import selected audio files."
        } else {
            error = "Imported \(imported.count) file(s); \(failures.count) failed (\(failures.first ?? "unsupported file"))."
        }

        if !imported.isEmpty { persistLibraryNow() }
        didChange?()
    }

    private nonisolated static func copyFile(from sourceURL: URL, to destinationURL: URL) async throws {
        try await Task.detached(priority: .userInitiated) {
            let fm = FileManager.default
            if fm.fileExists(atPath: destinationURL.path) {
                try fm.removeItem(at: destinationURL)
            }
            try fm.copyItem(at: sourceURL, to: destinationURL)
        }.value
    }

    private nonisolated static func extractMetadata(localURL: URL, originalURL: URL) async throws -> ExtractedMetadata {
        // Open URL without calling prepareToPlay() so audio frames are not decoded into memory.
        let validator = try AVAudioPlayer(contentsOf: localURL)
        let fallbackDuration = validator.duration.isFinite && validator.duration > 0 ? validator.duration : 0.0

        let asset = AVURLAsset(url: localURL)
        let assetDuration: Double
        if let loadedDuration = try? await asset.load(.duration) {
            let seconds = CMTimeGetSeconds(loadedDuration)
            assetDuration = (seconds.isFinite && seconds > 0) ? seconds : fallbackDuration
        } else {
            assetDuration = fallbackDuration
        }

        var tagTitle: String?
        var tagArtist: String?
        var tagAlbum: String?
        var artwork: Data?

        if let commonItems = try? await asset.load(.commonMetadata) {
            for item in commonItems {
                guard let key = item.commonKey else { continue }
                if key == .commonKeyArtwork, artwork == nil,
                   let data = try? await item.load(.dataValue) {
                    artwork = thumbnail(from: data)
                    continue
                }
                guard let rawValue = try? await item.load(.stringValue),
                      let cleaned = cleanMetadataString(rawValue) else {
                    continue
                }
                switch key {
                case .commonKeyTitle:
                    if tagTitle == nil { tagTitle = cleaned }
                case .commonKeyArtist:
                    if tagArtist == nil { tagArtist = cleaned }
                case .commonKeyAlbumName:
                    if tagAlbum == nil { tagAlbum = cleaned }
                default:
                    break
                }
            }
        }

        let parsed = parseFilenameMetadata(from: originalURL)
        return ExtractedMetadata(
            title: tagTitle ?? parsed.title,
            artist: tagArtist ?? parsed.artist,
            album: tagAlbum ?? "Unknown Album",
            duration: assetDuration,
            artwork: artwork
        )
    }

    private nonisolated static func thumbnail(from data: Data) -> Data? {
        let options = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 420
        ] as CFDictionary
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options),
              let buffer = CFDataCreateMutable(nil, 0),
              let output = CGImageDestinationCreateWithData(buffer, UTType.jpeg.identifier as CFString, 1, nil)
        else { return nil }
        CGImageDestinationAddImage(output, image, [kCGImageDestinationLossyCompressionQuality: 0.82] as CFDictionary)
        return CGImageDestinationFinalize(output) ? buffer as Data : nil
    }

    private nonisolated static func parseFilenameMetadata(from url: URL) -> (title: String, artist: String) {
        let stem = url.deletingPathExtension().lastPathComponent
            .trimmingCharacters(in: .whitespacesAndNewlines)

        guard !stem.isEmpty else {
            return ("Untitled Track", "Unknown Artist")
        }

        let parts = stem
            .components(separatedBy: " - ")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }

        if parts.count >= 3, isTrackNumberPrefix(parts[0]) {
            return (parts[2...].joined(separator: " - "), parts[1])
        }

        if parts.count == 2 {
            if isTrackNumberPrefix(parts[0]) {
                return (parts[1], "Unknown Artist")
            }
            return (parts[1], parts[0])
        }

        if parts.count > 2 {
            return (parts[1...].joined(separator: " - "), parts[0])
        }

        return (stripLeadingDotTrackNumber(stem), "Unknown Artist")
    }

    private nonisolated static func isTrackNumberPrefix(_ value: String) -> Bool {
        guard !value.isEmpty, value.count <= 3 else { return false }
        return value.unicodeScalars.allSatisfy { CharacterSet.decimalDigits.contains($0) }
    }

    private nonisolated static func stripLeadingDotTrackNumber(_ value: String) -> String {
        guard let range = value.range(of: ". ") else { return value }
        let prefix = String(value[..<range.lowerBound])
        guard isTrackNumberPrefix(prefix) else { return value }
        let remainder = String(value[range.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
        return remainder.isEmpty ? value : remainder
    }

    private nonisolated static func cleanMetadataString(_ value: String) -> String? {
        let cleaned = value
            .replacingOccurrences(of: "\0", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return cleaned.isEmpty ? nil : cleaned
    }

    private nonisolated static func makeStoredFilename(for sourceURL: URL, id: String) -> String {
        let ext = sourceURL.pathExtension.trimmingCharacters(in: .whitespacesAndNewlines)
        let rawStem = sourceURL.deletingPathExtension().lastPathComponent
        let sanitizedStem = rawStem
            .components(separatedBy: CharacterSet(charactersIn: "/:\\?%*|\"<>"))
            .joined(separator: "_")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let prefix = sanitizedStem.isEmpty ? "track" : String(sanitizedStem.prefix(48))
        let shortID = String(id.prefix(8))
        if ext.isEmpty {
            return "\(prefix)-\(shortID)"
        }
        return "\(prefix)-\(shortID).\(ext)"
    }

    // MARK: - Persistence

    private func ensureStorageDirectories() throws {
        try fileManager.createDirectory(at: libraryDirectory, withIntermediateDirectories: true)
        try fileManager.createDirectory(at: tracksDirectory, withIntermediateDirectories: true)
        try fileManager.createDirectory(at: coversDirectory, withIntermediateDirectories: true)
    }

    /// Writes a cover under a name made from its contents, so the same picture is stored once.
    private nonisolated static func storeCover(_ data: Data, in directory: URL) -> String? {
        let name = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        let url = directory.appendingPathComponent(name, isDirectory: false)
        if FileManager.default.fileExists(atPath: url.path) { return name }
        return (try? data.write(to: url, options: .atomic)) == nil ? nil : name
    }

    func cover(_ name: String) -> Data? {
        guard name.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil else { return nil }
        return try? Data(contentsOf: coversDirectory.appendingPathComponent(name, isDirectory: false))
    }

    /// With thousands of songs, covers inside library.json made every change of volume write hundreds of megabytes.
    private func moveCoversOut() {
        guard tracks.contains(where: { $0.artwork != nil }) else { return }
        for index in tracks.indices {
            guard let data = tracks[index].artwork, let name = Self.storeCover(data, in: coversDirectory) else { continue }
            tracks[index].cover = name
            tracks[index].artwork = nil
        }
        persistLibraryNow()
    }

    private func loadPersistedLibrary() {
        do {
            try ensureStorageDirectories()
        } catch {
            self.error = "Unable to access library storage: \(error.localizedDescription)"
            return
        }

        guard fileManager.fileExists(atPath: manifestURL.path) else {
            return
        }

        do {
            let data = try Data(contentsOf: manifestURL)
            let state = try JSONDecoder().decode(LibraryState.self, from: data)
            let validTracks = state.tracks.filter { record in
                let fileURL = tracksDirectory.appendingPathComponent(record.storedFilename, isDirectory: false)
                return fileManager.fileExists(atPath: fileURL.path)
            }
            let validIDs = Set(validTracks.map(\.id))

            self.tracks = validTracks
            self.queue = state.queue.filter { validIDs.contains($0) }
            if let savedCurrent = state.currentID, validIDs.contains(savedCurrent) {
                self.currentID = savedCurrent
            } else {
                self.currentID = nil
            }
            self.volume = state.volume.isFinite ? Self.clampVolume(state.volume) : Self.defaultVolume
            self.surroundMode = state.surroundMode ?? .downmix
            self.isPlaying = false
            moveCoversOut()
        } catch {
            manifestUnreadable = true
            self.error = "Failed to load saved library: \(error.localizedDescription)"
        }
    }

    private func scheduleSave() {
        saveTask?.cancel()
        saveTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: Self.saveDebounceNanoseconds)
            guard !Task.isCancelled else { return }
            self?.flushPendingChanges()
        }
    }

    func flushPendingChanges() {
        guard let saveTask else { return }
        saveTask.cancel()
        self.saveTask = nil
        persistLibraryNow()
    }

    private func persistLibraryNow() {
        let state = LibraryState(
            tracks: tracks,
            currentID: currentID,
            queue: queue,
            volume: Self.clampVolume(volume),
            surroundMode: surroundMode
        )
        let destinationURL = manifestURL
        do {
            try ensureStorageDirectories()
            if manifestUnreadable {
                // Keep the unreadable library so its songs can still be recovered. If it can't be moved, don't save over it.
                let backup = libraryDirectory.appendingPathComponent("library-unreadable-\(Int(Date().timeIntervalSince1970)).json")
                if fileManager.fileExists(atPath: destinationURL.path) { try fileManager.moveItem(at: destinationURL, to: backup) }
                manifestUnreadable = false
            }
            let data = try JSONEncoder().encode(state)
            try data.write(to: destinationURL, options: .atomic)
        } catch {
            self.error = "Failed to save library state: \(error.localizedDescription)"
            didChange?()
        }
    }

    private nonisolated static func clampVolume(_ value: Double) -> Double {
        guard value.isFinite else { return defaultVolume }
        return min(1.0, max(0.0, value))
    }
}
