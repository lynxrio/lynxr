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
