import AVFoundation
import CoreImage

/// What a source file holds. Files are never rewritten, so one look is enough.
struct StudioSource {
  let asset: AVURLAsset, video: AVAssetTrack?, audio: AVAssetTrack?
  let videoRange: CMTimeRange, audioRange: CMTimeRange, duration: Double
  let size: CGSize, turn: CGAffineTransform, videoKey: String, audioKey: String
}
actor StudioSources {
  private var known: [URL: StudioSource] = [:], formats: [CMFormatDescription] = []
  /// Clips share a track only when they were encoded exactly alike; two different recordings in one track can fail to decode.
  private func kind(_ all: [CMFormatDescription]) -> String {
    all.map { f in
      if let i = formats.firstIndex(where: { CMFormatDescriptionEqual($0, otherFormatDescription: f) }) { return "\(i)" }
      formats.append(f); return "\(formats.count - 1)"
    }.joined(separator: ",")
  }
  func open(_ url: URL) async throws -> StudioSource {
    if let source = known[url] { return source }
    guard FileManager.default.fileExists(atPath: url.path) else { throw StudioError("One of your clips is missing from this iPhone. Remove it or add it again.") }
    let sound = !["mov", "mp4"].contains(url.pathExtension.lowercased())
    let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: sound])
    do {
      let video = try await asset.loadTracks(withMediaType: .video).first, audio = try await asset.loadTracks(withMediaType: .audio).first
      let duration = try await asset.load(.duration).seconds
      var size = CGSize.zero, turn = CGAffineTransform.identity, videoRange = CMTimeRange.zero, audioRange = CMTimeRange.zero, videoKey = "", audioKey = ""
      if let video = video {
        (size, turn, videoRange) = try await video.load(.naturalSize, .preferredTransform, .timeRange)
        videoKey = kind(try await video.load(.formatDescriptions))
      }
      if let audio = audio {
        audioRange = try await audio.load(.timeRange)
        audioKey = try await audio.load(.formatDescriptions).map { f in f.audioStreamBasicDescription.map { "\($0.mFormatID)-\($0.mSampleRate)-\($0.mChannelsPerFrame)" } ?? "" }.joined()
      }
      guard duration.isFinite, duration > 0, video != nil || audio != nil else { throw StudioError("") }
      let source = StudioSource(asset: asset, video: video, audio: audio, videoRange: videoRange, audioRange: audioRange, duration: duration, size: size, turn: turn, videoKey: videoKey, audioKey: audioKey)
      known[url] = source
      return source
    } catch { throw StudioError("One of your clips is damaged or can’t be read. Remove it or add it again.") }
  }
}

/// The clips laid end to end, with everything that depends on where media sits. How it looks and how loud it is comes from `look` and `mix`,
/// so changing a filter or a volume never rebuilds this. The preview and the finished video share all of it.
final class StudioCut {
  struct Picture { let track: CMPersistentTrackID, size: CGSize, turn: CGAffineTransform }
  static let scale: CMTimeScale = 6000
  static func time(_ seconds: Double) -> CMTime { CMTime(seconds: seconds, preferredTimescale: scale) }

  let composition = AVMutableComposition()
  private(set) var clips: [Picture] = [], overlays: [Picture?] = []
  private var clipSound: [CMPersistentTrackID?] = [], overlaySound: [CMPersistentTrackID?] = [], sounds: [CMPersistentTrackID?] = []
  private var lanes: [(track: AVMutableCompositionTrack, key: String, end: CMTime)] = []
  var hasSound: Bool { !composition.tracks(withMediaType: .audio).isEmpty }

  /// Everything a rebuild depends on.
  static func shape(_ plan: StudioPlan, copies: [StudioCopies.Kind: URL]) -> [String] {
    plan.clips.map { "c|\($0.file)|\($0.start)|\($0.end)|\($0.speed)|\($0.copy.map { copies[$0]?.path ?? "waiting \($0.quick)" } ?? "")" }
      + plan.overlays.map { "o|\($0.file)|\($0.at)|\($0.start)|\($0.end)" } + plan.sounds.map { "s|\($0.file)|\($0.at)|\($0.start)|\($0.end)" }
  }
  /// Tracks are shared by media of the same kind that never plays at the same time, so there are only as many decoders as needed.
  private func lane(_ type: AVMediaType, _ key: String, _ from: CMTime, _ to: CMTime) throws -> AVMutableCompositionTrack {
    let key = type.rawValue + key
    if let i = lanes.firstIndex(where: { $0.key == key && $0.end <= from }) { lanes[i].end = to; return lanes[i].track }
    guard let track = composition.addMutableTrack(withMediaType: type, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw StudioError("This video couldn’t be put together. Try again. Your clips are safe.") }
    lanes.append((track, key, to))
    return track
  }
  /// Puts source seconds a...b at a place on the timeline, stretched to `length`.
  private func lay(_ source: AVAssetTrack, _ have: CMTimeRange, _ a: Double, _ b: Double, _ at: CMTime, _ length: CMTime, on track: AVMutableCompositionTrack, picture: Bool) throws {
    let want = CMTimeRange(start: Self.time(a), end: Self.time(b)), found = want.intersection(have), ratio = length.seconds / (b - a)
    func put(_ range: CMTimeRange, _ start: CMTime, _ time: CMTime) throws {
      guard range.duration > .zero, time > .zero else { return }
      // Rounding alone must not count as a speed change: that would send normal sound through the pitch keeper.
      if abs((range.duration - time).seconds) < 0.001 { return try track.insertTimeRange(CMTimeRange(start: range.start, duration: time), of: source, at: start) }
      try track.insertTimeRange(range, of: source, at: start)
      track.scaleTimeRange(CMTimeRange(start: start, duration: range.duration), toDuration: time)
    }
    if !picture {
      guard found.duration > .zero else { return }
      let start = at + Self.time((found.start - want.start).seconds * ratio)
      return try put(found, start, CMTimeMinimum(at + length - start, Self.time(found.duration.seconds * ratio)))
    }
    // Sound often runs a few frames past the picture. A sliver is stretched over; anything longer holds the last frame.
    let frame = CMTimeMinimum(have.duration, CMTime(value: 200, timescale: Self.scale)), last = CMTimeRange(start: have.end - frame, duration: frame)
    guard found.duration > .zero else { return try put(last, at, length) }
    let short = (want.end - found.end).seconds
    if short <= 0.1 { return try put(found, at, length) }
    let split = Self.time((found.end - want.start).seconds * ratio)
    try put(found, at, split); try put(last, at + split, length - split)
  }
  static func build(_ plan: StudioPlan, _ sources: StudioSources, copies: [StudioCopies.Kind: URL] = [:], locate: (String) throws -> URL) async throws -> StudioCut {
    let cut = StudioCut()
    func fits(_ start: Double, _ end: Double, _ source: StudioSource, _ what: String) throws {
      guard start < source.duration, end <= source.duration + 0.1 else { throw StudioError("\(what) runs past the end of its file. Trim it and try again.") }
    }
    for (i, clip) in plan.clips.enumerated() {
      let source = try await sources.open(try locate(clip.file))
      guard let video = source.video else { throw StudioError("One of your clips has no picture. Remove it or add it again.") }
      try fits(clip.start, clip.end, source, "A clip")
      let at = time(plan.starts[i]), end = time(i + 1 < plan.clips.count ? plan.starts[i + 1] : plan.total)
      let track = try cut.lane(.video, "main" + source.videoKey, at, end)
      try cut.lay(video, source.videoRange, clip.start, clip.end, at, end - at, on: track, picture: true)
      cut.clips.append(Picture(track: track.trackID, size: source.size, turn: source.turn))
      var heard: CMPersistentTrackID?
      if let audio = source.audio {
        if let copy = clip.copy, let url = copies[copy] {
          // The copy starts where the clip's own sound starts.
          let made = try await sources.open(url), offset = source.audioRange.start.seconds, pace = copy.quick ? StudioCopies.pace : 1
          if let audio = made.audio {
            let line = try cut.lane(.audio, made.audioKey, at, end)
            let from = max(clip.start, offset), late = time((from - clip.start) / clip.speed)
            if clip.end > from { try cut.lay(audio, made.audioRange, (from - offset) / pace, (clip.end - offset) / pace, at + late, end - at - late, on: line, picture: false) }
            heard = line.trackID
          }
        } else if !clip.quick {
          let line = try cut.lane(.audio, source.audioKey, at, end)
          try cut.lay(audio, source.audioRange, clip.start, clip.end, at, end - at, on: line, picture: false); heard = line.trackID
        }
      }
      cut.clipSound.append(heard)
    }
    for one in plan.overlays {
      let length = min(one.end - one.start, plan.total - one.at)
      guard length > 0.001 else { cut.overlays.append(nil); cut.overlaySound.append(nil); continue }
      let source = try await sources.open(try locate(one.file))
      guard let video = source.video else { throw StudioError("One of the videos on top has no picture. Remove it or add it again.") }
      try fits(one.start, one.end, source, "A video on top")
      let at = time(one.at), end = time(one.at + length), track = try cut.lane(.video, "top" + source.videoKey, at, end)
      try cut.lay(video, source.videoRange, one.start, one.start + length, at, end - at, on: track, picture: true)
      cut.overlays.append(Picture(track: track.trackID, size: source.size, turn: source.turn))
      if let audio = source.audio {
        let line = try cut.lane(.audio, source.audioKey, at, end)
        try cut.lay(audio, source.audioRange, one.start, one.start + length, at, end - at, on: line, picture: false); cut.overlaySound.append(line.trackID)
      } else { cut.overlaySound.append(nil) }
    }
    for one in plan.sounds {
      let length = min(one.end - one.start, plan.total - one.at)
      guard length > 0.001 else { cut.sounds.append(nil); continue }
      let source = try await sources.open(try locate(one.file))
      guard let audio = source.audio else { throw StudioError("One of your sounds can’t be played. Remove it or choose another.") }
      try fits(one.start, one.end, source, "A sound")
      let at = time(one.at), end = time(one.at + length), line = try cut.lane(.audio, source.audioKey, at, end)
      try cut.lay(audio, source.audioRange, one.start, one.start + length, at, end - at, on: line, picture: false); cut.sounds.append(line.trackID)
    }
    return cut
  }

  func mix(_ plan: StudioPlan) -> AVAudioMix {
    var lines: [CMPersistentTrackID: AVMutableAudioMixInputParameters] = [:]
    func line(_ id: CMPersistentTrackID) -> AVMutableAudioMixInputParameters {
      if let found = lines[id] { return found }
      let made = AVMutableAudioMixInputParameters(track: composition.track(withTrackID: id))
      made.audioTimePitchAlgorithm = .spectral // speed changes keep the voice's pitch
      lines[id] = made; return made
    }
    // Every level is held from start to end: a single point would slide into the next one.
    func hold(_ id: CMPersistentTrackID, _ from: Float, _ to: Float, _ start: Double, _ end: Double) {
      let range = CMTimeRange(start: Self.time(start), end: Self.time(end))
      if range.duration > .zero { line(id).setVolumeRamp(fromStartVolume: from, toEndVolume: to, timeRange: range) }
    }
    for (i, clip) in plan.clips.enumerated() { if let id = clipSound[i] { hold(id, Float(clip.volume), Float(clip.volume), plan.starts[i], i + 1 < plan.starts.count ? plan.starts[i + 1] : plan.total) } }
    for (i, one) in plan.overlays.enumerated() { if let id = overlaySound[i] { hold(id, Float(one.volume), Float(one.volume), one.at, min(plan.total, one.at + one.end - one.start)) } }
    for (i, one) in plan.sounds.enumerated() {
      guard let id = sounds[i] else { continue }
      let end = min(plan.total, one.at + one.end - one.start), squeeze = min(1, (end - one.at) / max(0.001, one.fadeIn + one.fadeOut))
      let full = one.at + one.fadeIn * squeeze, fall = end - one.fadeOut * squeeze, volume = Float(one.volume)
      hold(id, 0, volume, one.at, full); hold(id, volume, volume, full, fall); hold(id, volume, 0, fall, end)
    }
    let mix = AVMutableAudioMix(); mix.inputParameters = Array(lines.values)
    return mix
  }
  func look(_ plan: StudioPlan, width: Double = 1080) -> AVVideoComposition {
    let scene = StudioScene(plan: plan, clips: clips, overlays: overlays)
    let end = Self.time(plan.total)
    var edges = plan.starts.map(Self.time)
    for (i, one) in plan.overlays.enumerated() where overlays[i] != nil { edges += [Self.time(one.at), CMTimeMinimum(end, Self.time(one.at + one.end - one.start))] }
    edges = Array(Set(edges + [end])).sorted()
    let steps = zip(edges, edges.dropFirst()).map { from, to -> StudioStep in
      let clip = plan.starts.lastIndex { Self.time($0) <= from } ?? 0
      let tops = plan.overlays.indices.filter { overlays[$0] != nil && Self.time(plan.overlays[$0].at) <= from && Self.time(plan.overlays[$0].at + plan.overlays[$0].end - plan.overlays[$0].start) >= to }
      return StudioStep(scene, CMTimeRange(start: from, end: to), clip, tops)
    }
    let video = AVMutableVideoComposition()
    video.customVideoCompositorClass = StudioFrames.self
    video.instructions = steps; video.renderSize = CGSize(width: width, height: width * 16 / 9); video.frameDuration = CMTime(value: 1, timescale: 30)
    // Bright HDR footage is brought into the same range as everything else, the way it will be posted.
    video.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2; video.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2; video.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2
    return video
  }
}

final class StudioScene {
  let plan: StudioPlan, clips: [StudioCut.Picture], overlays: [StudioCut.Picture?]
  // Words are drawn when they first appear and dropped again when room is needed, so a long captioned video stays small.
  final class Drawn { let image: CGImage, scale: Double; init(_ image: CGImage, _ scale: Double) { self.image = image; self.scale = scale } }
  private let drawn = NSCache<NSString, Drawn>()
  /// The natural filter follows each clip's face by itself. Only the queue that draws the frames uses it.
  private var retouches: [Int: StudioRetouch] = [:]
  func retouch(_ clip: Int) -> StudioRetouch {
    if let one = retouches[clip] { return one }
    let one = StudioRetouch(); retouches[clip] = one
    return one
  }
  init(plan: StudioPlan, clips: [StudioCut.Picture], overlays: [StudioCut.Picture?]) {
    self.plan = plan; self.clips = clips; self.overlays = overlays; drawn.totalCostLimit = 64 * 1024 * 1024
  }
  func picture(_ words: StudioPlan.Words, _ scale: Double) throws -> Drawn {
    let key = "\(words.draw.key)|\(scale)" as NSString
    if let image = drawn.object(forKey: key) { return image }
    let (image, used) = try words.draw.image(scale: scale), made = Drawn(image, Double(used))
    drawn.setObject(made, forKey: key, cost: image.bytesPerRow * image.height)
    return made
  }
}
/// A stretch of the timeline where the same videos are on screen.
final class StudioStep: NSObject, AVVideoCompositionInstructionProtocol {
  let timeRange: CMTimeRange, enablePostProcessing = false, containsTweening = true
  let requiredSourceTrackIDs: [NSValue]?, passthroughTrackID = kCMPersistentTrackID_Invalid
  let scene: StudioScene, clip: Int, tops: [Int]
  init(_ scene: StudioScene, _ range: CMTimeRange, _ clip: Int, _ tops: [Int]) {
    self.scene = scene; timeRange = range; self.clip = clip; self.tops = tops
    requiredSourceTrackIDs = Set([scene.clips[clip].track] + tops.map { scene.overlays[$0]!.track }).map { NSNumber(value: $0) }
  }
}

/// Draws every frame in one pass, for the preview and the finished video.
final class StudioFrames: NSObject, AVVideoCompositing {
  private static let space = CGColorSpace(name: CGColorSpace.itur_709)!
  static let context = CIContext(options: [.cacheIntermediates: false, .workingColorSpace: space, .outputColorSpace: space])
  let sourcePixelBufferAttributes: [String: Any]? = [kCVPixelBufferPixelFormatTypeKey as String: [kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange], kCVPixelBufferMetalCompatibilityKey as String: true]
  let requiredPixelBufferAttributesForRenderContext: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferMetalCompatibilityKey as String: true]
  private let queue = DispatchQueue(label: "io.lynxr.studio.frames", qos: .userInteractive)
  private let lock = NSLock()
  private var generation = 0
  private var held: [CMPersistentTrackID: CVPixelBuffer] = [:] // the last frame of each track, for a moment that has none

  func renderContextChanged(_ context: AVVideoCompositionRenderContext) {}
  func cancelAllPendingVideoCompositionRequests() { lock.withLock { generation += 1 } }
  func startRequest(_ request: AVAsynchronousVideoCompositionRequest) {
    let asked = lock.withLock { generation }
    queue.async {
      autoreleasepool {
        guard self.lock.withLock({ self.generation == asked }) else { request.finishCancelledRequest(); return }
        guard let step = request.videoCompositionInstruction as? StudioStep, let target = request.renderContext.newPixelBuffer() else {
          request.finish(with: StudioError("A frame couldn’t be drawn. Try again. Your clips are safe.")); return
        }
        var now: [CMPersistentTrackID: CVPixelBuffer] = [:]
        for id in (step.requiredSourceTrackIDs ?? []).compactMap({ ($0 as? NSNumber)?.int32Value }) { now[id] = request.sourceFrame(byTrackID: id) ?? self.held[id] }
        self.held = now
        do {
          let size = request.renderContext.size, frame = CGRect(origin: .zero, size: size)
          let image = try Self.draw(step, request.compositionTime.seconds, frame) { now[$0].map { CIImage(cvPixelBuffer: $0) } }
          Self.context.render(image, to: target, bounds: frame, colorSpace: Self.space)
          request.finish(withComposedVideoFrame: target)
        } catch { request.finish(with: error) }
      }
    }
  }
  /// Upright, turned, mirrored, sized and placed. `middle` is where its center goes, measured down from the top left.
  static func place(_ image: CIImage, _ picture: StudioCut.Picture, turned degrees: Double, flip: Bool, size: (CGSize) -> CGFloat, middle: CGPoint, _ frame: CGRect) -> CIImage {
    let bounds = CGRect(origin: .zero, size: picture.size).applying(picture.turn)
    let radians = CGFloat(degrees * .pi / 180)
    let scale = size(CGSize(width: abs(bounds.width), height: abs(bounds.height)))
    let change = CGAffineTransform(scaleX: picture.size.width / image.extent.width, y: picture.size.height / image.extent.height)
      .concatenating(CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: picture.size.height)).concatenating(picture.turn)
      .concatenating(CGAffineTransform(translationX: -bounds.midX, y: -bounds.midY)).concatenating(CGAffineTransform(rotationAngle: radians))
      .concatenating(CGAffineTransform(scaleX: flip ? -scale : scale, y: scale)).concatenating(CGAffineTransform(translationX: middle.x, y: middle.y))
      .concatenating(CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: frame.height))
    return image.transformed(by: change, highQualityDownsample: scale * picture.size.width / image.extent.width < 0.6)
  }
  static func draw(_ step: StudioStep, _ time: Double, _ frame: CGRect, source: (CMPersistentTrackID) -> CIImage?) throws -> CIImage {
    let plan = step.scene.plan, clip = plan.clips[step.clip], s = frame.width / 1080
    let black = CIImage(color: .black).cropped(to: frame)
    var image = black
    if let raw = source(step.scene.clips[step.clip].track) {
      let quarter = clip.turns % 2 == 1
      var shown = place(raw, step.scene.clips[step.clip], turned: Double(clip.turns) * 90, flip: clip.flip, size: { box in
        let w = quarter ? box.height : box.width, h = quarter ? box.width : box.height
        return (clip.fill ? max(frame.width / w, frame.height / h) : min(frame.width / w, frame.height / h)) * clip.zoom
      }, middle: CGPoint(x: frame.width * (0.5 + clip.x), y: frame.height * (0.5 + clip.y)), frame).cropped(to: frame)
      if !shown.extent.isEmpty {
        // Before everything else, while the skin still has the color it was filmed in.
        if clip.adjust.retouch > 0 { shown = step.scene.retouch(step.clip).apply(shown, clip.adjust.retouch, at: time, context) }
        shown = StudioLook.adjust(StudioLook.filter(shown, clip.filter, clip.amount, s), clip.adjust, s)
        image = shown.composited(over: black)
      }
    }
    // Out over the last half before a cut, in over the first half after it; never more than a third of either clip.
    let start = plan.starts[step.clip], end = start + clip.length
    if step.clip > 0, let kind = plan.clips[step.clip - 1].transition {
      let half = min(plan.clips[step.clip - 1].seconds / 2, clip.length / 3), k = 1 - (time - start) / half
      if k > 0 { image = StudioLook.transition(image, kind, min(1, k) * min(1, k), arriving: true, frame, s) }
    }
    if step.clip < plan.clips.count - 1, let kind = clip.transition {
      let half = min(clip.seconds / 2, clip.length / 3), k = (time - end + half) / half
      if k > 0 { image = StudioLook.transition(image, kind, min(1, k) * min(1, k), arriving: false, frame, s) }
    }
    for i in step.tops {
      let one = plan.overlays[i], picture = step.scene.overlays[i]!
      guard one.opacity > 0.001, let raw = source(picture.track) else { continue }
      let shown = place(raw, picture, turned: one.rotation, flip: false, size: { min(frame.width / $0.width, frame.height / $0.height) * one.scale },
                        middle: CGPoint(x: frame.width * one.x, y: frame.height * one.y), frame)
      image = StudioLook.fade(shown, one.opacity).cropped(to: frame).composited(over: image)
    }
    var done = Set<String>()
    for effect in plan.effects where time >= effect.start && time < effect.end && done.insert(effect.kind).inserted {
      image = StudioLook.effect(image, effect, time, frame, s, flashes: plan.flashes)
    }
    for words in plan.words where time >= words.start && time < words.end {
      let drawn = try step.scene.picture(words, words.scale * s), picture = CIImage(cgImage: drawn.image)
      let p = min(1, (time - words.start) / min(0.3, (words.end - words.start) / 2)), ease = 1 - pow(1 - p, 3)
      var opacity = words.opacity, grow = 1.0, drop = 0.0
      switch words.entrance {
      case "fade": opacity *= p
      case "pop": let back = p - 1; grow = 0.5 + 0.5 * (1 + 2.70158 * back * back * back + 1.70158 * back * back); opacity *= min(1, p * 3)
      case "slide": drop = 80 * (1 - ease) * s; opacity *= ease
      default: break
      }
      // Very large words are drawn a little smaller and enlarged the rest of the way.
      let size = words.scale * s / drawn.scale * grow
      let change = CGAffineTransform(translationX: -picture.extent.midX, y: -picture.extent.midY).concatenating(CGAffineTransform(scaleX: size, y: size))
        .concatenating(CGAffineTransform(rotationAngle: -words.rotation * .pi / 180)).concatenating(CGAffineTransform(translationX: words.x * frame.width, y: (1 - words.y) * frame.height - drop))
      image = StudioLook.fade(picture.transformed(by: change), opacity).cropped(to: frame).composited(over: image)
    }
    return image.cropped(to: frame)
  }
}
/// Prepared copies of a clip's sound: the background turned down, or already sped up. Made once per file, on this iPhone.
enum StudioCopies {
  struct Kind: Hashable { let file: String, quiet: Bool, quick: Bool }
  /// How much faster a quick copy already is; the rest of the speed happens on the timeline.
  static let pace = 4.0
  private static let lock = NSLock()
  private static var making: [URL: Task<URL, Error>] = [:]
  private static var root: URL { FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("StudioCopies", isDirectory: true) }
  static func forget(_ owner: String) { try? FileManager.default.removeItem(at: root.appendingPathComponent(owner)) }
  private static func target(_ store: StudioStore, _ owner: String, _ project: String, _ kind: Kind) throws -> URL {
    let name = try store.mediaURL(owner, project, kind.file).deletingPathExtension().lastPathComponent
    return root.appendingPathComponent(owner).appendingPathComponent(project).appendingPathComponent(name + (kind.quiet ? "-quiet" : "") + (kind.quick ? "-quick" : "") + ".wav")
  }
  static func ready(_ store: StudioStore, _ owner: String, _ project: String, _ kind: Kind) throws -> URL? {
    let url = try target(store, owner, project, kind)
    return FileManager.default.fileExists(atPath: url.path) ? url : nil
  }
  static func make(_ store: StudioStore, _ owner: String, _ project: String, _ kind: Kind) async throws -> URL {
    let url = try target(store, owner, project, kind)
    if FileManager.default.fileExists(atPath: url.path) { return url }
    let source = kind.quiet && kind.quick ? try await make(store, owner, project, Kind(file: kind.file, quiet: true, quick: false)) : try store.mediaURL(owner, project, kind.file)
    let task = lock.withLock { () -> Task<URL, Error> in
      if let running = making[url] { return running }
      let task = Task.detached(priority: .utility) { () -> URL in
        try store.space(256 * 1024 * 1024)
        let folder = url.deletingLastPathComponent(), draft = folder.appendingPathComponent(UUID().uuidString + ".wav")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: draft) }
        if kind.quick { try await hurry(source, draft, store, owner) }
        else { _ = try await StudioAudioRender.process(source, destination: draft, gain: 1, gateDB: -38, store: store, owner: owner) }
        try? FileManager.default.removeItem(at: url)
        try FileManager.default.moveItem(at: draft, to: url)
        return url
      }
      making[url] = task; return task
    }
    defer { _ = lock.withLock { making.removeValue(forKey: url) } }
    return try await task.value
  }
  private static func hurry(_ source: URL, _ draft: URL, _ store: StudioStore, _ owner: String) async throws {
    let epoch = StudioAnalysis.snapshot(), failed = StudioError("That clip’s sound couldn’t be sped up. Try a slower speed.")
    let asset = AVURLAsset(url: source), whole = AVMutableComposition()
    guard let audio = try await asset.loadTracks(withMediaType: .audio).first, let track = whole.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw failed }
    let range = try await audio.load(.timeRange)
    try track.insertTimeRange(range, of: audio, at: .zero)
    track.scaleTimeRange(CMTimeRange(start: .zero, duration: range.duration), toDuration: StudioCut.time(range.duration.seconds / pace))
    let reader = try AVAssetReader(asset: whole)
    let output = AVAssetReaderAudioMixOutput(audioTracks: [track], audioSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1])
    output.audioTimePitchAlgorithm = .spectral
    guard reader.canAdd(output) else { throw failed }
    reader.add(output); defer { reader.cancelReading() }
    guard reader.startReading() else { throw failed }
    let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 1)!, file = try AVAudioFile(forWriting: draft, settings: format.settings)
    while let sample = output.copyNextSampleBuffer() {
      try StudioAnalysis.checkpoint(store, owner, epoch)
      try StudioAudioRender.samples(sample) { values, count in
        guard count > 0 else { return }
        guard let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)) else { throw failed }
        pcm.frameLength = AVAudioFrameCount(count); pcm.floatChannelData![0].update(from: values, count: count)
        try file.write(from: pcm)
      }
    }
    guard reader.status == .completed else { throw failed }
  }
}

extension StudioMedia {
  /// The timeline as a finished video. Same record, checks and stopping as every other export.
  static func exportTimeline(_ store: StudioStore, _ owner: String, _ projectID: String, _ raw: String) async throws -> StudioJSON {
    let began = ProcessInfo.processInfo.systemUptime, epoch = exportEpoch()
    let plan = try StudioPlan(raw), written = try JSONSerialization.jsonObject(with: Data(raw.utf8))
    var p = try await store.recover(owner, projectID)
    guard p["recording"] == nil || p["recording"] is NSNull else { throw StudioError("Stop recording before exporting.") }
    let sources = StudioSources()
    for file in Set(plan.clips.map(\.file) + plan.overlays.map(\.file) + plan.sounds.map(\.file)) { _ = try await sources.open(try store.mediaURL(owner, projectID, file)) }
    try store.space(Int64(plan.total * 4_000_000) + 64 * 1024 * 1024)
    let exportID = UUID().uuidString, relative = "exports/\(exportID).mp4", destination = try store.mediaURL(owner, projectID, relative)
    try store.prepare(destination.deletingLastPathComponent())
    let recipe: StudioJSON = ["version": 1, "kind": "timeline", "id": exportID, "ownerId": owner, "projectId": projectID, "scriptId": (p["script"] as? StudioJSON)?["id"] ?? NSNull(), "projectRevision": p["revision"]!,
                              "plan": written, "render": ["width": 1080, "height": 1920, "fps": 30]]
    try JSONSerialization.data(withJSONObject: recipe, options: [.sortedKeys]).write(to: try store.mediaURL(owner, projectID, "exports/\(exportID).json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    var exports = p["exports"] as? [StudioJSON] ?? []
    exports.append(["id": exportID, "file": relative, "status": "running", "recipeRevision": p["revision"]!]); p["exports"] = exports
    p["workflow"] = ["version": 1, "stage": "export", "updatedAt": ISO8601DateFormatter().string(from: Date())]
    p = try store.save(owner, p, expected: p["revision"] as! Int)
    store.setExportLive(exportID, true)
    defer { store.setExportLive(exportID, false); exportEnded(exportID) }
    do {
      var copies: [StudioCopies.Kind: URL] = [:]
      for kind in Set(plan.clips.compactMap(\.copy)) where try await sources.open(try store.mediaURL(owner, projectID, kind.file)).audio != nil {
        copies[kind] = try await StudioCopies.make(store, owner, projectID, kind)
      }
      let cut = try await StudioCut.build(plan, sources, copies: copies) { try store.mediaURL(owner, projectID, $0) }
      try store.check(owner)
      for attempt in 1...3 {
        do { try await render(cut.composition, cut.look(plan), destination, .mp4, exportID, epoch, audioMix: cut.hasSound ? cut.mix(plan) : nil, length: StudioCut.time(plan.total), patience: 12); break }
        catch is Stuck {
          try? FileManager.default.removeItem(at: destination)
          if attempt == 3 || exportEpoch() != epoch { throw StudioError("That video got stuck. Close other apps and try again. Your clips are safe.") }
        }
      }
      try store.check(owner)
      let info = try await inspect(destination)
      guard abs((info["duration"] as! Double) - plan.total) <= 0.2, info["width"] as? Int == 1080, info["height"] as? Int == 1920, info["hasAudio"] as? Bool == true || !cut.hasSound else { throw StudioError("That video didn’t come out right. Try again. Your clips are safe.") }
      var current = try store.load(owner, projectID); var results = current["exports"] as! [StudioJSON]
      let index = results.firstIndex { $0["id"] as? String == exportID }!
      results[index].merge(info) { _, new in new }; results[index]["status"] = "done"; results[index]["processingSeconds"] = ProcessInfo.processInfo.systemUptime - began; current["exports"] = results
      return try store.save(owner, current, expected: current["revision"] as! Int)
    } catch {
      exportFailed(store, owner, projectID, exportID, epoch)
      throw error
    }
  }
}
