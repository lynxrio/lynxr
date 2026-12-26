import Foundation
import CoreGraphics

/// One edit, read strictly: a bad number stops with a plain message, an unknown filter, effect or transition is skipped.
struct StudioPlan: Equatable {
  struct Adjust: Equatable {
    var brightness = 0.0, contrast = 0.0, saturation = 0.0, warmth = 0.0, sharpen = 0.0, vignette = 0.0, retouch = 0.0
  }
  struct Clip: Equatable {
    let file: String, start: Double, end: Double, speed: Double, volume: Double
    let fill: Bool, zoom: Double, x: Double, y: Double, turns: Int, flip: Bool
    let filter: String?, amount: Double, adjust: Adjust, quiet: Bool
    let transition: String?, seconds: Double
    var length: Double { (end - start) / speed }
    /// Sound sped up more than this at once can hang iOS's export, so those clips play from a copy that is already faster.
    var quick: Bool { speed > 2 }
    /// The prepared copy of its sound this clip needs, if any.
    var copy: StudioCopies.Kind? { quiet || quick ? StudioCopies.Kind(file: file, quiet: quiet, quick: quick) : nil }
  }
  struct Sound: Equatable { let file: String, at: Double, start: Double, end: Double, volume: Double, fadeIn: Double, fadeOut: Double }
  struct Effect: Equatable { let kind: String, start: Double, end: Double }
  struct Overlay: Equatable {
    let file: String, at: Double, start: Double, end: Double, volume: Double
    let x: Double, y: Double, scale: Double, rotation: Double, opacity: Double
  }
  struct Words: Equatable {
    let start: Double, end: Double, x: Double, y: Double, scale: Double, rotation: Double, opacity: Double
    let entrance: String, draw: StudioWords
  }
  let clips: [Clip], sounds: [Sound], effects: [Effect], overlays: [Overlay], words: [Words]
  /// Where each clip begins on the timeline.
  let starts: [Double]
  let total: Double
  /// The moments a flash fires: never closer than 0.4 seconds, however the flash effects are stacked or cut up.
  let flashes: [Double]

  static let filters = ["warm", "cool", "pop", "fade", "mono", "noir", "film", "soft"]
  static let transitions = ["black", "white", "blur", "zoom", "slide", "spin"]

  init(_ raw: String, words wanted: Bool = true) throws {
    guard raw.utf8.count <= 2_000_000, let plan = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? StudioJSON,
          plan["version"] as? Int == 1 else { throw StudioError("This edit can’t be opened. Undo your last change and try again.") }
    let rows = try Self.rows(plan["clips"], "clips", 300)
    guard !rows.isEmpty else { throw StudioError("Add a clip first.") }
    clips = try rows.map { r in
      let (start, end) = try Self.span(r, "clip")
      let turn = try Self.number(r["rotation"], 0...270, 0, "rotation")
      guard turn.truncatingRemainder(dividingBy: 90) == 0 else { throw Self.wrong("rotation") }
      var adjust = Adjust()
      if let a = r["adjust"], !(a is NSNull) {
        guard let a = a as? StudioJSON else { throw Self.wrong("adjust") }
        adjust = Adjust(brightness: try Self.number(a["brightness"], -1...1, 0, "brightness"), contrast: try Self.number(a["contrast"], -1...1, 0, "contrast"),
                        saturation: try Self.number(a["saturation"], -1...1, 0, "saturation"), warmth: try Self.number(a["warmth"], -1...1, 0, "warmth"),
                        sharpen: try Self.number(a["sharpen"], 0...1, 0, "sharpen"), vignette: try Self.number(a["vignette"], 0...1, 0, "vignette"),
                        retouch: try Self.number(a["retouch"], 0...1, 0, "retouch"))
      }
      let next = r["transition"] as? StudioJSON, kind = next?["kind"] as? String, filter = r["filter"] as? String
      let clip = Clip(file: try Self.file(r), start: start, end: end, speed: try Self.number(r["speed"], 0.1...10, 1, "speed"),
                      volume: try Self.number(r["volume"], 0...2, 1, "volume"), fill: r["framing"] as? String != "fit",
                      zoom: try Self.number(r["zoom"], 1...4, 1, "zoom"), x: try Self.number(r["x"], -1...1, 0, "position"), y: try Self.number(r["y"], -1...1, 0, "position"),
                      turns: Int(turn / 90), flip: r["flip"] as? Bool ?? false,
                      filter: filter.flatMap { Self.filters.contains($0) ? $0 : nil }, amount: try Self.number(r["amount"], 0...1, 1, "filter strength"),
                      adjust: adjust, quiet: r["quiet"] as? Bool ?? false,
                      transition: kind.flatMap { Self.transitions.contains($0) ? $0 : nil }, seconds: try Self.number(next?["seconds"], 0.1...1.5, 0.5, "transition"))
      guard clip.length >= 1.0 / 30 else { throw StudioError("One of your clips is too short to show. Make it longer or delete it.") }
      return clip
    }
    var cursor = 0.0, begins: [Double] = []
    for clip in clips { begins.append(cursor); cursor += clip.length }
    starts = begins; total = cursor
    guard total >= 0.1 - 1e-6 else { throw StudioError("Your video is too short. Add a little more.") }
    guard total <= 600.001 else { throw StudioError("Videos can be up to 10 minutes long.") }

    sounds = try Self.rows(plan["sounds"], "sounds", 100).map { r in
      let (start, end) = try Self.span(r, "sound")
      return Sound(file: try Self.file(r), at: try Self.number(r["at"], 0...600, nil, "sound"), start: start, end: end, volume: try Self.number(r["volume"], 0...2, 1, "volume"),
                   fadeIn: try Self.number(r["fadeIn"], 0...600, 0, "fade"), fadeOut: try Self.number(r["fadeOut"], 0...600, 0, "fade"))
    }
    effects = try Self.rows(plan["effects"], "effects", 300).map { r in
      let (start, end) = try Self.span(r, "effect")
      return Effect(kind: r["kind"] as? String ?? "", start: start, end: end)
    }
    var fired: [Double] = []
    for effect in effects.filter({ $0.kind == "flash" }).sorted(by: { $0.start < $1.start }) {
      var time = max(effect.start, (fired.last ?? -1) + 0.4)
      while time < effect.end { fired.append(time); time += 0.5 }
    }
    flashes = fired
    overlays = try Self.rows(plan["overlays"], "overlays", 100).map { r in
      let (start, end) = try Self.span(r, "overlay")
      return Overlay(file: try Self.file(r), at: try Self.number(r["at"], 0...600, nil, "overlay"), start: start, end: end, volume: try Self.number(r["volume"], 0...2, 1, "volume"),
                     x: try Self.number(r["x"], 0...1, 0.5, "position"), y: try Self.number(r["y"], 0...1, 0.5, "position"), scale: try Self.number(r["scale"], 0.1...3, 1, "size"),
                     rotation: try Self.number(r["rotation"], -36000...36000, 0, "rotation"), opacity: try Self.number(r["opacity"], 0...1, 1, "opacity"))
    }
    for one in overlays where overlays.filter({ $0.at <= one.at + 1e-6 && $0.at + $0.end - $0.start > one.at + 1e-3 }).count > 3 {
      throw StudioError("Up to 3 videos can sit on top at the same moment. Move or delete one.")
    }
    words = !wanted ? [] : try Self.rows(plan["words"], "words", 500).compactMap { r in
      let (start, end) = try Self.span(r, "words")
      guard let draw = r["draw"] as? StudioJSON else { throw Self.wrong("words") }
      // Words someone cleared but didn't delete are simply not drawn.
      if (draw["text"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == true { return nil }
      return Words(start: start, end: end, x: try Self.number(r["x"], 0...1, 0.5, "position"), y: try Self.number(r["y"], 0...1, 0.5, "position"),
                   scale: try Self.number(r["scale"], 0.2...6, 1, "size"), rotation: try Self.number(r["rotation"], -36000...36000, 0, "rotation"),
                   opacity: try Self.number(r["opacity"], 0...1, 1, "opacity"), entrance: r["in"] as? String ?? "none", draw: try StudioWords(draw))
    }
  }
  static func wrong(_ what: String) -> StudioError { StudioError("Something in this edit doesn’t look right (\(what)). Undo your last change and try again.") }
  /// A finite number inside its range, forgiving only rounding. No fallback means it has to be there.
  static func number(_ value: Any?, _ range: ClosedRange<Double>, _ fallback: Double?, _ what: String) throws -> Double {
    if value == nil || value is NSNull { guard let fallback = fallback else { throw wrong(what) }; return fallback }
    guard let n = (value as? NSNumber)?.doubleValue, n.isFinite, n >= range.lowerBound - 1e-6, n <= range.upperBound + 1e-6 else { throw wrong(what) }
    return min(range.upperBound, max(range.lowerBound, n))
  }
  private static func rows(_ value: Any?, _ what: String, _ limit: Int) throws -> [StudioJSON] {
    if value == nil || value is NSNull { return [] }
    guard let rows = value as? [StudioJSON] else { throw wrong(what) }
    guard rows.count <= limit else { throw StudioError("That’s more \(what) than one video can hold. Delete a few and try again.") }
    return rows
  }
  private static func span(_ row: StudioJSON, _ what: String) throws -> (Double, Double) {
    let start = try number(row["start"], 0...86400, nil, what), end = try number(row["end"], 0...86400, nil, what)
    guard end > start else { throw wrong(what) }
    return (start, end)
  }
  private static func file(_ row: StudioJSON) throws -> String {
    guard let file = row["file"] as? String, file.hasPrefix("media/") else { throw StudioError("One of your clips is missing. Remove it or add it again.") }
    return file
  }
}
