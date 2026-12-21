import Foundation

let url = "https://www.instagram.com/reel/AtCapacity/"
let records = (0..<30).map { index in
  SharedLink(id: "fixture-\(index)", url: index == 29 ? url : "https://example.invalid/\(index)",
    owner: "owner-a", createdAt: "2026-01-01T00:00:00Z")
}
precondition(try! SharedInbox.shouldInsert(url: url, owner: "owner-a", existingLinks: records, fileCount: 30) == false)

do {
  _ = try SharedInbox.shouldInsert(url: "https://www.instagram.com/reel/New/", owner: "owner-a",
    existingLinks: records, fileCount: 30)
  preconditionFailure("A new link must still fail at capacity.")
} catch let error as NSError {
  precondition(error.domain == "LynxrInboxFull" && error.code == 4)
}

print("Inbox deduplication and capacity cases passed. No network calls.")

let dir = FileManager.default.temporaryDirectory.appendingPathComponent("lynxr-inbox-tests-" + UUID().uuidString)
defer { try? FileManager.default.removeItem(at: dir) }
try SharedInbox.withDirectory(dir) { root in
  try SharedInbox.setOwner("owner-a", in: root)
  let a = try SharedInbox.capture(in: root)
  precondition(try! SharedInbox.save([url, url], expected: a, in: root) == 1)
  let saved = try SharedInbox.list("owner-a", in: root)
  precondition(saved.count == 1)
  try SharedInbox.setOwner("owner-b", in: root)
  precondition(try! SharedInbox.list("owner-b", in: root).isEmpty)
  do { try SharedInbox.acknowledge(saved[0].id, expected: "owner-b", in: root); preconditionFailure("foreign removal") } catch {}
  try SharedInbox.setOwner("owner-a", in: root)
  do { _ = try SharedInbox.save(["late"], expected: a, in: root); preconditionFailure("stale epoch") } catch {}
  precondition(try! SharedInbox.list("owner-a", in: root).count == 1)
  // Anonymous legacy data remains quarantined, including after account switches.
  let anonymous = SharedLink(id: UUID().uuidString, url: "legacy", owner: nil, createdAt: "2026-01-01T00:00:00Z")
  try JSONEncoder().encode(anonymous).write(to: root.appendingPathComponent(anonymous.id + ".json"))
  precondition(try! SharedInbox.list("owner-a", in: root).count == 1)
  do { try SharedInbox.acknowledge(anonymous.id, expected: "owner-a", in: root); preconditionFailure("anonymous adoption") } catch {}
  try SharedInbox.acknowledge(saved[0].id, expected: "owner-a", in: root)
  precondition(try! SharedInbox.list("owner-a", in: root).isEmpty)
  try SharedInbox.setOwner(nil, in: root)
  do { _ = try SharedInbox.capture(in: root); preconditionFailure("signed out capture") } catch {}
}
print("Inbox disk persistence, owner isolation, stale epoch, sign-out and anonymous quarantine cases passed.")
