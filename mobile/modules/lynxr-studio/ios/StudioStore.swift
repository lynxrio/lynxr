import Foundation

struct StudioError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}
typealias StudioJSON = [String: Any]

/// Private app-container storage. All paths are derived from validated native IDs.
final class StudioStore {
  static let shared = StudioStore()
  let root: URL
  private let lock = NSRecursiveLock()
  private var owner: String?
  private var liveCaptures = Set<String>()
  private var liveExports = Set<String>()
  func captureLive(_ id: String) -> Bool { lock.withLock { liveCaptures.contains(id) } }
  func exportLive(_ id: String) -> Bool { lock.withLock { liveExports.contains(id) } }
  func setCaptureLive(_ id: String, _ active: Bool) { lock.withLock { if active { liveCaptures.insert(id) } else { liveCaptures.remove(id) } } }
  func setExportLive(_ id: String, _ active: Bool) { lock.withLock { if active { liveExports.insert(id) } else { liveExports.remove(id) } } }
  init(root: URL? = nil) {
    self.root = (root ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("LynxrStudio", isDirectory: true)).resolvingSymlinksInPath()
  }
  func setOwner(_ id: String?) throws {
    lock.lock(); defer { lock.unlock() }
    if let id = id { try validID(id) }
    owner = id
  }
  func check(_ id: String) throws {
    lock.lock(); defer { lock.unlock() }
    guard owner == id else { throw StudioError("Your account changed. Reopen this project after signing in.") }
  }
  func validID(_ id: String) throws { guard UUID(uuidString: id) != nil else { throw StudioError("Invalid local identity.") } }
  func folder(_ owner: String, _ project: String) throws -> URL {
    try check(owner); try validID(owner); try validID(project)
    return root.appendingPathComponent(owner, isDirectory: true).appendingPathComponent(project, isDirectory: true)
  }
  func prepare(_ dir: URL) throws {
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
    var url = root; var values = URLResourceValues(); values.isExcludedFromBackup = true; try url.setResourceValues(values)
  }
  func mediaURL(_ owner: String, _ project: String, _ relative: String) throws -> URL {
    let parts = relative.split(separator: "/").map(String.init)
    guard parts.count == 2, ["media", "exports"].contains(parts[0]),
          ["mov", "mp4", "json"].contains((parts[1] as NSString).pathExtension),
          UUID(uuidString: (parts[1] as NSString).deletingPathExtension) != nil else { throw StudioError("Media path is outside this project.") }
    let url = try folder(owner, project).appendingPathComponent(relative)
    // No symlink traversal, including the final file.
    guard url.standardizedFileURL.path == url.resolvingSymlinksInPath().path else { throw StudioError("Linked media paths are not supported.") }
    return url
  }
  func load(_ owner: String, _ id: String) throws -> StudioJSON {
    lock.lock(); defer { lock.unlock() }
    let dir = try folder(owner, id)
    for name in ["manifest.json", "manifest.previous.json"] {
      if let data = try? Data(contentsOf: dir.appendingPathComponent(name)),
         let value = try? JSONSerialization.jsonObject(with: data) as? StudioJSON,
         value["ownerId"] as? String == owner, value["id"] as? String == id, value["version"] as? Int == 1 { return value }
    }
    throw StudioError("Project manifest is missing or damaged. Media has been retained; do not uninstall the app.")
  }
  func list(_ owner: String) throws -> [StudioJSON] {
    lock.lock(); defer { lock.unlock() }; try check(owner)
    let dir = root.appendingPathComponent(owner)
    guard FileManager.default.fileExists(atPath: dir.path) else { return [] }
    return try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil).filter { UUID(uuidString: $0.lastPathComponent) != nil }.map { url in
      do { return try load(owner, url.lastPathComponent) }
      catch { return ["id": url.lastPathComponent, "damaged": true] }
    }
  }
  @discardableResult func save(_ owner: String, _ raw: StudioJSON, expected: Int) throws -> StudioJSON {
    lock.lock(); defer { lock.unlock() }
    guard let id = raw["id"] as? String, raw["ownerId"] as? String == owner, raw["version"] as? Int == 1 else { throw StudioError("Project identity mismatch.") }
    let dir = try folder(owner, id)
    let current = try? load(owner, id)
    let exists = FileManager.default.fileExists(atPath: dir.appendingPathComponent("manifest.json").path)
    guard !(exists && current == nil) else { throw StudioError("Damaged manifest cannot be overwritten. Existing media is retained.") }
    if let current = current {
      let original = try JSONSerialization.data(withJSONObject: current["script"] ?? [:], options: [.sortedKeys])
      let supplied = try JSONSerialization.data(withJSONObject: raw["script"] ?? [:], options: [.sortedKeys])
      guard original == supplied else { throw StudioError("The source script snapshot is immutable. Start a new project for a different script.") }
    }
    guard (current?["revision"] as? Int ?? -1) == expected else { throw StudioError("Project changed. Reload before editing; no changes were overwritten.") }
    guard let shots = raw["shots"] as? [StudioJSON], !shots.isEmpty, let takes = raw["takes"] as? [StudioJSON] else { throw StudioError("Project needs a shot list and takes.") }
    let ids = try shots.map { s -> String in guard let id = s["id"] as? String else { throw StudioError("Shot identity missing.") }; try validID(id); return id }
    guard Set(ids).count == ids.count else { throw StudioError("Duplicate shot identity.") }
    var takeIDs = Set<String>()
    for take in takes {
      guard let takeID = take["id"] as? String, let shotID = take["shotId"] as? String, ids.contains(shotID), let file = take["file"] as? String, takeIDs.insert(takeID).inserted else { throw StudioError("Take identity conflict.") }
      try validID(takeID); _ = try mediaURL(owner, id, file)
    }
    try prepare(dir)
    var value = raw; value["revision"] = expected + 1; value["updatedAt"] = ISO8601DateFormatter().string(from: Date())
    let data = try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
    // Never replace a valid backup with a damaged current file.
    if let current = current { try JSONSerialization.data(withJSONObject: current).write(to: dir.appendingPathComponent("manifest.previous.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
    try data.write(to: dir.appendingPathComponent("manifest.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    return value
  }
  // Copies a verified previous development workspace; never modifies its files.
  func recoverLocalOwner(_ current: String, _ previous: String) throws -> Int {
    lock.lock(); defer { lock.unlock() }
    try check(current); try validID(previous)
    guard current != previous, liveCaptures.isEmpty, liveExports.isEmpty else { throw StudioError("Finish recording or export before recovering local projects.") }
    let fm = FileManager.default
    let source = root.appendingPathComponent(previous, isDirectory: true)
    let target = root.appendingPathComponent(current, isDirectory: true)
    let receiptName = ".lynxr-recovery.json"
    if fm.fileExists(atPath: target.path) {
      if let bytes = try? Data(contentsOf: target.appendingPathComponent(receiptName)),
         let receipt = try? JSONSerialization.jsonObject(with: bytes) as? StudioJSON,
         receipt["sourceOwner"] as? String == previous, receipt["targetOwner"] as? String == current,
         let count = receipt["projects"] as? Int { return count }
      throw StudioError("This account already has local Studio data. Recovery stopped without overwriting either workspace.")
    }
    guard fm.fileExists(atPath: source.path), source.path == source.resolvingSymlinksInPath().path else { throw StudioError("Previous local workspace is missing or linked. No existing data was changed.") }
    guard let enumerator = fm.enumerator(at: source, includingPropertiesForKeys: [.isSymbolicLinkKey, .isRegularFileKey, .fileSizeKey]) else { throw StudioError("Couldn’t inspect the previous workspace.") }
    var files: [String] = [], bytes: Int64 = 0
    for case let file as URL in enumerator {
      let attrs = try file.resourceValues(forKeys: [.isSymbolicLinkKey, .isRegularFileKey, .fileSizeKey])
      guard attrs.isSymbolicLink != true, file.path == file.resolvingSymlinksInPath().path else { throw StudioError("Linked files cannot be recovered. Originals retained.") }
      if attrs.isRegularFile == true {
        files.append(String(file.path.dropFirst(source.path.count + 1)))
        bytes += Int64(attrs.fileSize ?? 0)
      }
    }
    let projects = try fm.contentsOfDirectory(at: source, includingPropertiesForKeys: nil)
    guard !projects.isEmpty else { throw StudioError("No previous projects were found. Originals retained.") }
    for project in projects {
      try validID(project.lastPathComponent)
      let data = try Data(contentsOf: project.appendingPathComponent("manifest.json"))
      guard let value = try JSONSerialization.jsonObject(with: data) as? StudioJSON,
            value["ownerId"] as? String == previous, value["id"] as? String == project.lastPathComponent,
            value["version"] as? Int == 1, value["recording"] == nil || value["recording"] is NSNull else {
        throw StudioError("Previous project needs recovery before account transfer. Originals retained.")
      }
    }
    try space(bytes + 128 * 1024 * 1024)
    let staging = root.appendingPathComponent(".recovery-" + UUID().uuidString, isDirectory: true)
    defer { if fm.fileExists(atPath: staging.path) { try? fm.removeItem(at: staging) } }
    try fm.copyItem(at: source, to: staging)
    // Verify every byte before changing only owner metadata in the new copy.
    for relative in files {
      guard try Data(contentsOf: source.appendingPathComponent(relative)) == Data(contentsOf: staging.appendingPathComponent(relative)) else { throw StudioError("Copy verification failed. Originals retained.") }
      if relative.hasSuffix(".json") {
        let file = staging.appendingPathComponent(relative)
        if var json = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? StudioJSON,
           json["ownerId"] as? String == previous {
          json["ownerId"] = current
          try JSONSerialization.data(withJSONObject: json, options: [.sortedKeys]).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }
      }
    }
    let receipt: StudioJSON = ["version": 1, "sourceOwner": previous, "targetOwner": current, "projects": projects.count]
    try JSONSerialization.data(withJSONObject: receipt).write(to: staging.appendingPathComponent(receiptName), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    try check(current)
    // Atomic rename into an absent owner folder: all projects appear together.
    try fm.moveItem(at: staging, to: target)
    return projects.count
  }
  func availableBytes() -> Int64 {
    let attrs = try? FileManager.default.attributesOfFileSystem(forPath: NSHomeDirectory())
    return (attrs?[.systemFreeSize] as? NSNumber)?.int64Value ?? 0
  }
  func space(_ required: Int64) throws { guard availableBytes() > required else { throw StudioError("Storage is low. Free space outside Lynxr, then retry. Existing clips have been retained.") } }
  func beginCapture(_ owner: String, _ id: String, _ shot: String, kind: String = "camera") throws -> StudioJSON {
    lock.lock(); defer { lock.unlock() }; try space(128 * 1024 * 1024)
    var p = try load(owner, id)
    guard (p["shots"] as? [StudioJSON])?.contains(where: { $0["id"] as? String == shot }) == true,
          p["recording"] == nil || p["recording"] is NSNull else { throw StudioError("Resolve the interrupted recording before starting another take.") }
    let takeID = UUID().uuidString
    let record: StudioJSON = ["takeId": takeID, "shotId": shot, "kind": kind, "file": "media/\(takeID).mov", "startedAt": ISO8601DateFormatter().string(from: Date())]
    let url = try mediaURL(owner, id, record["file"] as! String); try prepare(url.deletingLastPathComponent())
    p["recording"] = record; _ = try save(owner, p, expected: p["revision"] as! Int); liveCaptures.insert(takeID)
    return record
  }
  func finishCapture(_ owner: String, _ id: String, _ record: StudioJSON, kind: String, interrupted: Bool) async throws -> StudioJSON {
    let info = try? await StudioMedia.inspect(try mediaURL(owner, id, record["file"] as! String))
    return try lock.withLock {
    let takeID = record["takeId"] as! String
    defer { liveCaptures.remove(takeID) }
    var p = try load(owner, id)
    guard (p["recording"] as? StudioJSON)?["takeId"] as? String == takeID else { return p }
    let exists = FileManager.default.fileExists(atPath: try mediaURL(owner, id, record["file"] as! String).path)
    let good = info != nil
    var takes = p["takes"] as? [StudioJSON] ?? []
    takes.append(["id": takeID, "shotId": record["shotId"]!, "file": record["file"]!, "duration": info?["duration"] ?? NSNull(), "width": info?["width"] ?? 0, "height": info?["height"] ?? 0,
                  "hasAudio": info?["hasAudio"] ?? false, "state": good ? "ready" : exists ? "damaged" : "missing", "kind": kind,
                  "createdAt": record["startedAt"]!, "interrupted": interrupted])
    p["takes"] = takes; p["recording"] = NSNull()
    if good && !interrupted, var shots = p["shots"] as? [StudioJSON], let index = shots.firstIndex(where: { $0["id"] as? String == record["shotId"] as? String }) {
      shots[index]["selectedTakeId"] = takeID; shots[index]["trimStart"] = 0; shots[index]["trimEnd"] = info!["duration"]; p["shots"] = shots
    }
    return try save(owner, p, expected: p["revision"] as! Int)
    }
  }
  func recover(_ owner: String, _ id: String) async throws -> StudioJSON {
    var p = try load(owner, id)
    if let r = p["recording"] as? StudioJSON, let take = r["takeId"] as? String, !captureLive(take) {
      p = try await finishCapture(owner, id, r, kind: r["kind"] as? String ?? "camera", interrupted: true)
    }
    var changed = false
    var takes = p["takes"] as? [StudioJSON] ?? []
    for i in takes.indices where takes[i]["state"] as? String == "ready" {
      let url = try mediaURL(owner, id, takes[i]["file"] as! String)
      if !FileManager.default.fileExists(atPath: url.path) { takes[i]["state"] = "missing"; changed = true }
      else if (try? await StudioMedia.inspect(url)) == nil { takes[i]["state"] = "damaged"; changed = true }
    }
    p["takes"] = takes
    var exports = p["exports"] as? [StudioJSON] ?? []
    for i in exports.indices where exports[i]["status"] as? String == "running" && !exportLive(exports[i]["id"] as! String) {
      exports[i]["status"] = "interrupted"; exports[i]["reason"] = "Export interrupted before verification completed. Source clips, partial files and prior exports are retained."
      changed = true
    }
    p["exports"] = exports
    if changed { p = try save(owner, p, expected: p["revision"] as! Int) }
    return p
  }
}
