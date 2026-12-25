import AVFoundation
import Foundation
import Speech

/// Finds the talking in one long recording. Recognition restarts after a pause, so each
/// stretch of speech is heard on its own and its times are moved back to the full file.
enum StudioRollAudio {
  static let rate = 16_000.0
  static let window = 0.02
  /// Seconds of speech in order. `gap` is the shortest pause that separates two stretches.
  static func stretches(_ samples: [Float], rate: Double = rate, gap: Double = 0.6, longest: Double = 50) -> [(Double, Double)] {
    let size = max(1, Int(rate * window)), count = samples.count / size
    guard count > 0 else { return [] }
    let levels: [Double] = (0..<count).map { i in
      var sum = 0.0
      for j in (i * size)..<((i + 1) * size) { let v = Double(samples[j]); if v.isFinite { sum += v * v } }
      return 10 * log10(max(1e-10, sum / Double(size)))
    }
    let ordered = levels.sorted()
    let quiet = ordered[Int(Double(count - 1) * 0.1)], loud = ordered[Int(Double(count - 1) * 0.97)]
    guard loud > -58 else { return [] }
    // Steady noise or nonstop talking has no quiet floor to compare with: hear all of it.
    let threshold = loud - quiet < 8 ? -Double.infinity : quiet + (loud - quiet) * 0.3
    var runs: [(Int, Int)] = []
    for (i, level) in levels.enumerated() where level > threshold {
      if let last = runs.last, Double(i - last.1) * window < gap { runs[runs.count - 1].1 = i + 1 }
      else { runs.append((i, i + 1)) }
    }
    let total = Double(samples.count) / rate
    var result: [(Double, Double)] = []
    // A click or a tap on the phone is not a word.
    for run in runs where Double(run.1 - run.0) * window >= 0.12 {
      var a = run.0
      while Double(run.1 - a) * window > longest {
        // No pause in this long stretch: cut at its quietest fifth of a second.
        let from = a + Int(longest * 0.6 / window), to = a + Int((longest - 0.5) / window), half = 5
        let cut = (from..<to).min { x, y in
          levels[(x - half)...(x + half)].reduce(0, +) < levels[(y - half)...(y + half)].reduce(0, +)
        } ?? to
        result.append((Double(a) * window, Double(cut) * window)); a = cut
      }
      result.append((Double(a) * window, Double(run.1) * window))
    }
    let pad = min(0.25, gap / 2)
    return result.enumerated().map { i, part in
      let before = i > 0 ? result[i - 1].1 : -pad, after = i + 1 < result.count ? result[i + 1].0 : total + pad
      return (max(0, part.0 - min(pad, (part.0 - before) / 2)), min(total, part.1 + min(pad, (after - part.1) / 2)))
    }
  }
  /// Word times from one stretch, moved to the full file, in order and never overlapping.
  static func place(_ words: [(String, Double, Double)], in part: (Double, Double), after previous: Double) -> [(String, Double, Double)] {
    let length = part.1 - part.0
    let untimed = words.count > 1 && words.allSatisfy { $0.1 == 0 }
    let letters = Double(max(1, words.reduce(0) { $0 + $1.0.count }))
    var used = 0.0, end = max(previous, part.0), result: [(String, Double, Double)] = []
    for word in words {
      let share = Double(word.0.count) / letters * length
      let from = part.0 + (untimed ? used : word.1), to = from + (untimed ? share : word.2)
      used += share
      let pieces = word.0.split(whereSeparator: \.isWhitespace).map(String.init)
      let a = max(end, from), b = min(part.1, max(to, a + 0.04))
      guard !pieces.isEmpty, a.isFinite, b.isFinite, b > a else { continue }
      let step = (b - a) / Double(pieces.count)
      for (i, piece) in pieces.enumerated() { result.append((piece, a + step * Double(i), a + step * Double(i + 1))) }
      end = b
    }
    return result
  }
}

extension StudioSpeech {
  private static let rollLimit = 601.0
  /// Hears a continuous recording on this iPhone and keeps the timed words with the take.
  static func transcribeRoll(_ store: StudioStore, _ owner: String, _ id: String, _ takeID: String) async throws -> StudioJSON {
    let started = snapshot()
    let project = try store.load(owner, id)
    guard project["recording"] == nil || project["recording"] is NSNull else { throw StudioError("Stop recording first.") }
    guard let take = (project["takes"] as? [StudioJSON])?.first(where: { $0["id"] as? String == takeID && $0["state"] as? String == "ready" }),
          let file = take["file"] as? String else { throw StudioError("We can’t open that recording.") }
    let url = try store.mediaURL(owner, id, file), info = try await StudioMedia.inspect(url)
    guard let duration = info["duration"] as? Double, duration <= rollLimit else { throw StudioError("That recording is over 10 minutes. Record a shorter one.") }
    var words: [(String, Double, Double)] = []
    if info["hasAudio"] as? Bool == true {
      let samples = try await rollSamples(url, store: store, owner: owner, started: started)
      let parts = StudioRollAudio.stretches(samples)
      if !parts.isEmpty {
        let recognizer = try await readyRecognizer(store, owner)
        let lines = ((project["shots"] as? [StudioJSON]) ?? []).compactMap { $0["spoken"] as? String }.filter { !$0.isEmpty }
        var missed = 0.0
        for part in parts {
          try checkpoint(store, owner, started)
          let first = Int(part.0 * StudioRollAudio.rate), last = min(samples.count, Int(part.1 * StudioRollAudio.rate))
          let heard = try await hear(Array(samples[first..<last]), recognizer: recognizer, lines: lines, store: store, owner: owner, started: started)
          if let heard = heard { words += StudioRollAudio.place(heard, in: part, after: words.last?.2 ?? 0) }
          else { missed += part.1 - part.0 }
        }
        // One lost cough is fine. Losing real lines would look like the creator skipped them.
        let talking = parts.reduce(0) { $0 + $1.1 - $1.0 }
        guard missed <= 1.5 || missed / talking <= 0.1 else { throw StudioError("We couldn’t hear all of that. Your video is safe. Try again.") }
      }
    }
    try checkpoint(store, owner, started)
    // Listening can take a while: keep any edit made in the meantime.
    var next = try store.load(owner, id)
    guard var takes = next["takes"] as? [StudioJSON], let index = takes.firstIndex(where: { $0["id"] as? String == takeID }) else { throw StudioError("That recording is no longer in this project.") }
    takes[index]["rollWords"] = ["version": 1, "engine": "apple_on_device", "locale": "en-US",
      "words": words.map { ["text": $0.0, "start": $0.1, "end": min($0.2, duration)] as StudioJSON }] as StudioJSON
    next["takes"] = takes
    return try store.save(owner, next, expected: next["revision"] as! Int)
  }
  private static func rollSamples(_ url: URL, store: StudioStore, owner: String, started: Int) async throws -> [Float] {
    let asset = AVURLAsset(url: url)
    guard let track = try await asset.loadTracks(withMediaType: .audio).first else { return [] }
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false, AVSampleRateKey: StudioRollAudio.rate, AVNumberOfChannelsKey: 1])
    guard reader.canAdd(output) else { throw StudioError("We can’t read the sound in that recording.") }
    reader.add(output); defer { reader.cancelReading() }
    guard reader.startReading() else { throw StudioError("We can’t read the sound in that recording.") }
    var samples: [Float] = []
    while let buffer = output.copyNextSampleBuffer() {
      try checkpoint(store, owner, started)
      let at = CMSampleBufferGetPresentationTimeStamp(buffer).seconds
      // Sound can start after the picture; keep both on one clock.
      if at.isFinite, at > 0, at < rollLimit {
        let missing = Int(at * StudioRollAudio.rate) - samples.count
        if missing > 160 { samples.append(contentsOf: repeatElement(0, count: missing)) }
      }
      try StudioAudioRender.samples(buffer) { values, count in samples.append(contentsOf: UnsafeBufferPointer(start: values, count: count)) }
      guard Double(samples.count) <= (rollLimit + 1) * StudioRollAudio.rate else { throw StudioError("That recording is over 10 minutes. Record a shorter one.") }
    }
    guard reader.status == .completed else { throw StudioError("We couldn’t read all of the sound. Your video is safe. Try again.") }
    return samples
  }
  /// nil means this stretch failed twice; an empty list means nobody spoke.
  private static func hear(_ samples: [Float], recognizer: SFSpeechRecognizer, lines: [String], store: StudioStore, owner: String, started: Int) async throws -> [(String, Double, Double)]? {
    let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: StudioRollAudio.rate, channels: 1, interleaved: false)!
    for _ in 0..<2 {
      try checkpoint(store, owner, started)
      let request = SFSpeechAudioBufferRecognitionRequest()
      request.contextualStrings = Array(lines.prefix(100))
      guard let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)), let channel = pcm.floatChannelData?[0] else { return nil }
      pcm.frameLength = AVAudioFrameCount(samples.count)
      samples.withUnsafeBufferPointer { channel.update(from: $0.baseAddress!, count: samples.count) }
      request.append(pcm); request.endAudio()
      do { return try await run(request, recognizer: recognizer, timeout: 60, started: started) }
      catch is NoSpeech { return [] }
      catch { try checkpoint(store, owner, started) }
    }
    return nil
  }
}
