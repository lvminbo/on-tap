import AppKit
import Darwin
import ImageIO
import UniformTypeIdentifiers

enum EntryKind: String, Codable { case text, link, image, table, markdown }

struct TableData: Codable {
    var headers: [String]
    var rows: [[String]]
    var copyColumn: Int
}

struct LibraryEntry: Codable {
    var id: UUID
    var type: EntryKind
    var title: String
    var body: String
    var tags: String
    var pinned: Bool
    var updatedAt: Double
    var image: UUID?
    var table: TableData?
}

struct LibrarySnapshot: Codable {
    var version = 1
    var entries = [LibraryEntry]()
}

struct LaunchRequest: Codable {
    var version = 1
    var mode: String
    var appearance: String?
    var origin: String?
    var path: String?
    var text: String?
    var captureIssue: String?
}

struct PendingImage {
    let id: UUID
    let name: String
    let data: Data

    var payload: [String: String] {
        ["id": id.uuidString, "name": name]
    }
}

enum LibraryError: String, Error {
    case invalidRequest, cannotRead, cannotSave, imageUnreadable, imageMissing, invalidLink, invalidTable, invalidEntry, clipboardFailed
    case clipboardChanged
}

struct DuplicateLibraryEntry: Error {
    let entry: LibraryEntry
}

final class LibraryStore {
    let folder: URL
    private var catalog: URL { folder.appendingPathComponent("library.json") }
    private var images: URL { folder.appendingPathComponent("Images", isDirectory: true) }

    init(folder: URL) { self.folder = folder }

    func prepare() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        try FileManager.default.createDirectory(at: images, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    }

    func load() throws -> LibrarySnapshot {
        guard FileManager.default.fileExists(atPath: catalog.path) else { return LibrarySnapshot() }
        let snapshot = try JSONDecoder().decode(LibrarySnapshot.self, from: Data(contentsOf: catalog))
        guard snapshot.version == 1 else { throw LibraryError.cannotRead }
        return snapshot
    }

    func imageData(_ id: UUID) throws -> Data {
        try Data(contentsOf: imageURL(id))
    }

    func save(_ candidate: LibraryEntry, attachment: PendingImage?, checkDuplicate: Bool = false) throws -> LibrarySnapshot {
        var entry = candidate
        try Self.validate(&entry)
        return try locked {
            var snapshot = try load()
            let previous = snapshot.entries.first { $0.id == entry.id }
            if checkDuplicate, previous == nil, entry.type == .text || entry.type == .link,
               let duplicate = snapshot.entries.last(where: { $0.type == entry.type && $0.body == entry.body }) {
                throw DuplicateLibraryEntry(entry: duplicate)
            }
            if let image = entry.image {
                if let attachment, attachment.id == image {
                    try attachment.data.write(to: imageURL(image), options: [.atomic])
                } else {
                    guard previous?.image == image, FileManager.default.fileExists(atPath: imageURL(image).path) else {
                        throw LibraryError.imageMissing
                    }
                }
            }

            entry.updatedAt = Date().timeIntervalSince1970
            snapshot.entries.removeAll { $0.id == entry.id }
            snapshot.entries.append(entry)
            do {
                try write(snapshot)
            } catch {
                if let attachment, attachment.id != previous?.image {
                    try? FileManager.default.removeItem(at: imageURL(attachment.id))
                }
                throw error
            }
            removeUnused(previous?.image, in: snapshot)
            return snapshot
        }
    }

    func remove(_ id: UUID) throws -> LibrarySnapshot {
        try locked {
            var snapshot = try load()
            let former = snapshot.entries.first { $0.id == id }
            snapshot.entries.removeAll { $0.id == id }
            try write(snapshot)
            removeUnused(former?.image, in: snapshot)
            return snapshot
        }
    }

    func setPinned(_ pinned: Bool, for id: UUID) throws -> LibrarySnapshot {
        try locked {
            var snapshot = try load()
            guard let index = snapshot.entries.firstIndex(where: { $0.id == id }) else { throw LibraryError.invalidEntry }
            snapshot.entries[index].pinned = pinned
            try write(snapshot)
            return snapshot
        }
    }

    private func locked<T>(_ operation: () throws -> T) throws -> T {
        try prepare()
        let fd = Darwin.open(folder.appendingPathComponent(".lock").path, O_CREAT | O_RDWR, 0o600)
        guard fd >= 0 else { throw LibraryError.cannotSave }
        defer { Darwin.close(fd) }
        guard flock(fd, LOCK_EX) == 0 else { throw LibraryError.cannotSave }
        defer { flock(fd, LOCK_UN) }
        return try operation()
    }

    private func imageURL(_ id: UUID) -> URL {
        images.appendingPathComponent(id.uuidString).appendingPathExtension("png")
    }

    private func write(_ snapshot: LibrarySnapshot) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        try encoder.encode(snapshot).write(to: catalog, options: [.atomic])
    }

    private func removeUnused(_ image: UUID?, in snapshot: LibrarySnapshot) {
        guard let image, !snapshot.entries.contains(where: { $0.image == image }) else { return }
        try? FileManager.default.removeItem(at: imageURL(image))
    }

    static func validate(_ entry: inout LibraryEntry) throws {
        entry.title = entry.title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !entry.title.isEmpty else { throw LibraryError.invalidEntry }
        if entry.type != .image { entry.image = nil }
        if entry.type != .table { entry.table = nil }

        switch entry.type {
        case .image:
            guard entry.image != nil else { throw LibraryError.imageMissing }
        case .table:
            guard let table = entry.table, !table.headers.isEmpty, !table.rows.isEmpty,
                  table.headers.indices.contains(table.copyColumn),
                  table.rows.allSatisfy({ $0.count == table.headers.count }) else { throw LibraryError.invalidTable }
        case .link:
            guard webURL(entry.body) != nil else { throw LibraryError.invalidLink }
        case .text, .markdown:
            guard !entry.body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw LibraryError.invalidEntry }
        }
    }

    static func webURL(_ string: String) -> URL? {
        guard !string.contains(where: \.isWhitespace),
              let parts = URLComponents(string: string),
              let scheme = parts.scheme?.lowercased(), ["https", "http"].contains(scheme),
              let host = parts.host, !host.isEmpty else { return nil }
        return parts.url
    }

    static func makeImage(_ data: Data, name: String) throws -> PendingImage {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int,
              width > 0, height > 0, width <= 16384, height <= 16384, Double(width) * Double(height) <= 64_000_000,
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: max(width, height)
              ] as CFDictionary),
              let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else {
            throw LibraryError.imageUnreadable
        }
        return PendingImage(id: UUID(), name: name, data: png)
    }
}
