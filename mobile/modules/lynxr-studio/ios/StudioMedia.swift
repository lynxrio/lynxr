import AVFoundation
import UIKit
import CoreImage
import CoreText
import Speech

/// Native composition; no source upload, model, third-party encoder or network.
enum StudioMedia {
  private static let lock = NSLock()
  private static var sessions: [String: AVAssetExportSession] = [:]
  private static var cancellationEpoch = 0
  static func cancelAll() {
    StudioSpeech.cancelAll()
    let active = lock.withLock { cancellationEpoch += 1; return Array(sessions.values) }
    for session in active { session.cancelExport() }
  }
  static func inspect(_ url: URL) async throws -> StudioJSON {
    let asset = AVURLAsset(url: url)
    let duration = try await asset.load(.duration).seconds
    let videos = try await asset.loadTracks(withMediaType: .video)
    guard let video = videos.first, duration.isFinite, duration > 0 else { throw StudioError("Media is missing or damaged.") }
    let size = try await video.load(.naturalSize); let transform = try await video.load(.preferredTransform)
    let rect = CGRect(origin: .zero, size: size).applying(transform)
    let playable = try await asset.load(.isPlayable)
    guard playable else { throw StudioError("This clip cannot be played.") }
    return ["duration": duration, "width": Int(abs(rect.width).rounded()), "height": Int(abs(rect.height).rounded()), "hasAudio": !(try await asset.loadTracks(withMediaType: .audio)).isEmpty]
  }

  private static func captionImage(_ text: String, upper: Bool = false) throws -> CIImage {
    guard let ctx = CGContext(data: nil, width: 940, height: 380, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { throw StudioError("Cannot prepare captions.") }
    let y: CGFloat = upper ? 1390 : 150
    ctx.clear(CGRect(x: 0, y: 0, width: 940, height: 380))
    let attrs: [NSAttributedString.Key: Any] = [NSAttributedString.Key(kCTFontAttributeName as String): CTFontCreateWithName("Helvetica-Bold" as CFString, 44, nil), NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(red: 0.99, green: 0.97, blue: 1, alpha: 1), NSAttributedString.Key(kCTStrokeColorAttributeName as String): UIColor.black.cgColor, NSAttributedString.Key(kCTStrokeWidthAttributeName as String): -3.0]
    let framesetter = CTFramesetterCreateWithAttributedString(NSAttributedString(string: text, attributes: attrs))
    let frame = CTFramesetterCreateFrame(framesetter, CFRangeMake(0, text.utf16.count), CGPath(rect: CGRect(x: 20, y: 20, width: 900, height: 340), transform: nil), nil)
    let visible = CTFrameGetVisibleStringRange(frame)
    guard visible.length == text.utf16.count else { throw StudioError("Caption does not fit. Shorten this shot's text before exporting.") }
    CTFrameDraw(frame, ctx)
    guard let image = ctx.makeImage() else { throw StudioError("Cannot render captions.") }
    return CIImage(cgImage: image).transformed(by: CGAffineTransform(translationX: 70, y: y))
  }
  private static func render(_ asset: AVAsset, _ composition: AVVideoComposition, _ destination: URL, _ type: AVFileType, _ id: String, _ epoch: Int) async throws {
    guard lock.withLock({ cancellationEpoch == epoch }) else { throw StudioError("Export cancelled. Source clips and prior exports are retained.") }
    guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetHighestQuality) else { throw StudioError("This device cannot initialize MP4 export.") }
    session.outputURL = destination; session.outputFileType = type; session.videoComposition = composition; session.shouldOptimizeForNetworkUse = true
    lock.withLock { sessions[id] = session }
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      session.exportAsynchronously {
        if session.status == .completed { continuation.resume() }
        else { continuation.resume(throwing: StudioError(session.status == .cancelled ? "Export interrupted. Source clips and prior exports are retained." : "Export failed. Source clips and prior exports are retained.")) }
      }
    }
  }
  static func export(_ store: StudioStore, _ owner: String, _ projectID: String, includeText: Bool = true) async throws -> StudioJSON {
    let processingStarted = ProcessInfo.processInfo.systemUptime
    let epoch = lock.withLock { cancellationEpoch }
    var p = try await store.recover(owner, projectID)
    guard p["recording"] == nil || p["recording"] is NSNull else { throw StudioError("Stop recording before exporting.") }
    let shots = p["shots"] as! [StudioJSON]; let takes = p["takes"] as! [StudioJSON]
    var clips: [StudioJSON] = []
    for shot in shots {
      guard let selected = shot["selectedTakeId"] as? String, let take = takes.first(where: { $0["id"] as? String == selected && $0["shotId"] as? String == shot["id"] as? String && $0["state"] as? String == "ready" }),
            let file = take["file"] as? String else { throw StudioError("Each shot needs a selected, playable take before export.") }
      let url = try store.mediaURL(owner, projectID, file); let info = try await inspect(url)
      let start = (shot["trimStart"] as? NSNumber)?.doubleValue ?? 0
      let end = (shot["trimEnd"] as? NSNumber)?.doubleValue ?? (info["duration"] as! Double)
      guard start.isFinite, end.isFinite, start >= 0, end - start >= 0.1, end <= (info["duration"] as! Double) + 0.001 else { throw StudioError("A trim is outside the source clip.") }
      let caption = includeText && shot["captionEnabled"] as? Bool == true ? shot["caption"] as? String ?? "" : ""
      guard caption.utf16.count <= 280 else { throw StudioError("Shorten each manual caption to 280 characters or fewer.") }
      let overlay = includeText ? shot["overlayText"] as? String ?? "" : ""
      guard overlay.utf16.count <= 140 else { throw StudioError("Shorten each manual overlay to 140 characters or fewer.") }
      let speech = (shot["speechEdits"] as? StudioJSON)?[selected] as? StudioJSON
      let captionsEnabled = includeText && speech?["enabled"] as? Bool == true
      let timed = captionsEnabled || speech?["removePauses"] as? Bool == true
      if timed && speech?["takeId"] as? String != selected { throw StudioError("Speech edits belong to another take. Review the selected recording first.") }
      let cues = timed ? try StudioSpeech.cues(speech?["cues"], duration: info["duration"] as! Double) : []
      if timed && cues.isEmpty { throw StudioError("Recognize speech before enabling timed captions or pause removal.") }
      for (a, b) in try StudioSpeech.ranges(start, end, cues, remove: speech?["removePauses"] as? Bool == true) {
        clips.append(["overlayText": overlay, "shotId": shot["id"]!, "takeId": selected, "file": file, "start": a, "end": b, "caption": captionsEnabled ? "" : caption, "speechCues": captionsEnabled ? cues : [], "kind": take["kind"] ?? "camera"])
      }
    }
    let total = clips.reduce(0) { $0 + ($1["end"] as! Double) - ($1["start"] as! Double) }
    guard total > 0, total <= 600 else { throw StudioError("Export must be between 0 and 600 seconds.") }
    try store.space(Int64(total * 4_000_000) + 64 * 1024 * 1024)
    let exportID = UUID().uuidString
    let relative = "exports/\(exportID).mp4"; let destination = try store.mediaURL(owner, projectID, relative)
    try store.prepare(destination.deletingLastPathComponent())
    let recipe: StudioJSON = ["includeText": includeText, "version": 1, "id": exportID, "ownerId": owner, "projectId": projectID, "scriptId": (p["script"] as! StudioJSON)["id"]!, "projectRevision": p["revision"]!, "clips": clips, "captionTiming": "source-relative reviewed speech cues when enabled; otherwise manual whole-shot", "overlayTiming": "manual whole-shot upper overlay; filming directions are not rendered", "render": ["width": 1080, "height": 1920, "fps": 30]]
    try JSONSerialization.data(withJSONObject: recipe, options: [.sortedKeys]).write(to: try store.mediaURL(owner, projectID, "exports/\(exportID).json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    var exports = p["exports"] as? [StudioJSON] ?? []
    exports.append(["id": exportID, "file": relative, "status": "running", "recipeRevision": p["revision"]!]); p["exports"] = exports
    p = try store.save(owner, p, expected: p["revision"] as! Int)
    store.setExportLive(exportID, true)
    defer { store.setExportLive(exportID, false); _ = lock.withLock { sessions.removeValue(forKey: exportID) } }
    do {
      let composition = AVMutableComposition()
      guard let video = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid), let audio = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw StudioError("Cannot initialize video composition.") }
      var cursor = CMTime.zero; var instructions: [AVMutableVideoCompositionInstruction] = []
      var captions: [(Double, Double, CIImage)] = []
      for clip in clips {
        try store.check(owner)
        let asset = AVURLAsset(url: try store.mediaURL(owner, projectID, clip["file"] as! String))
        guard let sourceVideo = try await asset.loadTracks(withMediaType: .video).first, let sourceAudio = try await asset.loadTracks(withMediaType: .audio).first else { throw StudioError("A selected clip has no audio/video track. Choose another take.") }
        let start = CMTime(seconds: clip["start"] as! Double, preferredTimescale: 600)
        let duration = CMTime(seconds: (clip["end"] as! Double) - (clip["start"] as! Double), preferredTimescale: 600)
        let range = CMTimeRange(start: start, duration: duration)
        try video.insertTimeRange(range, of: sourceVideo, at: cursor)
        let audioRange = CMTimeRangeGetIntersection(range, otherRange: try await sourceAudio.load(.timeRange))
        if audioRange.duration > .zero { try audio.insertTimeRange(audioRange, of: sourceAudio, at: cursor + audioRange.start - start) }
        let size = try await sourceVideo.load(.naturalSize); let preferred = try await sourceVideo.load(.preferredTransform)
        let bounds = CGRect(origin: .zero, size: size).applying(preferred)
        let scale = max(1080 / abs(bounds.width), 1920 / abs(bounds.height))
        let transform = preferred.concatenating(CGAffineTransform(translationX: -bounds.minX, y: -bounds.minY)).concatenating(CGAffineTransform(scaleX: scale, y: scale)).concatenating(CGAffineTransform(translationX: (1080 - abs(bounds.width) * scale) / 2, y: (1920 - abs(bounds.height) * scale) / 2))
        let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: video); layer.setTransform(transform, at: cursor)
        let instruction = AVMutableVideoCompositionInstruction(); instruction.timeRange = CMTimeRange(start: cursor, duration: duration); instruction.layerInstructions = [layer]; instructions.append(instruction)
        let caption = clip["caption"] as! String
        if !caption.isEmpty {
          captions.append((cursor.seconds, cursor.seconds + duration.seconds, try captionImage(caption)))
        }
        for cue in clip["speechCues"] as? [StudioJSON] ?? [] {
          let a = max(clip["start"] as! Double, cue["start"] as! Double), b = min(clip["end"] as! Double, cue["end"] as! Double)
          if b > a { captions.append((cursor.seconds + a - (clip["start"] as! Double), cursor.seconds + b - (clip["start"] as! Double), try captionImage(cue["text"] as! String))) }
        }
        let overlay = clip["overlayText"] as! String
        if !overlay.isEmpty {
          captions.append((cursor.seconds, cursor.seconds + duration.seconds, try captionImage(overlay, upper: true)))
        }
        cursor = cursor + duration
      }
      let videoComposition = AVMutableVideoComposition(); videoComposition.instructions = instructions; videoComposition.renderSize = CGSize(width: 1080, height: 1920); videoComposition.frameDuration = CMTime(value: 1, timescale: 30)

      // Normalize first; apply rasterized text through Core Image, avoiding the
      // Core Animation export renderer (which crashed in the headless simulator).
      let normalized = captions.isEmpty ? destination : try store.mediaURL(owner, projectID, "exports/\(exportID).mov")
      try await render(composition, videoComposition, normalized, captions.isEmpty ? .mp4 : .mov, exportID, epoch)
      if !captions.isEmpty {
        try store.check(owner)
        let asset = AVURLAsset(url: normalized)
        let context = CIContext(options: [.cacheIntermediates: false])
        let windows = captions
        let overlay = AVVideoComposition(asset: asset, applyingCIFiltersWithHandler: { request in
          let time = request.compositionTime.seconds
          let image = windows.filter { time >= $0.0 && time < $0.1 }.reduce(request.sourceImage) { $1.2.composited(over: $0) }
          request.finish(with: image, context: context)
        })
        try await render(asset, overlay, destination, .mp4, exportID, epoch)
      }
      let info = try await inspect(destination)
      guard abs((info["duration"] as! Double) - total) <= 0.2, info["width"] as? Int == 1080, info["height"] as? Int == 1920, info["hasAudio"] as? Bool == true else { throw StudioError("Export verification failed. Source clips are retained.") }
      var current = try store.load(owner, projectID); var results = current["exports"] as! [StudioJSON]
      let index = results.firstIndex { $0["id"] as? String == exportID }!
      results[index].merge(info) { _, new in new }; results[index]["status"] = "done"; results[index]["processingSeconds"] = ProcessInfo.processInfo.systemUptime - processingStarted; current["exports"] = results
      return try store.save(owner, current, expected: current["revision"] as! Int)
    } catch {
      if var current = try? store.load(owner, projectID), var results = current["exports"] as? [StudioJSON], let index = results.firstIndex(where: { $0["id"] as? String == exportID }) {
        let interrupted = lock.withLock { cancellationEpoch != epoch }
        results[index]["status"] = interrupted ? "interrupted" : "failed"
        results[index]["reason"] = interrupted
          ? "Export interrupted. Source clips and prior exports are retained."
          : "Export did not finish. Source clips and prior exports are retained."
        current["exports"] = results
        _ = try? store.save(owner, current, expected: current["revision"] as! Int)
      }
      throw error
    }
  }
}

/// Local recognition results remain bound to the immutable take that produced them.
enum StudioSpeech {
  private static let lock = NSLock()
  private static var operations: [UUID: Recognition] = [:]
  private static var epoch = 0
  static func cancelAll() {
    let current = lock.withLock { epoch += 1; return Array(operations.values) }
    for operation in current { operation.finish(.failure(StudioError("Transcription interrupted. Existing media and captions are retained."))) }
  }
  static func cues(_ value: Any?, duration: Double) throws -> [StudioJSON] {
    guard let cues = value as? [StudioJSON], cues.count <= 500, duration.isFinite, duration > 0 else { throw StudioError("Speech timing is invalid. Original media retained.") }
    var end = 0.0
    for cue in cues {
      guard let a = cue["start"] as? Double, let b = cue["end"] as? Double,
            a.isFinite, b.isFinite, a >= end, b > a, b <= duration + 0.001,
            let text = cue["text"] as? String, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, text.utf16.count <= 280 else { throw StudioError("Review ordered caption times and text within the selected clip.") }
      end = b
    }
    return cues
  }
  static func ranges(_ start: Double, _ end: Double, _ cues: [StudioJSON], remove: Bool) throws -> [(Double, Double)] {
    if !remove || cues.isEmpty { return [(start, end)] }
    var ranges: [(Double, Double)] = []
    for cue in cues {
      let a = max(start, (cue["start"] as! Double) - 0.15), b = min(end, (cue["end"] as! Double) + 0.15)
      if b <= a { continue }
      if let last = ranges.last, a - last.1 < 0.35 { ranges[ranges.count - 1].1 = max(last.1, b) }
      else { ranges.append((a, b)) }
    }
    guard !ranges.isEmpty else { throw StudioError("No recognized speech is inside this trim. Review it or disable pause removal.") }
    return ranges
  }
  static func transcribe(_ store: StudioStore, _ owner: String, _ id: String, _ shotID: String, _ takeID: String) async throws -> StudioJSON {
    let project = try store.load(owner, id)
    guard project["recording"] == nil || project["recording"] is NSNull,
          let shots = project["shots"] as? [StudioJSON], shots.contains(where: { $0["id"] as? String == shotID && $0["selectedTakeId"] as? String == takeID }),
          let takes = project["takes"] as? [StudioJSON], let take = takes.first(where: { $0["id"] as? String == takeID && $0["shotId"] as? String == shotID && $0["state"] as? String == "ready" }), let file = take["file"] as? String else { throw StudioError("Select a playable take and stop recording first.") }
    let url = try store.mediaURL(owner, id, file), info = try await StudioMedia.inspect(url)
    let duration = info["duration"] as! Double
    guard duration <= 60.1, info["hasAudio"] as? Bool == true else { throw StudioError("On-device transcription currently accepts clips up to 60 seconds with audio. The original is retained.") }
    let auth = await withCheckedContinuation { (c: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
    try store.check(owner)
    // The system permission sheet briefly makes the app inactive. Wait for its
    // dismissal, then fence this recognition task (not the permission prompt).
    for _ in 0..<20 {
      if await MainActor.run(body: { UIApplication.shared.applicationState == .active }) { break }
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    guard await MainActor.run(body: { UIApplication.shared.applicationState == .active }) else { throw StudioError("Reopen Lynxr and start transcription again. Your clip is retained.") }
    guard auth == .authorized else { throw StudioError("Allow Speech Recognition in Settings to transcribe. Existing clips and manual captions remain available.") }
    guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US")), recognizer.isAvailable, recognizer.supportsOnDeviceRecognition else { throw StudioError("On-device English speech recognition is unavailable. Check the device language resources; no recording was uploaded.") }
    let started = lock.withLock { epoch }
    let result: [StudioJSON] = try await withCheckedThrowingContinuation { continuation in
      let operation = Recognition(recognizer, duration, continuation)
      let active = lock.withLock { () -> Bool in
        guard epoch == started else { return false }
        operations[operation.id] = operation; return true
      }
      if active { operation.start(url) }
      else { operation.finish(.failure(StudioError("Transcription interrupted. Reopen Lynxr to try again."))) }
    }
    try store.check(owner)
    var next = project, updated = takes
    let index = updated.firstIndex { $0["id"] as? String == takeID }!
    updated[index]["speech"] = ["engine": "apple_on_device", "locale": "en-US", "cues": result, "createdAt": ISO8601DateFormatter().string(from: Date())]
    next["takes"] = updated
    return try store.save(owner, next, expected: project["revision"] as! Int)
  }
  private final class Recognition {
    let id = UUID(), recognizer: SFSpeechRecognizer, duration: Double
    let lock = NSLock()
    var continuation: CheckedContinuation<[StudioJSON], Error>?
    var task: SFSpeechRecognitionTask?
    var timeout: DispatchWorkItem?
    init(_ recognizer: SFSpeechRecognizer, _ duration: Double, _ continuation: CheckedContinuation<[StudioJSON], Error>) {
      self.recognizer = recognizer; self.duration = duration; self.continuation = continuation
    }
    func start(_ url: URL) {
      let request = SFSpeechURLRecognitionRequest(url: url)
      request.requiresOnDeviceRecognition = true; request.shouldReportPartialResults = false; request.taskHint = .dictation
      let deadline = DispatchWorkItem { self.finish(.failure(StudioError("Transcription timed out. Your clip and previous captions are retained."))) }
      timeout = deadline; DispatchQueue.global().asyncAfter(deadline: .now() + 120, execute: deadline)
      task = recognizer.recognitionTask(with: request) { result, error in
        if let result = result, result.isFinal {
          var cues: [StudioJSON] = []
          for word in result.bestTranscription.segments {
            let a = max(0, word.timestamp), b = min(self.duration, word.timestamp + word.duration)
            guard a.isFinite, b.isFinite, b > a else { continue }
            if let last = cues.last, let start = last["start"] as? Double, let end = last["end"] as? Double, let text = last["text"] as? String,
               a >= end, a - end < 0.5, b - start <= 2.5, text.split(separator: " ").count < 6, (text + " " + word.substring).utf16.count <= 180 {
              cues[cues.count - 1]["text"] = text + " " + word.substring; cues[cues.count - 1]["end"] = b
            } else if a >= (cues.last?["end"] as? Double ?? 0) { cues.append(["start": a, "end": b, "text": word.substring]) }
          }
          do { guard !cues.isEmpty else { throw StudioError("No speech was recognized. Existing captions are retained.") }; self.finish(.success(try StudioSpeech.cues(cues, duration: self.duration))) }
          catch { self.finish(.failure(error)) }
        } else if error != nil { self.finish(.failure(StudioError("On-device transcription failed. Your clip and previous captions are retained; try again or use manual captions."))) }
      }
      // Cancellation can race initial task creation.
      if lock.withLock({ continuation == nil }) { task?.cancel() }
    }
    func finish(_ result: Result<[StudioJSON], Error>) {
      let callback = lock.withLock { let value = continuation; continuation = nil; return value }
      guard let callback = callback else { return }
      timeout?.cancel(); timeout = nil; task?.cancel(); task = nil
      _ = StudioSpeech.lock.withLock { StudioSpeech.operations.removeValue(forKey: id) }
      callback.resume(with: result)
    }
  }
}
