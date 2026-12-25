import Foundation
import Darwin

struct SharedLink: Codable {
  let id: String
  let url: String
  let owner: String?
  let createdAt: String
}
struct InboxOwnerState: Codable, Equatable {
  let owner: String?
  let epoch: UUID
}
enum SharedInbox {
  static func failure(_ domain: String, _ code: Int) -> NSError { NSError(domain: domain, code: code) }
  static func shouldInsert(url: String, owner: String?, existingLinks: [SharedLink], fileCount: Int) throws -> Bool {
    if existingLinks.contains(where: { $0.url == url && $0.owner == owner }) { return false }
    if fileCount >= 30 { throw failure("LynxrInboxFull", 4) }
    return true
  }
  static var group: String { Bundle.main.object(forInfoDictionaryKey: "LynxrAppGroup") as? String ?? "" }
  // All processes, including concurrent extension instances, use the same lock.
  static func withDirectory<T>(_ dir: URL, _ action: (URL) throws -> T) throws -> T {
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
    let fd = open(dir.appendingPathComponent(".lock").path, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR)
    guard fd >= 0 else { throw failure("LynxrInbox", 2) }
    defer { flock(fd, LOCK_UN); close(fd) }
    guard flock(fd, LOCK_EX) == 0 else { throw failure("LynxrInbox", 3) }
    return try action(dir)
  }
  static func locked<T>(_ action: (URL) throws -> T) throws -> T {
    guard !group.isEmpty, let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { throw failure("LynxrInbox", 1) }
    return try withDirectory(root.appendingPathComponent("Inbox", isDirectory: true), action)
  }
  static func files(_ dir: URL) throws -> [URL] {
    try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil).filter { $0.pathExtension == "json" }
  }
  static func links(_ dir: URL) throws -> [SharedLink] {
    try files(dir).compactMap { file in
      guard let data = try? Data(contentsOf: file) else { return nil }
      return try? JSONDecoder().decode(SharedLink.self, from: data)
    }
  }
  static func state(_ dir: URL) throws -> InboxOwnerState {
    let path = dir.appendingPathComponent("owner-state")
    if FileManager.default.fileExists(atPath: path.path) {
      // Corrupt identity state must fail closed, never adopt another account.
      return try JSONDecoder().decode(InboxOwnerState.self, from: Data(contentsOf: path))
    }
    let legacy = try? String(contentsOf: dir.appendingPathComponent("owner"), encoding: .utf8)
    let initial = InboxOwnerState(owner: legacy?.isEmpty == false ? legacy : nil, epoch: UUID())
    try writeState(initial, dir)
    return initial
  }
  static func writeState(_ state: InboxOwnerState, _ dir: URL) throws {
    try JSONEncoder().encode(state).write(to: dir.appendingPathComponent("owner-state"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
  static func setOwner(_ next: String?, in dir: URL) throws {
    if let next, next.isEmpty || next.count > 128 { throw failure("LynxrAccountChanged", 5) }
    let old = try state(dir)
    if old.owner != next { try writeState(InboxOwnerState(owner: next, epoch: UUID()), dir) }
    // Keep legacy readers signed out; current code uses the epoch-bearing state.
    try Data().write(to: dir.appendingPathComponent("owner"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
  static func setOwner(_ next: String?) throws { try locked { try setOwner(next, in: $0) } }
  static func capture(in dir: URL) throws -> InboxOwnerState {
    let snapshot = try state(dir)
    guard snapshot.owner != nil else { throw failure("LynxrSignInRequired", 6) }
    return snapshot
  }
  static func capture() throws -> InboxOwnerState { try locked { try capture(in: $0) } }
  static func save(_ urls: [String], expected: InboxOwnerState, in dir: URL) throws -> Int {
    guard expected.owner != nil, try state(dir) == expected else { throw failure("LynxrAccountChanged", 5) }
    let existing = try links(dir)
    let owned = existing.filter { $0.owner == expected.owner }
    let unique = Set(urls).sorted().filter { url in !owned.contains(where: { $0.url == url }) }
    guard owned.count + unique.count <= 30, try files(dir).count + unique.count <= 300 else { throw failure("LynxrInboxFull", 4) }
    let items = unique.map { SharedLink(id: UUID().uuidString, url: $0, owner: expected.owner, createdAt: ISO8601DateFormatter().string(from: Date())) }
    // Individual atomic files survive interruption. Retrying deduplicates the batch.
    for item in items {
      try JSONEncoder().encode(item).write(to: dir.appendingPathComponent(item.id + ".json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    return items.count
  }
  static func save(_ urls: [String], expected: InboxOwnerState) throws -> Int { try locked { try save(urls, expected: expected, in: $0) } }
  static func save(_ url: String) throws { let expected = try capture(); _ = try save([url], expected: expected) }
  static func list(_ expected: String, in dir: URL) throws -> [SharedLink] {
    guard try state(dir).owner == expected else { throw failure("LynxrAccountChanged", 5) }
    // Anonymous legacy captures are quarantined; never silently adopt them.
    return try links(dir).filter { $0.owner == expected }.sorted { $0.createdAt < $1.createdAt }
  }
  static func list(_ expected: String) throws -> String {
    try locked { String(data: try JSONEncoder().encode(list(expected, in: $0)), encoding: .utf8)! }
  }
  static func acknowledge(_ id: String, expected: String, in dir: URL) throws {
    guard UUID(uuidString: id) != nil else { throw failure("LynxrInbox", 7) }
    guard try state(dir).owner == expected else { throw failure("LynxrAccountChanged", 5) }
    let path = dir.appendingPathComponent(id + ".json")
    guard FileManager.default.fileExists(atPath: path.path) else { return }
    let item = try JSONDecoder().decode(SharedLink.self, from: Data(contentsOf: path))
    guard item.owner == expected else { throw failure("LynxrAccountChanged", 5) }
    try FileManager.default.removeItem(at: path)
  }
  static func acknowledge(_ id: String, expected: String) throws { try locked { try acknowledge(id, expected: expected, in: $0) } }
  static func deleteOwnerData(_ expected: String) throws {
    try locked { dir in
      guard try state(dir).owner == expected else { throw failure("LynxrAccountChanged", 5) }
      for item in try links(dir) where item.owner == expected {
        try acknowledge(item.id, expected: expected, in: dir)
      }
    }
  }
}
