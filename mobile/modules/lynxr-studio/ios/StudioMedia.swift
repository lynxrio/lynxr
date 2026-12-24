import AVFoundation
import UIKit
import CoreImage
import CoreText
import ImageIO
import Speech

/// Native composition; no source upload, model, third-party encoder or network.
enum StudioMedia {
  private static let lock = NSLock()
  private static var sessions: [String: AVAssetExportSession] = [:]
  private static var cancellationEpoch = 0
  static func cancelAll() {
    StudioSpeech.cancelAll()
    StudioAnalysis.cancelAll()
    let active = lock.withLock { cancellationEpoch += 1; return Array(sessions.values) }
    for session in active { session.cancelExport() }
  }
  static func inspect(_ url: URL) async throws -> StudioJSON {
    let asset = AVURLAsset(url: url)
    let duration = try await asset.load(.duration).seconds
    let videos = try await asset.loadTracks(withMediaType: .video)
    guard let video = videos.first, duration.isFinite, duration > 0 else { throw StudioError("We can’t find that clip, or it’s damaged.") }
    let size = try await video.load(.naturalSize); let transform = try await video.load(.preferredTransform)
    let rect = CGRect(origin: .zero, size: size).applying(transform)
    let playable = try await asset.load(.isPlayable)
    guard playable else { throw StudioError("This clip cannot be played.") }
    return ["duration": duration, "width": Int(abs(rect.width).rounded()), "height": Int(abs(rect.height).rounded()), "hasAudio": !(try await asset.loadTracks(withMediaType: .audio)).isEmpty]
  }

  private static func captionImage(_ text: String, upper: Bool = false, position: String = "bottom", style: String = "clean", activeWordIndex: Int? = nil) throws -> CIImage {
    guard let ctx = CGContext(data: nil, width: 940, height: 380, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { throw StudioError("Cannot prepare captions.") }
    // Bottom captions sit above the buttons and text TikTok and Instagram draw over a video.
    let y: CGFloat = upper || position == "top" ? 1390 : position == "middle" ? 770 : 270
    ctx.clear(CGRect(x: 0, y: 0, width: 940, height: 380))
    let display = style == "bold_pop" ? text.uppercased() : text
    if style == "pill_dark" {
      let pill = UIBezierPath(roundedRect: CGRect(x: 24, y: 40, width: 892, height: 300), cornerRadius: 36)
      ctx.setFillColor(CGColor(red: 0.08, green: 0.08, blue: 0.07, alpha: 0.78))
      ctx.addPath(pill.cgPath); ctx.fillPath()
    } else if style == "pill_white" {
      let pill = UIBezierPath(roundedRect: CGRect(x: 24, y: 40, width: 892, height: 300), cornerRadius: 36)
      ctx.setShadow(offset: CGSize(width: 0, height: -4), blur: 18, color: CGColor(red: 0, green: 0, blue: 0, alpha: 0.22))
      ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.96))
      ctx.addPath(pill.cgPath); ctx.fillPath()
      ctx.setShadow(offset: .zero, blur: 0, color: nil)
    }
    let center = NSMutableParagraphStyle(); center.alignment = .center
    let baseColor = style == "pill_white"
      ? CGColor(red: 0.08, green: 0.08, blue: 0.07, alpha: 1)
      : CGColor(red: 1, green: 0.992, blue: 0.984, alpha: 1)
    let highlightColor: CGColor = style == "highlight_pink"
      ? CGColor(red: 1.0, green: 0.431, blue: 0.659, alpha: 1)
      : CGColor(red: 1.0, green: 0.847, blue: 0.231, alpha: 1)
    let words = display.split(whereSeparator: { $0.isWhitespace }).map(String.init)
    var fitted: CTFrame?
    for size in stride(from: CGFloat(style == "bold_pop" ? 88 : 84), through: 36, by: -8) {
      let attr = NSMutableAttributedString(string: display, attributes: [
        .font: UIFont.systemFont(ofSize: size, weight: style == "bold_pop" ? .black : .heavy),
        .paragraphStyle: center,
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): baseColor,
      ])
      if let activeIdx = activeWordIndex, activeIdx >= 0, activeIdx < words.count,
         style == "highlight_yellow" || style == "highlight_pink" || style == "bold_pop" {
        var searchFrom = display.startIndex
        for (idx, word) in words.enumerated() {
          if let range = display.range(of: word, range: searchFrom..<display.endIndex) {
            if idx == activeIdx {
              let nsRange = NSRange(range, in: display)
              attr.addAttribute(NSAttributedString.Key(kCTForegroundColorAttributeName as String), value: highlightColor, range: nsRange)
              break
            }
            searchFrom = range.upperBound
          }
        }
      }
      let framesetter = CTFramesetterCreateWithAttributedString(attr)
      let frame = CTFramesetterCreateFrame(framesetter, CFRangeMake(0, display.utf16.count), CGPath(rect: CGRect(x: 32, y: 20, width: 876, height: 340), transform: nil), nil)
      if CTFrameGetVisibleStringRange(frame).length == display.utf16.count { fitted = frame; break }
    }
    guard let frame = fitted else { throw StudioError("That caption is too long to fit. Shorten it and try again.") }
    if style == "pill_white" {
      // Crisp black ink on solid white pill — no outline needed.
      ctx.setTextDrawingMode(.fill); CTFrameDraw(frame, ctx)
    } else {
      // A dark outline behind the fill, then a soft shadow, keeps the words readable on any footage.
      ctx.setShadow(offset: CGSize(width: 0, height: -3), blur: 14, color: CGColor(red: 0.08, green: 0.08, blue: 0.07, alpha: 0.75))
      ctx.setLineJoin(.round); ctx.setLineWidth(style == "bold_pop" ? 13 : 10); ctx.setStrokeColor(CGColor(red: 0.08, green: 0.08, blue: 0.07, alpha: 1))
      ctx.setTextDrawingMode(.stroke); CTFrameDraw(frame, ctx)
      ctx.setShadow(offset: .zero, blur: 0, color: nil)
      ctx.setTextDrawingMode(.fill); CTFrameDraw(frame, ctx)
    }
    guard let image = ctx.makeImage() else { throw StudioError("Cannot render captions.") }
    return CIImage(cgImage: image).transformed(by: CGAffineTransform(translationX: 70, y: y))
  }

  private static func captionFrames(_ text: String, start: Double, end: Double, position: String, style: String) throws -> [(Double, Double, CIImage)] {
    let animated = style == "highlight_yellow" || style == "highlight_pink" || style == "bold_pop"
    let words = text.split(whereSeparator: { $0.isWhitespace })
    guard animated, words.count > 1, end > start else {
      return [(start, end, try captionImage(text, position: position, style: style))]
    }
    let step = (end - start) / Double(words.count)
    return try (0..<words.count).map { idx in
      let a = start + Double(idx) * step
      let b = idx == words.count - 1 ? end : start + Double(idx + 1) * step
      return (a, b, try captionImage(text, position: position, style: style, activeWordIndex: idx))
    }
  }

  /// Decodes local GIF/PNG/JPEG reaction overlays via ImageIO with frame delays, clamped inside 1080×1920.
  private static func reactionFrames(url: URL, start: Double, end: Double, x: Double, y: Double, widthFraction: Double) -> [(Double, Double, CIImage)] {
    guard end > start, let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return [] }
    let count = CGImageSourceGetCount(source)
    guard count > 0 else { return [] }
    var decoded: [(Double, CIImage)] = []
    decoded.reserveCapacity(min(count, 120))
    for idx in 0..<min(count, 120) {
      guard let cg = CGImageSourceCreateImageAtIndex(source, idx, nil) else { continue }
      let props = CGImageSourceCopyPropertiesAtIndex(source, idx, nil) as? [CFString: Any]
      let gifProps = props?[kCGImagePropertyGIFDictionary] as? [CFString: Any]
      let delay = (gifProps?[kCGImagePropertyGIFUnclampedDelayTime] as? Double)
        ?? (gifProps?[kCGImagePropertyGIFDelayTime] as? Double)
        ?? 0.1
      let safeDelay = max(0.04, min(delay, 2.0))
      let img = CIImage(cgImage: cg)
      let targetW = max(108.0, min(972.0, 1080.0 * widthFraction))
      let scale = targetW / max(1.0, img.extent.width)
      let scaledH = img.extent.height * scale
      let tx = max(0.0, min(1080.0 - targetW, x * 1080.0 - targetW / 2.0))
      let ty = max(0.0, min(1920.0 - scaledH, y * 1920.0 - scaledH / 2.0))
      let positioned = img.transformed(by: CGAffineTransform(scaleX: scale, y: scale)).transformed(by: CGAffineTransform(translationX: tx, y: ty))
      decoded.append((safeDelay, positioned))
    }
    guard !decoded.isEmpty else { return [] }
    var windows: [(Double, Double, CIImage)] = []
    var t = start
    var frameIdx = 0
    while t < end - 0.001 && windows.count < 300 {
      let (delay, image) = decoded[frameIdx % decoded.count]
      let next = min(end, t + delay)
      windows.append((t, next, image))
      t = next
      frameIdx += 1
    }
    return windows
  }
  private static func render(_ asset: AVAsset, _ composition: AVVideoComposition, _ destination: URL, _ type: AVFileType, _ id: String, _ epoch: Int, audioMix: AVAudioMix? = nil) async throws {
    guard lock.withLock({ cancellationEpoch == epoch }) else { throw StudioError("Stopped. Your clips are safe.") }
    guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetHighestQuality) else { throw StudioError("We couldn’t make the video on this iPhone. Your clips are safe.") }
    session.audioMix = audioMix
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
    let audioSettings = try StudioAudio.validate(p["audioMix"], store: store, owner: owner, project: projectID)
    let shots = p["shots"] as! [StudioJSON]; let takes = p["takes"] as! [StudioJSON]
    var clips: [StudioJSON] = []
    for shot in shots {
      guard let selected = shot["selectedTakeId"] as? String, let take = takes.first(where: { $0["id"] as? String == selected && $0["shotId"] as? String == shot["id"] as? String && $0["state"] as? String == "ready" }),
            let file = take["file"] as? String else { throw StudioError("Every line needs a take first.") }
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
      let effects = try StudioAnalysis.renderSettings((shot["renderEdits"] as? StudioJSON)?[selected])
      let kept = try StudioAnalysis.keep(start, end, effects["removedRanges"] as! [[Double]])
      for interval in kept {
      for (a, b) in try StudioSpeech.ranges(interval.0, interval.1, cues, remove: speech?["removePauses"] as? Bool == true) {
        clips.append(["effects": effects, "overlayText": overlay, "shotId": shot["id"]!, "takeId": selected, "file": file, "start": a, "end": b, "caption": captionsEnabled ? "" : caption, "speechCues": captionsEnabled ? cues : [], "kind": take["kind"] ?? "camera"])
      }
    }
    }
    let total = clips.reduce(0) { $0 + ($1["end"] as! Double) - ($1["start"] as! Double) }
    guard total > 0, total <= 600 else { throw StudioError("Videos can be up to 10 minutes long.") }
    try store.space(Int64(total * 4_000_000) + 64 * 1024 * 1024)
    let exportID = UUID().uuidString
    let relative = "exports/\(exportID).mp4"; let destination = try store.mediaURL(owner, projectID, relative)
    try store.prepare(destination.deletingLastPathComponent())
    let recipe: StudioJSON = ["includeText": includeText, "version": 1, "id": exportID, "ownerId": owner, "projectId": projectID, "scriptId": (p["script"] as! StudioJSON)["id"]!, "projectRevision": p["revision"]!, "audioMix": audioSettings, "clips": clips, "editingDecisions": p["editHistory"] ?? [], "captionTiming": "source-relative reviewed speech cues when enabled; otherwise manual whole-shot", "overlayTiming": "manual whole-shot upper overlay; filming directions are not rendered", "render": ["width": 1080, "height": 1920, "fps": 30]]
    try JSONSerialization.data(withJSONObject: recipe, options: [.sortedKeys]).write(to: try store.mediaURL(owner, projectID, "exports/\(exportID).json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    var exports = p["exports"] as? [StudioJSON] ?? []
    exports.append(["id": exportID, "file": relative, "status": "running", "recipeRevision": p["revision"]!]); p["exports"] = exports
    p["workflow"] = ["version": 1, "stage": "export", "updatedAt": ISO8601DateFormatter().string(from: Date())]
    p = try store.save(owner, p, expected: p["revision"] as! Int)
    store.setExportLive(exportID, true)
    defer { store.setExportLive(exportID, false); _ = lock.withLock { sessions.removeValue(forKey: exportID) } }
    do {
      let composition = AVMutableComposition()
      guard let video = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid), let audio = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw StudioError("Cannot initialize video composition.") }
      var hasSourceAudio = false
      var cursor = CMTime.zero; var instructions: [AVMutableVideoCompositionInstruction] = []
      var captions: [(Double, Double, CIImage)] = []
      var processedAudio: [String: URL] = [:]
      for clip in clips {
        try store.check(owner)
        let asset = AVURLAsset(url: try store.mediaURL(owner, projectID, clip["file"] as! String))
        guard let sourceVideo = try await asset.loadTracks(withMediaType: .video).first else { throw StudioError("A selected clip has no video track. Choose another take.") }
        let effects = clip["effects"] as! StudioJSON
        var audioAsset = asset
        let gain = effects["gain"] as! Double, gate = effects["noiseGateDB"] as? Double
        let voiceEnhance = (effects["voiceEnhance"] as? Bool) == true
        if gain != 1 || gate != nil || voiceEnhance, !(try await asset.loadTracks(withMediaType: .audio)).isEmpty {
          // Lines picked from one recording share a file; process it once per setting.
          let key = "\(clip["file"] as! String)|\(gain)|\(gate ?? 0)|\(voiceEnhance ? 1 : 0)"
          if processedAudio[key] == nil {
            let url = try store.mediaURL(owner, projectID, "exports/\(UUID().uuidString).wav")
            processedAudio[key] = try await StudioAudioRender.process(try store.mediaURL(owner, projectID, clip["file"] as! String), destination: url, gain: gain, gateDB: gate, voiceEnhance: voiceEnhance, store: store, owner: owner)
          }
          audioAsset = AVURLAsset(url: processedAudio[key]!)
        }
        let start = CMTime(seconds: clip["start"] as! Double, preferredTimescale: 600)
        let duration = CMTime(seconds: (clip["end"] as! Double) - (clip["start"] as! Double), preferredTimescale: 600)
        let range = CMTimeRange(start: start, duration: duration)
        try video.insertTimeRange(range, of: sourceVideo, at: cursor)
        if let sourceAudio = try await audioAsset.loadTracks(withMediaType: .audio).first {
          hasSourceAudio = true
          let audioRange = CMTimeRangeGetIntersection(range, otherRange: try await sourceAudio.load(.timeRange))
          if audioRange.duration > .zero { try audio.insertTimeRange(audioRange, of: sourceAudio, at: cursor + audioRange.start - start) }
        }
        let size = try await sourceVideo.load(.naturalSize); let preferred = try await sourceVideo.load(.preferredTransform)
        let bounds = CGRect(origin: .zero, size: size).applying(preferred)
        let baseScale = (effects["framing"] as? String == "fit" ? min(1080 / abs(bounds.width), 1920 / abs(bounds.height)) : max(1080 / abs(bounds.width), 1920 / abs(bounds.height))) * (effects["zoom"] as! Double)
        let makeTransform: (Double) -> CGAffineTransform = { multiplier in
          let s = baseScale * multiplier
          return preferred.concatenating(CGAffineTransform(translationX: -bounds.minX, y: -bounds.minY)).concatenating(CGAffineTransform(scaleX: s, y: s)).concatenating(CGAffineTransform(translationX: (1080 - abs(bounds.width) * s) / 2, y: (1920 - abs(bounds.height) * s) / 2))
        }
        let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: video)
        if (effects["autoZoom"] as? Bool) == true && duration.seconds >= 3.2 {
          var offset = 0.0
          var stepIndex = 0
          while offset < duration.seconds - 0.01 {
            let mult = stepIndex % 2 == 1 ? 1.09 : 1.0
            layer.setTransform(makeTransform(mult), at: cursor + CMTime(seconds: offset, preferredTimescale: 600))
            offset += 3.2
            stepIndex += 1
          }
        } else {
          layer.setTransform(makeTransform(1.0), at: cursor)
        }
        let fade = min(effects["fadeSeconds"] as! Double, duration.seconds / 4)
        if fade > 0 {
          layer.setOpacityRamp(fromStartOpacity: 0, toEndOpacity: 1, timeRange: CMTimeRange(start: cursor, duration: CMTime(seconds: fade, preferredTimescale: 600)))
          layer.setOpacityRamp(fromStartOpacity: 1, toEndOpacity: 0, timeRange: CMTimeRange(start: cursor + duration - CMTime(seconds: fade, preferredTimescale: 600), duration: CMTime(seconds: fade, preferredTimescale: 600)))
        }
        let instruction = AVMutableVideoCompositionInstruction(); instruction.backgroundColor = UIColor.black.cgColor; instruction.timeRange = CMTimeRange(start: cursor, duration: duration); instruction.layerInstructions = [layer]; instructions.append(instruction)
        if let reactionOverlays = effects["reactionOverlays"] as? [StudioJSON] {
          for item in reactionOverlays {
            guard let file = item["file"] as? String,
                  let rStart = (item["start"] as? NSNumber)?.doubleValue,
                  let rEnd = (item["end"] as? NSNumber)?.doubleValue,
                  let rx = (item["x"] as? NSNumber)?.doubleValue,
                  let ry = (item["y"] as? NSNumber)?.doubleValue,
                  let rw = (item["width"] as? NSNumber)?.doubleValue,
                  let url = try? store.mediaURL(owner, projectID, file) else { continue }
            let clipA = clip["start"] as! Double, clipB = clip["end"] as! Double
            let winA = max(clipA, rStart), winB = min(clipB, rEnd)
            if winB > winA {
              captions.append(contentsOf: reactionFrames(url: url, start: cursor.seconds + winA - clipA, end: cursor.seconds + winB - clipA, x: rx, y: ry, widthFraction: rw))
            }
          }
        }
        let captionStyle = (effects["captionStyle"] as? String) ?? "clean"
        let caption = clip["caption"] as! String
        if !caption.isEmpty {
          captions.append((cursor.seconds, cursor.seconds + duration.seconds, try captionImage(caption, position: effects["captionPosition"] as! String, style: captionStyle)))
        }
        for cue in clip["speechCues"] as? [StudioJSON] ?? [] {
          let a = max(clip["start"] as! Double, cue["start"] as! Double), b = min(clip["end"] as! Double, cue["end"] as! Double)
          if b > a {
            let winStart = cursor.seconds + a - (clip["start"] as! Double)
            let winEnd = cursor.seconds + b - (clip["start"] as! Double)
            captions.append(contentsOf: try captionFrames(cue["text"] as! String, start: winStart, end: winEnd, position: effects["captionPosition"] as! String, style: captionStyle))
          }
        }
        let overlay = clip["overlayText"] as! String
        if !overlay.isEmpty {
          captions.append((cursor.seconds, cursor.seconds + duration.seconds, try captionImage(overlay, upper: true)))
        }
        cursor = cursor + duration
      }
      let mix = AVMutableAudioMix()
      let originalParameters = AVMutableAudioMixInputParameters(track: audio)
      originalParameters.setVolume((audioSettings["originalVolume"] as? NSNumber)?.floatValue ?? 1, at: .zero)
      var audioParameters = [originalParameters]
      if let soundtrack = audioSettings["track"] as? StudioJSON {
        let source = AVURLAsset(url: try store.mediaURL(owner, projectID, soundtrack["file"] as! String))
        guard let sourceTrack = try await source.loadTracks(withMediaType: .audio).first,
              let music = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw StudioError("Imported audio is unavailable. Remove it or choose another file.") }
        let start = soundtrack["trimStart"] as! Double
        let length = min(total, (soundtrack["trimEnd"] as! Double) - start)
        let actualDuration = try await source.load(.duration).seconds
        guard actualDuration.isFinite, start + length <= actualDuration + 0.001 else { throw StudioError("Audio trim is outside the source file.") }
        try music.insertTimeRange(CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), duration: CMTime(seconds: length, preferredTimescale: 600)), of: sourceTrack, at: .zero)
        let parameters = AVMutableAudioMixInputParameters(track: music)
        parameters.setVolume(Float(soundtrack["volume"] as! Double), at: .zero)
        audioParameters.append(parameters)
      }
      mix.inputParameters = audioParameters
      let videoComposition = AVMutableVideoComposition(); videoComposition.instructions = instructions; videoComposition.renderSize = CGSize(width: 1080, height: 1920); videoComposition.frameDuration = CMTime(value: 1, timescale: 30)

      // Normalize first; apply rasterized text through Core Image, avoiding the
      // Core Animation export renderer (which crashed in the headless simulator).
      let normalized = captions.isEmpty ? destination : try store.mediaURL(owner, projectID, "exports/\(exportID).mov")
      try await render(composition, videoComposition, normalized, captions.isEmpty ? .mp4 : .mov, exportID, epoch, audioMix: p["audioMix"] == nil ? nil : mix)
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
      guard abs((info["duration"] as! Double) - total) <= 0.2, info["width"] as? Int == 1080, info["height"] as? Int == 1920, (info["hasAudio"] as? Bool == true || !hasSourceAudio && (audioSettings["track"] == nil || audioSettings["track"] is NSNull)) else { throw StudioError("That video didn’t come out right. Try again. Your clips are safe.") }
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
    let result = try await recognize(store, owner, url: url, duration: duration)
    var next = project, updated = takes
    let index = updated.firstIndex { $0["id"] as? String == takeID }!
    updated[index]["speech"] = ["engine": "apple_on_device", "locale": "en-US", "cues": result, "createdAt": ISO8601DateFormatter().string(from: Date())]
    next["takes"] = updated
    return try store.save(owner, next, expected: project["revision"] as! Int)
  }
  static func snapshot() -> Int { lock.withLock { epoch } }
  static func checkpoint(_ store: StudioStore, _ owner: String, _ started: Int) throws {
    try store.check(owner)
    guard lock.withLock({ epoch == started }) else { throw StudioError("Stopped. Your recording is safe.") }
  }
  /// Asks for permission if needed and returns an on-device recognizer.
  static func readyRecognizer(_ store: StudioStore, _ owner: String) async throws -> SFSpeechRecognizer {
    let auth = await withCheckedContinuation { (c: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
    try store.check(owner)
    // The system permission sheet briefly makes the app inactive. Wait for its
    // dismissal, then fence this recognition task (not the permission prompt).
    for _ in 0..<20 {
      if await MainActor.run(body: { UIApplication.shared.applicationState == .active }) { break }
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    guard await MainActor.run(body: { UIApplication.shared.applicationState == .active }) else { throw StudioError("Open lynxr again and retry. Your clip is safe.") }
    guard auth == .authorized else { throw StudioError("Allow Speech Recognition in Settings so lynxr can hear your lines. Your clip is safe.") }
    guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US")), recognizer.isAvailable, recognizer.supportsOnDeviceRecognition else { throw StudioError("On-device English speech recognition is unavailable on this iPhone. Your clip is safe and was not uploaded.") }
    return recognizer
  }
  static func recognize(_ store: StudioStore, _ owner: String, url: URL, duration: Double) async throws -> [StudioJSON] {
    guard duration.isFinite, duration > 0, duration <= 60.1 else { throw StudioError("Record a clip up to 60 seconds for on-device recognition.") }
    let recognizer = try await readyRecognizer(store, owner)
    let words: [(String, Double, Double)]
    do { words = try await run(SFSpeechURLRecognitionRequest(url: url), recognizer: recognizer, timeout: 120, started: snapshot()) }
    catch is NoSpeech { throw StudioError("No speech was recognized. Existing captions are retained.") }
    try store.check(owner)
    let cues = StudioCaptionWords.group(words.map { StudioCaptionWords.Word(start: $0.1, end: $0.1 + $0.2, text: $0.0) }, duration: duration)
    guard !cues.isEmpty else { throw StudioError("No speech was recognized. Existing captions are retained.") }
    return try StudioSpeech.cues(cues, duration: duration)
  }
  struct NoSpeech: Error {}
  /// One recognition request: each word with its start and length in seconds.
  static func run(_ request: SFSpeechRecognitionRequest, recognizer: SFSpeechRecognizer, timeout: Double, started: Int) async throws -> [(String, Double, Double)] {
    try await withCheckedThrowingContinuation { continuation in
      let operation = Recognition(recognizer, continuation)
      let active = lock.withLock { () -> Bool in
        guard epoch == started else { return false }
        operations[operation.id] = operation; return true
      }
      if active { operation.start(request, timeout: timeout) }
      else { operation.finish(.failure(StudioError("That got cut off. Open lynxr again to retry."))) }
    }
  }
  private final class Recognition {
    let id = UUID(), recognizer: SFSpeechRecognizer
    let lock = NSLock()
    var continuation: CheckedContinuation<[(String, Double, Double)], Error>?
    var task: SFSpeechRecognitionTask?
    var timeout: DispatchWorkItem?
    init(_ recognizer: SFSpeechRecognizer, _ continuation: CheckedContinuation<[(String, Double, Double)], Error>) {
      self.recognizer = recognizer; self.continuation = continuation
    }
    func start(_ request: SFSpeechRecognitionRequest, timeout seconds: Double) {
      request.requiresOnDeviceRecognition = true; request.shouldReportPartialResults = false; request.taskHint = .dictation
      let deadline = DispatchWorkItem { self.finish(.failure(StudioError("Transcription timed out. Your clip and previous captions are retained."))) }
      timeout = deadline; DispatchQueue.global().asyncAfter(deadline: .now() + seconds, execute: deadline)
      task = recognizer.recognitionTask(with: request) { result, error in
        if let result = result, result.isFinal {
          self.finish(.success(result.bestTranscription.segments.map { ($0.substring, $0.timestamp, $0.duration) }))
        } else if let error = error as NSError? {
          // 1110 is Apple's "no speech detected".
          self.finish(.failure(error.code == 1110 ? NoSpeech() : StudioError("On-device transcription failed. Your clip and previous captions are retained; try again or use manual captions.")))
        }
      }
      // Cancellation can race initial task creation.
      if lock.withLock({ continuation == nil }) { task?.cancel() }
    }
    func finish(_ result: Result<[(String, Double, Double)], Error>) {
      let callback = lock.withLock { let value = continuation; continuation = nil; return value }
      guard let callback = callback else { return }
      timeout?.cancel(); timeout = nil; task?.cancel(); task = nil
      _ = StudioSpeech.lock.withLock { StudioSpeech.operations.removeValue(forKey: id) }
      callback.resume(with: result)
    }
  }
}

// Optional local soundtrack; separate from platform-licensed music discovery.
enum StudioAudio {
  static func validate(_ raw: Any?, store: StudioStore, owner: String, project: String) throws -> StudioJSON {
    guard let raw = raw, !(raw is NSNull) else { return ["originalVolume": 1.0] }
    guard let mix = raw as? StudioJSON, let original = mix["originalVolume"] as? NSNumber,
          original.doubleValue.isFinite, (0...1).contains(original.doubleValue) else { throw StudioError("Original audio volume must be between 0 and 100 percent.") }
    if let item = mix["track"], !(item is NSNull) {
      guard let track = item as? StudioJSON, track["kind"] as? String == "imported",
            let file = track["file"] as? String, file.hasPrefix("media/"),
            let duration = track["duration"] as? Double, duration.isFinite, duration > 0, duration <= 600,
            let start = track["trimStart"] as? Double, let end = track["trimEnd"] as? Double,
            start.isFinite, end.isFinite, start >= 0, end <= duration, end - start >= 0.1,
            let volume = track["volume"] as? Double, volume.isFinite, (0...1).contains(volume),
            let waveform = track["waveform"] as? [Double], waveform.count == 64,
            waveform.allSatisfy({ $0.isFinite && (0...1).contains($0) }),
            let acknowledgement = track["usageAcknowledgedAt"] as? String,
            ISO8601DateFormatter().date(from: acknowledgement) != nil else { throw StudioError("Audio settings are invalid. The original file is retained.") }
      _ = try store.mediaURL(owner, project, file)
    }
    return mix
  }
  static func inspect(_ source: URL, store: StudioStore, owner: String) async throws -> (Double, [Double]) {
    let asset = AVURLAsset(url: source)
    let duration = try await asset.load(.duration).seconds
    guard duration.isFinite, duration >= 0.1, duration <= 600,
          let track = try await asset.loadTracks(withMediaType: .audio).first else { throw StudioError("Choose playable audio between 0.1 seconds and 10 minutes.") }
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false, AVSampleRateKey: 8000, AVNumberOfChannelsKey: 1])
    guard reader.canAdd(output) else { throw StudioError("This audio format cannot be decoded on this device.") }
    reader.add(output); defer { reader.cancelReading() }
    guard reader.startReading() else { throw StudioError("This audio could not be opened.") }
    var peaks = [Double](repeating: 0, count: 64)
    while let sample = output.copyNextSampleBuffer() {
      try store.check(owner)
      guard let block = CMSampleBufferGetDataBuffer(sample) else { continue }
      var length = 0; var pointer: UnsafeMutablePointer<Int8>?
      guard CMBlockBufferGetDataPointer(block, atOffset: 0, lengthAtOffsetOut: nil, totalLengthOut: &length, dataPointerOut: &pointer) == kCMBlockBufferNoErr, let pointer = pointer else { throw StudioError("Audio samples could not be read.") }
      let start = CMSampleBufferGetPresentationTimeStamp(sample).seconds
      guard start.isFinite, start >= -1, start <= duration + 1 else { throw StudioError("Audio sample timing is invalid.") }
      let values = UnsafeRawPointer(pointer).assumingMemoryBound(to: Float.self)
      for i in 0..<(length / MemoryLayout<Float>.size) {
        let position = max(0, min(63, Int((start + Double(i) / 8000) / duration * 64)))
        let amplitude = Double(abs(values[i]))
        if amplitude.isFinite { peaks[position] = max(peaks[position], min(1, amplitude)) }
      }
    }
    guard reader.status == .completed else { throw StudioError("Audio decoding did not finish. Choose another file.") }
    try store.check(owner)
    return (duration, peaks)
  }
  static func importTrack(_ store: StudioStore, _ owner: String, _ project: String, source: URL, expected: Int, agreed: Bool) async throws -> StudioJSON {
    guard agreed else { throw StudioError("Confirm permission to use this audio first.") }
    var p = try store.load(owner, project)
    guard p["revision"] as? Int == expected else { throw StudioError("Project changed. Reload before importing audio.") }
    guard p["recording"] == nil || p["recording"] is NSNull else { throw StudioError("Stop recording before importing audio.") }
    let ext = source.pathExtension.lowercased()
    guard source.isFileURL, ["mp3", "m4a", "wav", "aac", "aiff", "flac"].contains(ext) else { throw StudioError("Choose a supported audio file: MP3, M4A, WAV, AAC, AIFF or FLAC.") }
    let access = source.startAccessingSecurityScopedResource(); defer { if access { source.stopAccessingSecurityScopedResource() } }
    let attributes = try FileManager.default.attributesOfItem(atPath: source.path)
    guard attributes[.type] as? FileAttributeType == .typeRegular, let size = attributes[.size] as? NSNumber, size.int64Value > 0, size.int64Value <= 64 * 1024 * 1024 else { throw StudioError("Choose an audio file smaller than 64 MB.") }
    try store.space(size.int64Value + 64 * 1024 * 1024)
    let file = "media/\(UUID().uuidString).\(ext)"
    let destination = try store.mediaURL(owner, project, file)
    try store.prepare(destination.deletingLastPathComponent())
    try FileManager.default.copyItem(at: source, to: destination)
    do {
      try FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: destination.path)
      let (duration, waveform) = try await inspect(destination, store: store, owner: owner)
      var mix = try validate(p["audioMix"], store: store, owner: owner, project: project)
      mix["track"] = ["kind": "imported", "file": file, "duration": duration, "trimStart": 0.0, "trimEnd": duration, "volume": 0.5, "waveform": waveform, "usageAcknowledgedAt": ISO8601DateFormatter().string(from: Date())] as StudioJSON
      p["audioMix"] = mix
      return try store.save(owner, p, expected: expected)
    } catch {
      // Only a newly allocated, uncommitted import can be removed on failure.
      try? FileManager.default.removeItem(at: destination)
      throw error
    }
  }
}
