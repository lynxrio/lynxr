import AVFoundation
import UIKit
import CoreImage
import CoreText

/// Native composition; no source upload, model, third-party encoder or network.
enum StudioMedia {
  private static let lock = NSLock()
  private static var sessions: [String: AVAssetExportSession] = [:]
  private static var cancellationEpoch = 0
  static func cancelAll() {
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
    guard let ctx = CGContext(data: nil, width: 1080, height: 1920, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { throw StudioError("Cannot prepare captions.") }
    let y: CGFloat = upper ? 1390 : 150
    ctx.setFillColor(CGColor(red: 0.08, green: 0.07, blue: 0.17, alpha: 0.82)); ctx.fill(CGRect(x: 70, y: y, width: 940, height: 380))
    let attrs: [NSAttributedString.Key: Any] = [NSAttributedString.Key(kCTFontAttributeName as String): CTFontCreateWithName("Helvetica-Bold" as CFString, 44, nil), NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(red: 0.99, green: 0.97, blue: 1, alpha: 1)]
    let framesetter = CTFramesetterCreateWithAttributedString(NSAttributedString(string: text, attributes: attrs))
    let frame = CTFramesetterCreateFrame(framesetter, CFRangeMake(0, text.utf16.count), CGPath(rect: CGRect(x: 90, y: y + 20, width: 900, height: 340), transform: nil), nil)
    let visible = CTFrameGetVisibleStringRange(frame)
    guard visible.length == text.utf16.count else { throw StudioError("Caption does not fit. Shorten this shot's text before exporting.") }
    CTFrameDraw(frame, ctx)
    guard let image = ctx.makeImage() else { throw StudioError("Cannot render captions.") }
    return CIImage(cgImage: image)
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
  static func export(_ store: StudioStore, _ owner: String, _ projectID: String) async throws -> StudioJSON {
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
      let caption = shot["captionEnabled"] as? Bool == true ? shot["caption"] as? String ?? "" : ""
      guard caption.utf16.count <= 280 else { throw StudioError("Shorten each manual caption to 280 characters or fewer.") }
      let overlay = shot["overlayText"] as? String ?? ""
      guard overlay.utf16.count <= 140 else { throw StudioError("Shorten each manual overlay to 140 characters or fewer.") }
      clips.append(["overlayText": overlay, "shotId": shot["id"]!, "takeId": selected, "file": file, "start": start, "end": end, "caption": caption, "kind": take["kind"] ?? "camera"])
    }
    let total = clips.reduce(0) { $0 + ($1["end"] as! Double) - ($1["start"] as! Double) }
    guard total > 0, total <= 600 else { throw StudioError("Export must be between 0 and 600 seconds.") }
    try store.space(Int64(total * 4_000_000) + 64 * 1024 * 1024)
    let exportID = UUID().uuidString
    let relative = "exports/\(exportID).mp4"; let destination = try store.mediaURL(owner, projectID, relative)
    try store.prepare(destination.deletingLastPathComponent())
    let recipe: StudioJSON = ["version": 1, "id": exportID, "ownerId": owner, "projectId": projectID, "scriptId": (p["script"] as! StudioJSON)["id"]!, "projectRevision": p["revision"]!, "clips": clips, "captionTiming": "manual whole-shot windows; not speech aligned", "overlayTiming": "manual whole-shot upper overlay; filming directions are not rendered", "render": ["width": 1080, "height": 1920, "fps": 30]]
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
      results[index].merge(info) { _, new in new }; results[index]["status"] = "done"; current["exports"] = results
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
