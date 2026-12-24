import AVFoundation
import Vision
import UIKit

/// Local signal measurements; no media, faces or transcripts are sent to a service.
enum StudioAnalysis {
  private static let lock = NSLock()
  private static var epoch = 0
  static func cancelAll() { lock.withLock { epoch += 1 } }
  static func snapshot() -> Int { lock.withLock { epoch } }
  static func checkpoint(_ store: StudioStore, _ owner: String, _ started: Int) throws {
    try store.check(owner)
    guard lock.withLock({ epoch == started }) else { throw StudioError("Processing interrupted. Originals and completed measurements are retained.") }
  }
  static func analyze(_ store: StudioStore, _ owner: String, _ project: String, _ takeID: String) async throws -> StudioJSON {
    let started = ProcessInfo.processInfo.systemUptime
    let epoch = snapshot()
    var p = try store.load(owner, project)
    guard p["recording"] == nil || p["recording"] is NSNull,
          var takes = p["takes"] as? [StudioJSON], let index = takes.firstIndex(where: { $0["id"] as? String == takeID && $0["state"] as? String == "ready" }), let file = takes[index]["file"] as? String else { throw StudioError("Stop recording and choose a playable take.") }
    let url = try store.mediaURL(owner, project, file), asset = AVURLAsset(url: url)
    let info = try await StudioMedia.inspect(url), duration = info["duration"] as! Double
    guard duration <= 600 else { throw StudioError("Local analysis supports takes up to ten minutes.") }
    var audio: Any = NSNull()
    if let track = try await asset.loadTracks(withMediaType: .audio).first {
      let reader = try AVAssetReader(asset: asset)
      let output = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey:kAudioFormatLinearPCM, AVLinearPCMBitDepthKey:32, AVLinearPCMIsFloatKey:true, AVLinearPCMIsBigEndianKey:false, AVLinearPCMIsNonInterleaved:false, AVSampleRateKey:8000, AVNumberOfChannelsKey:1])
      guard reader.canAdd(output) else { throw StudioError("This audio format cannot be analyzed.") }; reader.add(output)
      guard reader.startReading() else { throw StudioError("Cannot decode audio for analysis.") }; defer { reader.cancelReading() }
      let bins = Int(ceil(duration * 10)); var sums = [Double](repeating:0,count:bins), counts = [Int](repeating:0,count:bins)
      var peak = 0.0, total = 0.0, samples = 0, clipped = 0
      while let sample = output.copyNextSampleBuffer() {
        try checkpoint(store, owner, epoch)
        guard let block = CMSampleBufferGetDataBuffer(sample) else { throw StudioError("Cannot read audio samples.") }
        var length = 0; var pointer: UnsafeMutablePointer<Int8>?
        guard CMBlockBufferGetDataPointer(block, atOffset:0, lengthAtOffsetOut:nil,totalLengthOut:&length,dataPointerOut:&pointer) == kCMBlockBufferNoErr, let pointer = pointer else { throw StudioError("Cannot read audio samples.") }
        let start = CMSampleBufferGetPresentationTimeStamp(sample).seconds
        guard start.isFinite else { throw StudioError("Audio timing is invalid.") }
        let values = UnsafeRawPointer(pointer).assumingMemoryBound(to:Float.self)
        for i in 0..<(length/MemoryLayout<Float>.size) {
          let value = Double(values[i]); guard value.isFinite else { throw StudioError("Audio contains invalid samples.") }
          let time = start + Double(i)/8000; guard time >= 0, time < duration else { continue }
          let bin = min(bins-1,Int(time*10)); sums[bin] += value*value; counts[bin] += 1
          total += value*value; samples += 1; peak = max(peak,abs(value)); if abs(value) >= 0.999 { clipped += 1 }
        }
      }
      guard reader.status == .completed, samples > 0 else { throw StudioError("Audio analysis was interrupted. Originals retained.") }
      let windows: [StudioJSON] = (0..<bins).filter { counts[$0]>0 }.map { i in ["start":Double(i)/10,"end":min(duration,Double(i+1)/10),"rmsDB":10*log10(max(1e-12,sums[i]/Double(counts[i])))] }
      audio = ["rmsDB":10*log10(max(1e-12,total/Double(samples))),"peak":peak,"clippedFraction":Double(clipped)/Double(samples),"windows":windows] as StudioJSON
    }
    let generator = AVAssetImageGenerator(asset:asset); generator.appliesPreferredTrackTransform = true; generator.maximumSize = CGSize(width:480,height:480)
    var faces: [StudioJSON] = []; var faceAnalysis = "complete"
    for time in [min(0.25,duration/2),duration/2,max(0,duration-0.25)] {
      try checkpoint(store, owner, epoch)
      if let image = try? generator.copyCGImage(at:CMTime(seconds:time,preferredTimescale:600),actualTime:nil) {
        let request = VNDetectFaceRectanglesRequest()
        #if targetEnvironment(simulator)
        request.usesCPUOnly = true
        #endif
        do { try VNImageRequestHandler(cgImage:image).perform([request]) } catch { faceAnalysis = "unavailable"; continue }
        for face in request.results ?? [] { let r = face.boundingBox; faces.append(["time":time,"x":r.minX,"y":r.minY,"width":r.width,"height":r.height]) }
      }
    }
    try checkpoint(store, owner, epoch)
    takes[index]["analysis"] = ["version":1,"engine":"apple_local_signal_v1","measuredAt":ISO8601DateFormatter().string(from:Date()),"processingSeconds":ProcessInfo.processInfo.systemUptime-started,"inferenceCostUSD":0,"duration":duration,"audio":audio,"faces":faces,"faceAnalysis":faceAnalysis] as StudioJSON
    p["takes"] = takes
    return try store.save(owner,p,expected:p["revision"] as! Int)
  }
  static func renderSettings(_ raw: Any?) throws -> StudioJSON {
    guard let raw = raw else { return ["removedRanges":[],"zoom":1.0,"captionPosition":"bottom","framing":"fill","fadeSeconds":0.0,"gain":1.0,"noiseGateDB":NSNull()] }
    guard let r = raw as? StudioJSON, let zoom = r["zoom"] as? Double, zoom.isFinite, (1...1.3).contains(zoom), let gain = r["gain"] as? Double, gain.isFinite, (0...4).contains(gain), let fade = r["fadeSeconds"] as? Double, fade.isFinite, (0...0.3).contains(fade), ["top","middle","bottom"].contains(r["captionPosition"] as? String ?? ""),["fill","fit"].contains(r["framing"] as? String ?? ""), let ranges = r["removedRanges"] as? [[Double]], ranges.count<=500 else { throw StudioError("Review the selected take's editing instructions.") }
    if let gate = r["noiseGateDB"], !(gate is NSNull) { guard let db = gate as? Double, db.isFinite, (-80 ... -20).contains(db) else { throw StudioError("Invalid noise-reduction threshold.") } }
    if let style = r["captionStyle"], !(style is NSNull) {
      guard let s = style as? String, ["clean","highlight_yellow","highlight_pink","pill_dark","pill_white","bold_pop"].contains(s) else { throw StudioError("Invalid caption style preset.") }
    }
    if let autoZoom = r["autoZoom"], !(autoZoom is NSNull) {
      guard autoZoom is Bool else { throw StudioError("Invalid auto-zoom setting.") }
    }
    if let voiceEnhance = r["voiceEnhance"], !(voiceEnhance is NSNull) {
      guard voiceEnhance is Bool else { throw StudioError("Invalid voice clarity setting.") }
    }
    if let overlays = r["reactionOverlays"], !(overlays is NSNull) {
      guard let items = overlays as? [StudioJSON], items.count <= 20 else { throw StudioError("Invalid reaction overlays.") }
      for item in items {
        guard let file = item["file"] as? String, file.hasPrefix("media/"),
              let start = (item["start"] as? NSNumber)?.doubleValue, start.isFinite, start >= 0,
              let end = (item["end"] as? NSNumber)?.doubleValue, end.isFinite, end > start,
              let x = (item["x"] as? NSNumber)?.doubleValue, x.isFinite, (0...1).contains(x),
              let y = (item["y"] as? NSNumber)?.doubleValue, y.isFinite, (0...1).contains(y),
              let width = (item["width"] as? NSNumber)?.doubleValue, width.isFinite, (0.1...0.9).contains(width) else {
          throw StudioError("Invalid reaction overlay placement or timing.")
        }
      }
    }
    var previous = 0.0
    for range in ranges { guard range.count == 2, range.allSatisfy({$0.isFinite}),range[0]>=previous,range[1]>range[0] else { throw StudioError("Invalid cut timing.") }; previous=range[1] }
    return r
  }
  static func keep(_ start: Double, _ end: Double, _ removed: [[Double]]) throws -> [(Double,Double)] {
    var cursor=start, output:[(Double,Double)]=[]
    for r in removed { if r[1]<=start || r[0]>=end {continue}; if r[0]>cursor+0.001 {output.append((cursor,min(end,r[0])))}; cursor=max(cursor,r[1]) }
    if end>cursor+0.001 {output.append((cursor,end))}
    guard !output.isEmpty,output.allSatisfy({$0.1-$0.0>=0.1}) else { throw StudioError("Cuts leave no usable clip. Review editing instructions.") }
    return output
  }
}
