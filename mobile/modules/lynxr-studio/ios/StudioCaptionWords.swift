import Foundation

/// Group only supplied recognition segments. Missing words cannot be recovered
/// here. Isolated recognized fillers retain their measured word boundaries for
/// the existing human-reviewed cut proposal; no cut is applied automatically.
enum StudioCaptionWords {
  struct Word { let start: Double; let end: Double; let text: String }
  static func filler(_ text: String) -> Bool {
    text.trimmingCharacters(in: .whitespacesAndNewlines).range(
      of: "^(um|uh|erm|hmm)[.,!?]?$", options: [.regularExpression, .caseInsensitive]
    ) != nil
  }
  static func group(_ words: [Word], duration: Double) -> [[String: Any]] {
    guard duration.isFinite, duration > 0 else { return [] }
    var cues: [[String: Any]] = []
    for word in words {
      let a = max(0, word.start), b = min(duration, word.end), text = word.text
      guard word.start.isFinite, word.end.isFinite, b > a,
            !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { continue }
      if let last = cues.last, let start = last["start"] as? Double,
         let end = last["end"] as? Double, let previous = last["text"] as? String,
         !filler(text), !filler(previous), a >= end, a - end < 0.5,
         b - start <= 2.5, previous.split(separator: " ").count < 6,
         (previous + " " + text).utf16.count <= 180 {
        cues[cues.count - 1]["text"] = previous + " " + text
        cues[cues.count - 1]["end"] = b
      } else if a >= (cues.last?["end"] as? Double ?? 0) {
        cues.append(["start": a, "end": b, "text": text])
      }
    }
    return cues
  }
}
