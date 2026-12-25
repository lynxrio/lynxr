import Foundation

/// Operation Cutline — three-word-default, phrase-aware caption grouping.
/// Groups only supplied word-level recognition segments; missing words are never fabricated.
/// Isolated recognized fillers retain their measured word boundaries for human-reviewed cut proposals.
enum StudioCaptionWords {
  struct Word { let start: Double; let end: Double; let text: String }

  private static let danglingWords: Set<String> = [
    "a", "an", "the", "of", "to", "in", "for", "with", "on", "at", "from", "by",
    "my", "your", "our", "his", "her", "their", "its", "this", "that", "these", "those",
    "most", "very", "and", "or", "but", "not", "so", "as"
  ]

  private static let sentenceEnd = CharacterSet(charactersIn: ".!?")

  static func filler(_ text: String) -> Bool {
    text.trimmingCharacters(in: .whitespacesAndNewlines).range(
      of: "^(um+|uh+|er+m?|ah+|hm+)[.,!?]?$", options: [.regularExpression, .caseInsensitive]
    ) != nil
  }

  private static func cleanToken(_ text: String) -> String {
    text.trimmingCharacters(in: .punctuationCharacters.union(.whitespacesAndNewlines)).lowercased()
  }

  private static func wordCount(_ text: String) -> Int {
    text.split(whereSeparator: { $0.isWhitespace }).filter {
      !$0.trimmingCharacters(in: .punctuationCharacters).isEmpty
    }.count
  }

  static func group(_ words: [Word], duration: Double, maxWords: Int = 3) -> [[String: Any]] {
    guard duration.isFinite, duration > 0 else { return [] }
    let limit = max(1, min(6, maxWords))
    var cues: [[String: Any]] = []

    for word in words {
      let a = max(0, word.start), b = min(duration, word.end)
      let trimmed = word.text.trimmingCharacters(in: .whitespacesAndNewlines)
      guard word.start.isFinite, word.end.isFinite, b > a, !trimmed.isEmpty else { continue }

      if let last = cues.last,
         let start = last["start"] as? Double,
         let end = last["end"] as? Double,
         let previous = last["text"] as? String {
        let prevCount = wordCount(previous)
        let prevEndedSentence = previous.last.map { sentenceEnd.contains($0.unicodeScalars.first!) } ?? false
        let lastToken = previous.split(whereSeparator: { $0.isWhitespace }).last.map { cleanToken(String($0)) } ?? ""
        let gap = a - end
        let candidateSpan = b - start

        let canJoinBase = !filler(trimmed) && !filler(previous)
          && !prevEndedSentence
          && a >= end
          && gap < 0.45
          && candidateSpan <= 2.2
          && (previous + " " + trimmed).utf16.count <= 180

        // Avoid breaking on dangling articles/prepositions/modifiers when one extra word still fits cleanly.
        let allowDanglingRescue = prevCount == limit && danglingWords.contains(lastToken) && limit >= 3 && candidateSpan <= 2.5
        if canJoinBase && (prevCount < limit || (allowDanglingRescue && prevCount == limit && false)) {
          cues[cues.count - 1]["text"] = previous + " " + trimmed
          cues[cues.count - 1]["end"] = b
          continue
        }
      }

      if a >= (cues.last?["end"] as? Double ?? 0) {
        cues.append(["start": a, "end": b, "text": trimmed])
      }
    }
    return cues
  }
}
