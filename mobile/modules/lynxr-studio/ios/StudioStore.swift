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
  func mediaBusy() -> Bool { lock.withLock { !liveCaptures.isEmpty || !liveExports.isEmpty } }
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
  /// Explicit account deletion only. No capture/export lifecycle path calls this.
  func deleteOwnerData(_ id: String) throws {
    lock.lock(); defer { lock.unlock() }
    try validID(id)
    let dir = root.appendingPathComponent(id, isDirectory: true)
    if owner == nil && !FileManager.default.fileExists(atPath: dir.path) { return }
    try check(id)
    guard liveCaptures.isEmpty && liveExports.isEmpty else { throw StudioError("Wait for recording or export to finish, then retry local cleanup.") }
    guard dir.standardizedFileURL.path == dir.resolvingSymlinksInPath().path else { throw StudioError("Linked account folders cannot be deleted.") }
    if FileManager.default.fileExists(atPath: dir.path) { try FileManager.default.removeItem(at: dir) }
    owner = nil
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
          (["mov", "mp4", "json", "wav"].contains((parts[1] as NSString).pathExtension) || parts[0] == "media" && ["mp3", "m4a", "wav", "aac", "aiff", "flac"].contains((parts[1] as NSString).pathExtension)),
          UUID(uuidString: (parts[1] as NSString).deletingPathExtension) != nil else { throw StudioError("Media path is outside this project.") }
    let url = try folder(owner, project).appendingPathComponent(relative)
    // No symlink traversal, including the final file.
    guard url.standardizedFileURL.path == url.resolvingSymlinksInPath().path else { throw StudioError("Linked media paths are not supported.") }
    return url
  }
  private func usableManifest(_ value: StudioJSON, owner: String, id: String) -> Bool {
    guard value["ownerId"] as? String == owner, value["id"] as? String == id,
          value["version"] as? Int == 1, (value["revision"] as? Int) ?? -1 >= 0,
          value["script"] is StudioJSON,
          let shots = value["shots"] as? [StudioJSON], !shots.isEmpty,
          value["takes"] is [StudioJSON],
          value["exports"] is [StudioJSON] else { return false }
    guard (try? StudioAudio.validate(value["audioMix"], store: self, owner: owner, project: id)) != nil else { return false }
    return shots.allSatisfy { ($0["id"] as? String).flatMap(UUID.init(uuidString:)) != nil }
  }
  func load(_ owner: String, _ id: String) throws -> StudioJSON {
    lock.lock(); defer { lock.unlock() }
    let dir = try folder(owner, id)
    for name in ["manifest.json", "manifest.previous.json"] {
      if let data = try? Data(contentsOf: dir.appendingPathComponent(name)),
         let value = try? JSONSerialization.jsonObject(with: data) as? StudioJSON,
         usableManifest(value, owner: owner, id: id) { return value }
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
    guard (current?["revision"] as? Int ?? -1) == expected else { throw StudioError("This changed somewhere else. Open it again before editing. Nothing was lost.") }
    guard let shots = raw["shots"] as? [StudioJSON], !shots.isEmpty, let takes = raw["takes"] as? [StudioJSON] else { throw StudioError("Project needs a shot list and takes.") }
    let ids = try shots.map { s -> String in guard let id = s["id"] as? String else { throw StudioError("Shot identity missing.") }; try validID(id); return id }
    guard Set(ids).count == ids.count else { throw StudioError("Duplicate shot identity.") }
    var takeIDs = Set<String>()
    for take in takes {
      guard let takeID = take["id"] as? String, let shotID = take["shotId"] as? String, ids.contains(shotID), let file = take["file"] as? String, takeIDs.insert(takeID).inserted else { throw StudioError("Take identity conflict.") }
      try validID(takeID); _ = try mediaURL(owner, id, file)
    }
    _ = try StudioAudio.validate(raw["audioMix"], store: self, owner: owner, project: id)
    try prepare(dir)
    var value = raw; value["revision"] = expected + 1; value["updatedAt"] = ISO8601DateFormatter().string(from: Date())
    let data = try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
    // Never replace a valid backup with a damaged current file.
    if let current = current { try JSONSerialization.data(withJSONObject: current).write(to: dir.appendingPathComponent("manifest.previous.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
    try data.write(to: dir.appendingPathComponent("manifest.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    return value
  }
  private func draftURL(_ owner: String, _ id: String) throws -> URL {
    let url = try folder(owner, id).appendingPathComponent("editor-draft.json")
    guard url.standardizedFileURL.path == url.resolvingSymlinksInPath().path else { throw StudioError("Linked editing drafts are not supported. Existing files retained.") }
    return url
  }
  private func validateDraft(_ owner: String, _ id: String, _ draft: StudioJSON) throws {
    guard draft["version"] as? Int == 1, draft["ownerId"] as? String == owner, draft["projectId"] as? String == id,
          let token = draft["id"] as? String, let shot = draft["shotId"] as? String,
          let revision = draft["baseRevision"] as? Int, revision >= 0,
          ["pending", "applied", "retained"].contains(draft["state"] as? String ?? ""), let fields = draft["fields"] as? StudioJSON,
          fields["captionEnabled"] is Bool else { throw StudioError("Saved editing draft is incompatible. Project and media retained.") }
    try validID(token); try validID(shot)
    if draft["state"] as? String == "applied" {
      guard let applied = draft["appliedRevision"] as? Int, applied >= revision else { throw StudioError("Saved editing acknowledgement is incompatible. Draft retained.") }
    }
    let limits = ["spoken": 20000, "visual": 20000, "onScreen": 20000, "target": 32, "start": 32, "end": 32, "caption": 280, "overlayText": 140]
    let required = Set(limits.keys).union(["captionEnabled"])
    let optional: Set<String> = ["speechCues", "speechTakeId", "speechEnabled", "removePauses", "captionStyle", "autoZoom", "voiceEnhance"]
    guard required.isSubset(of: Set(fields.keys)), Set(fields.keys).isSubset(of: required.union(optional)) else { throw StudioError("Saved editing draft fields are incompatible. Existing data retained.") }
    if let cues = fields["speechCues"] { guard let text = cues as? String, text.utf16.count <= 100000 else { throw StudioError("Speech draft is too large. Existing edits retained.") } }
    if let take = fields["speechTakeId"] { guard let id = take as? String else { throw StudioError("Speech take identity is invalid.") }; try validID(id) }
    for name in ["speechEnabled", "removePauses", "autoZoom", "voiceEnhance"] { if let value = fields[name], !(value is Bool) { throw StudioError("Editing preference is invalid.") } }
    if let style = fields["captionStyle"] { guard let s = style as? String, s.utf16.count <= 32 else { throw StudioError("Caption style preference is invalid.") } }
    for (name, limit) in limits {
      guard let value = fields[name] as? String, value.utf16.count <= limit else { throw StudioError("Shorten the editing field before saving this draft.") }
    }
  }
  func readEditorDraft(_ owner: String, _ id: String) throws -> StudioJSON? {
    lock.lock(); defer { lock.unlock() }
    _ = try load(owner, id)
    let file = try draftURL(owner, id)
    guard FileManager.default.fileExists(atPath: file.path) else { return nil }
    guard let bytes = try? Data(contentsOf: file), bytes.count <= 128000,
          let value = try? JSONSerialization.jsonObject(with: bytes) as? StudioJSON else { throw StudioError("Saved editing draft is damaged. Project and media retained; no files were replaced.") }
    try validateDraft(owner, id, value)
    return value
  }
  private func writeEditorDraft(_ owner: String, _ id: String, _ draft: StudioJSON) throws {
    let file = try draftURL(owner, id)
    let previous = try readEditorDraft(owner, id) // Refuse to replace a damaged journal.
    let bytes = try JSONSerialization.data(withJSONObject: draft, options: [.sortedKeys])
    guard bytes.count <= 128000 else { throw StudioError("Editing draft is too large. Existing files retained.") }
    try space(4 * 1024 * 1024)
    if let previous = previous {
      let backup = file.deletingLastPathComponent().appendingPathComponent("editor-draft.previous.json")
      guard backup.standardizedFileURL.path == backup.resolvingSymlinksInPath().path else { throw StudioError("Linked draft backup refused. Existing files retained.") }
      try JSONSerialization.data(withJSONObject: previous, options: [.sortedKeys]).write(to: backup, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    try bytes.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
  func saveEditorDraft(_ owner: String, _ id: String, _ draft: StudioJSON) throws {
    lock.lock(); defer { lock.unlock() }
    try validateDraft(owner, id, draft)
    guard draft["state"] as? String == "pending" else { throw StudioError("Only a pending edit can be journaled.") }
    try writeEditorDraft(owner, id, draft)
  }
  func acknowledgeEditorDraft(_ owner: String, _ id: String, _ token: String, _ revision: Int) throws -> Bool {
    lock.lock(); defer { lock.unlock() }
    guard var draft = try readEditorDraft(owner, id), draft["id"] as? String == token else { return false }
    guard ["pending", "applied"].contains(draft["state"] as? String ?? ""), try load(owner, id)["revision"] as? Int == revision, revision >= (draft["baseRevision"] as! Int) else { throw StudioError("Project changed before draft acknowledgement. The editing draft was retained.") }
    draft["state"] = "applied"; draft["appliedRevision"] = revision
    try writeEditorDraft(owner, id, draft)
    return true
  }
  private func retainedDraftFolder(_ owner: String, _ id: String) throws -> URL {
    let folder = try self.folder(owner, id).appendingPathComponent("retained-drafts", isDirectory: true)
    guard folder.standardizedFileURL.path == folder.resolvingSymlinksInPath().path else { throw StudioError("Linked retained drafts are not supported.") }
    return folder
  }
  func retainEditorDraft(_ owner: String, _ id: String, _ token: String) throws -> Bool {
    lock.lock(); defer { lock.unlock() }
    guard var draft = try readEditorDraft(owner, id), draft["id"] as? String == token else { return false }
    guard draft["state"] as? String == "pending" else { throw StudioError("Only an unapplied draft can be retained for review.") }
    let folder = try retainedDraftFolder(owner, id)
    try prepare(folder)
    let target = folder.appendingPathComponent(token + ".json")
    guard target.standardizedFileURL.path == target.resolvingSymlinksInPath().path else { throw StudioError("Linked retained draft refused.") }
    let original = try Data(contentsOf: draftURL(owner, id))
    if FileManager.default.fileExists(atPath: target.path) {
      guard try Data(contentsOf: target) == original else { throw StudioError("A different retained draft already uses this identity. No file was replaced.") }
    } else { try original.write(to: target, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
    guard try Data(contentsOf: target) == original else { throw StudioError("Draft retention verification failed. Current journal retained.") }
    draft["state"] = "retained"
    try writeEditorDraft(owner, id, draft)
    return true
  }
  func retainedEditorDrafts(_ owner: String, _ id: String) throws -> [StudioJSON] {
    lock.lock(); defer { lock.unlock() }
    _ = try load(owner, id)
    let folder = try retainedDraftFolder(owner, id)
    guard FileManager.default.fileExists(atPath: folder.path) else { return [] }
    let files = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey]).filter { $0.pathExtension == "json" }
    return try files.sorted { $0.lastPathComponent < $1.lastPathComponent }.map { file in
      try validID(file.deletingPathExtension().lastPathComponent)
      guard file.standardizedFileURL.path == file.resolvingSymlinksInPath().path,
            let bytes = try? Data(contentsOf: file), bytes.count <= 128000,
            let draft = try? JSONSerialization.jsonObject(with: bytes) as? StudioJSON,
            draft["id"] as? String == file.deletingPathExtension().lastPathComponent else { throw StudioError("A retained draft cannot be read safely. Existing files retained.") }
      try validateDraft(owner, id, draft)
      return draft
    }
  }
  // Copies a verified previous development workspace; never modifies its files.
  func recoverLocalOwner(_ current: String, _ previous: String) throws -> Int {
    lock.lock(); defer { lock.unlock() }
    try check(current); try validID(previous)
    guard current != previous, liveCaptures.isEmpty, liveExports.isEmpty else { throw StudioError("Finish recording or export before recovering local projects.") }
    let fm = FileManager.default
    let source = root.appendingPathComponent(previous, isDirectory: true).standardizedFileURL
    let target = root.appendingPathComponent(current, isDirectory: true).standardizedFileURL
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
      guard attrs.isSymbolicLink != true, file.standardizedFileURL.path == file.resolvingSymlinksInPath().path else { throw StudioError("Linked files cannot be recovered. Originals retained.") }
      if attrs.isRegularFile == true {
        files.append(String(file.standardizedFileURL.path.dropFirst(source.path.count + 1)))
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
  func space(_ required: Int64) throws { guard availableBytes() > required else { throw StudioError("Your iPhone is almost full. Free up some space, then try again. Your clips are safe.") } }
  func beginCapture(_ owner: String, _ id: String, _ shot: String, kind: String = "camera", fileExtension: String = "mov", retouch: Double = 0) throws -> StudioJSON {
    lock.lock(); defer { lock.unlock() }; try space(128 * 1024 * 1024)
    var p = try load(owner, id)
    guard (p["shots"] as? [StudioJSON])?.contains(where: { $0["id"] as? String == shot }) == true,
          p["recording"] == nil || p["recording"] is NSNull else { throw StudioError("Your last recording got cut off. Sort that one out before you film again.") }
    guard ["mov", "mp4"].contains(fileExtension) else { throw StudioError("Choose a MOV or MP4 video.") }
    let takeID = UUID().uuidString
    var record: StudioJSON = ["takeId": takeID, "shotId": shot, "kind": kind, "file": "media/\(takeID).\(fileExtension)", "startedAt": ISO8601DateFormatter().string(from: Date())]
    if retouch > 0 { record["retouch"] = retouch }
    let url = try mediaURL(owner, id, record["file"] as! String); try prepare(url.deletingLastPathComponent())
    p["recording"] = record; _ = try save(owner, p, expected: p["revision"] as! Int); liveCaptures.insert(takeID)
    return record
  }
  func importMedia(_ owner: String, _ id: String, _ shot: String, source: URL) async throws -> StudioJSON {
    try check(owner)
    let ext = source.pathExtension.lowercased()
    guard source.isFileURL, ["mov", "mp4"].contains(ext) else { throw StudioError("Choose a local MOV or MP4 video.") }
    let startedAccess = source.startAccessingSecurityScopedResource()
    defer { if startedAccess { source.stopAccessingSecurityScopedResource() } }
    let attributes = try FileManager.default.attributesOfItem(atPath: source.path)
    guard let size = attributes[.size] as? NSNumber, size.int64Value > 0, size.int64Value <= 512 * 1024 * 1024 else {
      throw StudioError("This video is empty or larger than the 512 MB import limit.")
    }
    try space(size.int64Value + 128 * 1024 * 1024)
    let sourceInfo = try await StudioMedia.inspect(source)
    guard sourceInfo["hasAudio"] as? Bool == true,
          let duration = sourceInfo["duration"] as? Double, duration <= 180 else {
      throw StudioError("Choose a playable video with audio no longer than 180 seconds.")
    }
    let record = try beginCapture(owner, id, shot, kind: "imported", fileExtension: ext)
    let destination = try mediaURL(owner, id, record["file"] as! String)
    do {
      try FileManager.default.copyItem(at: source, to: destination)
      let copiedInfo = try await StudioMedia.inspect(destination)
      guard copiedInfo["hasAudio"] as? Bool == true,
            let copiedDuration = copiedInfo["duration"] as? Double,
            abs(copiedDuration - duration) <= 0.05 else {
        throw StudioError("Imported video verification failed. The original file is unchanged.")
      }
      return try await finishCapture(owner, id, record, kind: "imported", interrupted: false)
    } catch {
      let importError = error
      setCaptureLive(record["takeId"] as! String, false)
      do {
        if FileManager.default.fileExists(atPath: destination.path) {
          try FileManager.default.removeItem(at: destination)
        }
        _ = try await recover(owner, id)
      } catch {
        throw StudioError("Import failed (\(importError.localizedDescription)); Studio recovery also failed (\(error.localizedDescription)). Reopen the project to recover it.")
      }
      throw importError
    }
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
    var take: StudioJSON = ["id": takeID, "shotId": record["shotId"]!, "file": record["file"]!, "duration": info?["duration"] ?? NSNull(), "width": info?["width"] ?? 0, "height": info?["height"] ?? 0,
                  "hasAudio": info?["hasAudio"] ?? false, "state": good ? "ready" : exists ? "damaged" : "missing", "kind": kind,
                  "createdAt": record["startedAt"]!, "interrupted": interrupted]
    // Filmed with the natural filter on: the file is as it was, so the edit puts it on.
    if let retouch = record["retouch"] { take["retouch"] = retouch }
    takes.append(take)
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
    // Attempts at different lines can share one recording: check each file once.
    var states: [String: String] = [:]
    for i in takes.indices where takes[i]["state"] as? String == "ready" {
      let file = takes[i]["file"] as! String
      if states[file] == nil {
        let url = try mediaURL(owner, id, file)
        if !FileManager.default.fileExists(atPath: url.path) { states[file] = "missing" }
        else { states[file] = (try? await StudioMedia.inspect(url)) == nil ? "damaged" : "ready" }
      }
      if states[file] != "ready" { takes[i]["state"] = states[file]; changed = true }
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
