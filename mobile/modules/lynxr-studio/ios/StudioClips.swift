import UIKit
import AVFoundation
import CoreImage
import PhotosUI
import UniformTypeIdentifiers

/// Small pictures of a clip, for the timeline and the filter row. Caches only; made again if the phone clears them.
enum StudioStrips {
  private static var root: URL { FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("StudioStrips", isDirectory: true) }
  static func forget(_ owner: String) { try? FileManager.default.removeItem(at: root.appendingPathComponent(owner)) }
  private static func folder(_ store: StudioStore, _ owner: String, _ project: String, _ file: String, _ name: String) throws -> (URL, URL) {
    let source = try store.mediaURL(owner, project, file)
    guard FileManager.default.fileExists(atPath: source.path) else { throw StudioError("That clip is missing from this iPhone. Remove it or add it again.") }
    return (source, root.appendingPathComponent(owner).appendingPathComponent(project).appendingPathComponent("\(source.deletingPathExtension().lastPathComponent)-\(name)", isDirectory: true))
  }
  private static func generator(_ url: URL, height: Int) -> AVAssetImageGenerator {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: height * 4, height: height)
    return generator
  }
  /// Fills a draft folder and moves it into place whole, so a half-made strip is never read back.
  private static func finish(_ draft: URL, _ index: Any, _ target: URL) throws {
    try JSONSerialization.data(withJSONObject: index).write(to: draft.appendingPathComponent("index.json"))
    if !FileManager.default.fileExists(atPath: target.appendingPathComponent("index.json").path) {
      try? FileManager.default.removeItem(at: target)
      do { try FileManager.default.moveItem(at: draft, to: target) }
      catch { guard FileManager.default.fileExists(atPath: target.appendingPathComponent("index.json").path) else { throw error } }
    }
  }
  private static func index(_ folder: URL) -> Any? { (try? Data(contentsOf: folder.appendingPathComponent("index.json"))).flatMap { try? JSONSerialization.jsonObject(with: $0) } }

  static func strip(_ store: StudioStore, _ owner: String, _ project: String, _ file: String, every wanted: Double, height: Int) async throws -> [StudioJSON] {
    guard wanted.isFinite, wanted > 0 else { throw StudioPlan.wrong("filmstrip") }
    let height = min(480, max(24, height)), wanted = max(0.03, wanted)
    let (source, target) = try folder(store, owner, project, file, "\(Int((wanted * 1000).rounded()))-\(height)")
    func rows(_ index: Any?) -> [StudioJSON]? { (index as? [[Any]])?.compactMap { row in (row.first as? String).map { ["t": row[1], "uri": target.appendingPathComponent($0).absoluteString] } } }
    if let saved = rows(index(target)) { return saved }
    let asset = AVURLAsset(url: source)
    guard try await !asset.loadTracks(withMediaType: .video).isEmpty else { throw StudioError("That clip has no picture.") }
    let duration = try await asset.load(.duration).seconds, every = max(wanted, duration / 120)
    let count = min(120, max(1, Int(ceil(duration / every - 0.001))))
    let generator = generator(source, height: height)
    generator.requestedTimeToleranceBefore = CMTime(seconds: every, preferredTimescale: 600); generator.requestedTimeToleranceAfter = CMTime(seconds: every / 2, preferredTimescale: 600)
    let draft = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
    try FileManager.default.createDirectory(at: draft, withIntermediateDirectories: true); defer { try? FileManager.default.removeItem(at: draft) }
    try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
    var made: [[Any]] = []
    for await result in generator.images(for: (0..<count).map { CMTime(seconds: Double($0) * every, preferredTimescale: 600) }) {
      try store.check(owner)
      guard let image = try? result.image, let jpeg = UIImage(cgImage: image).jpegData(compressionQuality: 0.7) else { continue }
      let name = String(format: "%03d.jpg", made.count)
      try jpeg.write(to: draft.appendingPathComponent(name)); made.append([name, result.requestedTime.seconds])
    }
    guard !made.isEmpty else { throw StudioError("That clip’s pictures couldn’t be read.") }
    try store.check(owner); try finish(draft, made, target)
    return rows(made)!
  }
  static func filters(_ store: StudioStore, _ owner: String, _ project: String, _ file: String, at time: Double) async throws -> StudioJSON {
    guard time.isFinite, time >= 0 else { throw StudioPlan.wrong("time") }
    let (source, target) = try folder(store, owner, project, file, "filters-\(Int((time * 1000).rounded()))")
    func rows(_ names: [String]) -> StudioJSON { Dictionary(uniqueKeysWithValues: names.map { ($0, target.appendingPathComponent($0 + ".jpg").absoluteString) }) }
    if let saved = index(target) as? [String] { return rows(saved) }
    let asset = AVURLAsset(url: source), duration = try await asset.load(.duration).seconds, generator = generator(source, height: 160)
    // The very end of a file often has no frame of its own.
    let moment = CMTime(seconds: min(time, max(0, duration - 0.1)), preferredTimescale: 600), near = CMTime(seconds: 0.2, preferredTimescale: 600)
    generator.requestedTimeToleranceBefore = near; generator.requestedTimeToleranceAfter = near
    guard let frame = try? await generator.image(at: moment).image else { throw StudioError("That clip’s pictures couldn’t be read.") }
    let draft = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
    try FileManager.default.createDirectory(at: draft, withIntermediateDirectories: true); defer { try? FileManager.default.removeItem(at: draft) }
    try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
    let image = CIImage(cgImage: frame), names = ["none"] + StudioPlan.filters
    for name in names {
      let looked = StudioLook.filter(image, name, 1, Double(frame.width) / 1080)
      guard let drawn = StudioFrames.context.createCGImage(looked, from: image.extent, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)),
            let jpeg = UIImage(cgImage: drawn).jpegData(compressionQuality: 0.8) else { throw StudioError("That clip’s pictures couldn’t be read.") }
      try jpeg.write(to: draft.appendingPathComponent(name + ".jpg"))
    }
    try store.check(owner); try finish(draft, names, target)
    return rows(names)
  }
}

/// New files for the timeline: added sounds and reversed clips. Nothing here touches the project itself.
enum StudioClips {
  static func importSound(_ store: StudioStore, _ owner: String, _ project: String, source: URL) async throws -> StudioJSON {
    _ = try store.load(owner, project)
    let ext = source.pathExtension.lowercased()
    guard source.isFileURL, ["mp3", "m4a", "wav", "aac", "aiff", "flac"].contains(ext) else { throw StudioError("Choose a supported audio file: MP3, M4A, WAV, AAC, AIFF or FLAC.") }
    let access = source.startAccessingSecurityScopedResource(); defer { if access { source.stopAccessingSecurityScopedResource() } }
    guard let attributes = try? FileManager.default.attributesOfItem(atPath: source.path), attributes[.type] as? FileAttributeType == .typeRegular,
          let size = attributes[.size] as? NSNumber, size.int64Value > 0, size.int64Value <= 64 * 1024 * 1024 else { throw StudioError("Choose an audio file smaller than 64 MB.") }
    try store.space(size.int64Value + 64 * 1024 * 1024)
    let file = "media/\(UUID().uuidString).\(ext)", destination = try store.mediaURL(owner, project, file)
    try store.prepare(destination.deletingLastPathComponent())
    do {
      try FileManager.default.copyItem(at: source, to: destination)
      return try await describe(store, owner, file, destination)
    } catch { try? FileManager.default.removeItem(at: destination); throw error }
  }
  static func describe(_ store: StudioStore, _ owner: String, _ file: String, _ url: URL) async throws -> StudioJSON {
    try FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: url.path)
    let (duration, waveform) = try await StudioAudio.inspect(url, store: store, owner: owner)
    return ["file": file, "duration": duration, "waveform": waveform]
  }

  /// Plays a stretch of a clip backwards into a new file. Works back a few frames at a time, so a long clip never fills memory.
  static func reverse(_ store: StudioStore, _ owner: String, _ project: String, _ file: String, _ start: Double, _ end: Double) async throws -> StudioJSON {
    let epoch = StudioAnalysis.snapshot()
    guard start.isFinite, end.isFinite, start >= 0, end - start >= 0.1 else { throw StudioError("That clip is too short to reverse.") }
    guard end - start <= 60.05 else { throw StudioError("Clips up to 60 seconds can be reversed. Split it first.") }
    let source = try await StudioSources().open(try store.mediaURL(owner, project, file))
    guard let video = source.video else { throw StudioError("That clip has no picture to reverse.") }
    guard end <= source.duration + 0.1 else { throw StudioError("A clip runs past the end of its file. Trim it and try again.") }
    let stop = min(end, source.videoRange.end.seconds)
    guard stop - start >= 0.1 else { throw StudioError("That clip is too short to reverse.") }
    try store.space(Int64((end - start) * 3_000_000) + 128 * 1024 * 1024)

    // Upright and no larger than 1920 on its long side; bigger would only be thrown away in a 1080 wide video.
    let bounds = CGRect(origin: .zero, size: source.size).applying(source.turn)
    let shrink = min(1, 1920 / max(abs(bounds.width), abs(bounds.height)))
    let size = CGSize(width: max(2, (abs(bounds.width) * shrink / 2).rounded() * 2), height: max(2, (abs(bounds.height) * shrink / 2).rounded() * 2))
    let rate = Int32(min(60, max(24, try await video.load(.nominalFrameRate).rounded())))
    let step = CMTime(value: CMTimeValue(6000 / Double(rate)), timescale: 6000)
    let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: video)
    layer.setTransform(source.turn.concatenating(CGAffineTransform(translationX: -bounds.minX, y: -bounds.minY)).concatenating(CGAffineTransform(scaleX: size.width / abs(bounds.width), y: size.height / abs(bounds.height))), at: .zero)
    let whole = AVMutableVideoCompositionInstruction(); whole.timeRange = CMTimeRange(start: .zero, duration: try await source.asset.load(.duration)); whole.layerInstructions = [layer]
    let upright = AVMutableVideoComposition(); upright.instructions = [whole]; upright.renderSize = size; upright.frameDuration = step
    upright.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2; upright.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2; upright.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2

    let result = "media/\(UUID().uuidString).mp4", url = try store.mediaURL(owner, project, result)
    let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    var done = false
    defer { if !done { if writer.status == .writing { writer.cancelWriting() }; try? FileManager.default.removeItem(at: url) } }
    let bits = Int(size.width * size.height * Double(rate) * 0.2)
    let pictures = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: size.width, AVVideoHeightKey: size.height,
      AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: min(24_000_000, max(2_000_000, bits)), AVVideoMaxKeyFrameIntervalKey: Int(rate)]])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: pictures, sourcePixelBufferAttributes: nil)
    pictures.expectsMediaDataInRealTime = false; writer.add(pictures)
    let frames = max(1, Int(((stop - start) / step.seconds).rounded())), length = CMTimeMultiply(step, multiplier: Int32(frames))
    let sound = try await backwards(source, start, start + length.seconds, store, owner, epoch)
    var speaker: AVAssetWriterInput?
    if sound != nil {
      let input = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 160_000])
      input.expectsMediaDataInRealTime = false; writer.add(input); speaker = input
    }
    guard writer.startWriting() else { throw StudioError("That clip couldn’t be reversed. Try again. Your original is safe.") }
    writer.startSession(atSourceTime: .zero)
    let heard = sound?.frameLength ?? 0
    var written = 0, spoken: AVAudioFrameCount = 0, pile: [CVPixelBuffer] = [], left = frames
    // At most about 90 MB of frames at once.
    let batch = max(4, min(Int(rate), Int(90_000_000 / (size.width * size.height * 1.5))))
    while written < frames || spoken < heard {
      try StudioAnalysis.checkpoint(store, owner, epoch)
      guard writer.status == .writing else { throw StudioError("That clip couldn’t be reversed. Try again. Your original is safe.") }
      let early = written >= frames || Double(spoken) / 44100 < Double(written) * step.seconds
      if spoken < heard, let sound = sound, let speaker = speaker, speaker.isReadyForMoreMediaData, early || !pictures.isReadyForMoreMediaData {
        let count = min(8192, heard - spoken)
        guard speaker.append(try slice(sound, spoken, count)) else { throw StudioError("That clip couldn’t be reversed. Try again. Your original is safe.") }
        spoken += count
        // Said at once: the writer holds the picture back while it still expects more sound, and the other way round.
        if spoken == heard { speaker.markAsFinished() }
      } else if written < frames, pictures.isReadyForMoreMediaData {
        if pile.isEmpty {
          let count = min(batch, left); left -= count
          pile = try read(source.asset, video, upright, start: CMTime(seconds: start, preferredTimescale: 6000) + CMTimeMultiply(step, multiplier: Int32(left)), step, count, end: source.videoRange.end)
        }
        guard adaptor.append(pile.removeLast(), withPresentationTime: CMTimeMultiply(step, multiplier: Int32(written))) else { throw StudioError("That clip couldn’t be reversed. Try again. Your original is safe.") }
        written += 1
        if written == frames { pictures.markAsFinished() }
      } else { try await Task.sleep(nanoseconds: 2_000_000) }
    }
    writer.endSession(atSourceTime: length)
    await writer.finishWriting()
    let info = try await StudioMedia.inspect(url), duration = info["duration"] as! Double
    guard writer.status == .completed, abs(duration - length.seconds) <= 0.1 else { throw StudioError("That clip couldn’t be reversed. Try again. Your original is safe.") }
    try FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: url.path)
    try StudioAnalysis.checkpoint(store, owner, epoch)
    done = true
    return ["file": result, "duration": duration]
  }
  /// Exactly `count` frames in order; a gap in the source repeats the frame beside it.
  private static func read(_ asset: AVAsset, _ track: AVAssetTrack, _ upright: AVVideoComposition, start: CMTime, _ step: CMTime, _ count: Int, end: CMTime) throws -> [CVPixelBuffer] {
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderVideoCompositionOutput(videoTracks: [track], videoSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange])
    output.videoComposition = upright; output.alwaysCopiesSampleData = false
    // Reading even a sliver past the last frame is refused outright.
    reader.timeRange = CMTimeRange(start: start, end: CMTimeMinimum(end, start + CMTimeMultiply(step, multiplier: Int32(count))))
    guard reader.canAdd(output) else { throw StudioError("That clip couldn’t be read. Your original is safe.") }
    reader.add(output); defer { reader.cancelReading() }
    guard reader.startReading() else { throw StudioError("That clip couldn’t be read. Your original is safe.") }
    var frames: [CVPixelBuffer] = []
    while frames.count < count, let sample = output.copyNextSampleBuffer() { if let image = CMSampleBufferGetImageBuffer(sample) { frames.append(image) } }
    guard let last = frames.last else { throw StudioError("That clip couldn’t be read. Your original is safe.") }
    while frames.count < count { frames.append(last) }
    return frames
  }
  /// The whole stretch of sound, reversed: under 25 MB for a minute.
  private static func backwards(_ source: StudioSource, _ start: Double, _ end: Double, _ store: StudioStore, _ owner: String, _ epoch: Int) async throws -> AVAudioPCMBuffer? {
    guard let track = source.audio else { return nil }
    let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!, total = Int((end - start) * 44100)
    guard total > 0, let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(total)), let sides = out.floatChannelData else { throw StudioError("That clip’s sound couldn’t be read. Your original is safe.") }
    out.frameLength = AVAudioFrameCount(total)
    for side in 0..<2 { sides[side].update(repeating: 0, count: total) }
    let reader = try AVAssetReader(asset: source.asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2])
    reader.timeRange = CMTimeRange(start: StudioCut.time(start), end: StudioCut.time(end))
    guard reader.canAdd(output) else { throw StudioError("That clip’s sound couldn’t be read. Your original is safe.") }
    reader.add(output); defer { reader.cancelReading() }
    guard reader.startReading() else { throw StudioError("That clip’s sound couldn’t be read. Your original is safe.") }
    while let sample = output.copyNextSampleBuffer() {
      try StudioAnalysis.checkpoint(store, owner, epoch)
      let first = Int(((CMSampleBufferGetPresentationTimeStamp(sample).seconds - start) * 44100).rounded())
      try StudioAudioRender.samples(sample) { values, count in
        for i in 0..<(count / 2) where first + i >= 0 && first + i < total {
          sides[0][total - 1 - first - i] = values[i * 2]; sides[1][total - 1 - first - i] = values[i * 2 + 1]
        }
      }
    }
    guard reader.status == .completed else { throw StudioError("That clip’s sound couldn’t be read. Your original is safe.") }
    return out
  }
  private static func slice(_ sound: AVAudioPCMBuffer, _ from: AVAudioFrameCount, _ count: AVAudioFrameCount) throws -> CMSampleBuffer {
    let failed = StudioError("That clip’s sound couldn’t be reversed. Your original is safe.")
    guard let piece = AVAudioPCMBuffer(pcmFormat: sound.format, frameCapacity: count) else { throw failed }
    piece.frameLength = count
    for side in 0..<2 { piece.floatChannelData![side].update(from: sound.floatChannelData![side] + Int(from), count: Int(count)) }
    var sample: CMSampleBuffer?
    var timing = CMSampleTimingInfo(duration: CMTime(value: 1, timescale: 44100), presentationTimeStamp: CMTime(value: CMTimeValue(from), timescale: 44100), decodeTimeStamp: .invalid)
    guard CMSampleBufferCreate(allocator: nil, dataBuffer: nil, dataReady: false, makeDataReadyCallback: nil, refcon: nil, formatDescription: sound.format.formatDescription, sampleCount: CMItemCount(count),
                               sampleTimingEntryCount: 1, sampleTimingArray: &timing, sampleSizeEntryCount: 0, sampleSizeArray: nil, sampleBufferOut: &sample) == noErr, let sample = sample,
          CMSampleBufferSetDataBufferFromAudioBufferList(sample, blockBufferAllocator: nil, blockBufferMemoryAllocator: nil, flags: 0, bufferList: piece.audioBufferList) == noErr else { throw failed }
    return sample
  }
}

/// Videos the person picks, copied where the import code expects them. No photo library permission is needed.
@MainActor final class StudioPicker: NSObject, PHPickerViewControllerDelegate {
  static let shared = StudioPicker()
  private var pending: CheckedContinuation<[String], Error>?
  private var picker: PHPickerViewController?
  private var owner: String?
  private var epoch = UUID()

  func accountChanged() {
    epoch = UUID(); picker?.dismiss(animated: false)
    finish(.failure(StudioError("Your account changed. No videos were added.")))
  }
  private func finish(_ result: Result<[String], Error>) {
    guard let continuation = pending else { return }
    pending = nil; picker = nil; owner = nil
    continuation.resume(with: result)
  }
  func choose(_ expected: String, limit: Int) async throws -> [String] {
    try StudioStore.shared.check(expected)
    guard pending == nil else { throw StudioError("Finish choosing your videos first.") }
    guard let window = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
      .filter({ $0.activationState == .foregroundActive }).flatMap({ $0.windows }).first(where: { $0.isKeyWindow }),
      var presenter = window.rootViewController else { throw StudioError("Open lynxr to choose videos.") }
    while let next = presenter.presentedViewController { presenter = next }
    var config = PHPickerConfiguration(); config.filter = .videos; config.selectionLimit = min(50, max(1, limit)); config.selection = .ordered
    config.preferredAssetRepresentationMode = .current // the original, not a slow conversion
    let controller = PHPickerViewController(configuration: config); controller.delegate = self
    owner = expected; epoch = UUID(); picker = controller
    return try await withCheckedThrowingContinuation { continuation in
      pending = continuation; presenter.present(controller, animated: !UIAccessibility.isReduceMotionEnabled)
    }
  }
  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: !UIAccessibility.isReduceMotionEnabled)
    guard let expected = owner else { return }
    let captured = epoch, providers = results.map(\.itemProvider)
    Task { @MainActor in
      var copies: [URL] = []
      do {
        // One at a time: long videos are large, and may still be coming down from iCloud.
        for provider in providers {
          copies.append(try await Self.copy(provider))
          guard self.epoch == captured, self.pending != nil else { throw StudioError("Your account changed. No videos were added.") }
          try StudioStore.shared.check(expected)
        }
        self.finish(.success(copies.map(\.absoluteString)))
      } catch {
        for url in copies { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        if self.epoch == captured { self.finish(.failure(error)) }
      }
    }
  }
  private nonisolated static func copy(_ provider: NSItemProvider) async throws -> URL {
    guard let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .movie) == true }) else { throw StudioError("One of those isn’t a video we can use. Choose another.") }
    return try await withCheckedThrowingContinuation { continuation in
      provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
        do {
          guard let url = url else { throw StudioError("Couldn’t load that video. Check your connection and try again.") }
          let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
          try StudioStore.shared.space(Int64(size) + 128 * 1024 * 1024)
          let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("DocumentPicker/\(UUID().uuidString)", isDirectory: true)
          try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
          let target = folder.appendingPathComponent("video.\(url.pathExtension.lowercased() == "mov" ? "mov" : "mp4")")
          do { try FileManager.default.copyItem(at: url, to: target) } catch { try? FileManager.default.removeItem(at: folder); throw StudioError("Couldn’t copy that video. Free up some space and try again.") }
          continuation.resume(returning: target)
        } catch { continuation.resume(throwing: error) }
      }
    }
  }
}

/// A voiceover, recorded straight into the project's media.
@MainActor final class StudioVoice: NSObject {
  static let shared = StudioVoice()
  private struct Take { let owner: String, project: String, file: String, recorder: AVAudioRecorder }
  /// The first of two callers wins; the other has to tidy up.
  private final class Race { private let lock = NSLock(); private var over = false; func win() -> Bool { lock.withLock { let first = !over; over = true; return first } } }
  // Starting and stopping the microphone can block for seconds, so none of it happens where the screen is drawn.
  private nonisolated static let line = DispatchQueue(label: "io.lynxr.studio.voice", qos: .userInitiated)
  private nonisolated static let lock = NSLock()
  private nonisolated(unsafe) static var held = false
  /// True from the moment the microphone is asked for until it is let go.
  private nonisolated static var holding: Bool { get { lock.withLock { held } } set { lock.withLock { held = newValue } } }
  private var take: Take?
  private var epoch = 0
  private var observers: [NSObjectProtocol] = []

  override init() {
    super.init()
    // Going to the background ends the recording but keeps it, so what was said can still be used.
    for name in [UIApplication.didEnterBackgroundNotification, AVAudioSession.interruptionNotification] {
      observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { if let recorder = self?.take?.recorder { Self.line.async { recorder.stop() } } }
      })
    }
  }
  /// The preview is heard even with the silent switch on, like any video editor. A voiceover being recorded keeps the microphone's setup.
  nonisolated static func aloud() {
    line.async {
      guard !holding else { return }
      let session = AVAudioSession.sharedInstance()
      if session.category != .playback { try? session.setCategory(.playback, mode: .moviePlayback) }
      try? session.setActive(true)
    }
  }
  /// Lets go of the microphone, back to plain playback. The preview may still be playing, so the session itself stays on.
  private nonisolated static func release(_ recorder: AVAudioRecorder?, _ unwanted: URL?) {
    recorder?.stop()
    if let url = unwanted { try? FileManager.default.removeItem(at: url) }
    try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    holding = false
  }
  private nonisolated static func open(_ url: URL) async throws -> AVAudioRecorder {
    let failed = StudioError("The microphone couldn’t start. Close other apps using it and try again.")
    let race = Race()
    return try await withCheckedThrowingContinuation { continuation in
      line.async {
        var recorder: AVAudioRecorder?
        do {
          let session = AVAudioSession.sharedInstance()
          try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP]); try session.setActive(true)
          recorder = try AVAudioRecorder(url: url, settings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1, AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue])
          guard recorder!.record(forDuration: 599) else { throw failed }
          // Too late: nobody is waiting any more, so nothing may be left recording.
          if race.win() { continuation.resume(returning: recorder!) } else { release(recorder, url) }
        } catch {
          release(recorder, url)
          if race.win() { continuation.resume(throwing: failed) }
        }
      }
      DispatchQueue.global().asyncAfter(deadline: .now() + 5) { if race.win() { continuation.resume(throwing: failed) } }
    }
  }
  func start(_ owner: String, _ project: String) async throws -> StudioJSON {
    let store = StudioStore.shared
    _ = try store.load(owner, project)
    guard take == nil, !store.mediaBusy() else { throw StudioError("Finish your current recording or export first.") }
    guard !Self.holding else { throw StudioError("The microphone is still busy. Wait a moment and try again.") }
    let mine = epoch
    let allowed = await AVCaptureDevice.requestAccess(for: .audio)
    try store.check(owner)
    guard allowed else { throw StudioError("Allow microphone access in Settings to record your voice.") }
    // The permission sheet leaves the app inactive for a moment.
    for _ in 0..<20 where UIApplication.shared.applicationState != .active { try await Task.sleep(nanoseconds: 100_000_000) }
    try store.check(owner)
    guard UIApplication.shared.applicationState == .active, epoch == mine, take == nil, !Self.holding, !store.mediaBusy() else { throw StudioError("Open lynxr and start recording again.") }
    try store.space(64 * 1024 * 1024)
    let file = "media/\(UUID().uuidString).m4a", url = try store.mediaURL(owner, project, file)
    try store.prepare(url.deletingLastPathComponent())
    Self.holding = true
    let recorder = try await Self.open(url)
    guard epoch == mine, (try? store.check(owner)) != nil, UIApplication.shared.applicationState != .background else {
      Self.line.async { Self.release(recorder, url) }
      throw StudioError("Recording stopped before it began. Start again.")
    }
    take = Take(owner: owner, project: project, file: file, recorder: recorder)
    return ["file": file]
  }
  func stop(_ owner: String, _ project: String) async throws -> StudioJSON {
    let store = StudioStore.shared
    try store.check(owner)
    guard let take = take, take.owner == owner, take.project == project else { throw StudioError("Nothing is being recorded. Start again.") }
    self.take = nil
    let url = take.recorder.url, race = Race()
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      Self.line.async {
        Self.release(take.recorder, nil)
        // Too late: the creator was already told it failed, so nothing may be left behind.
        if race.win() { continuation.resume() } else { try? FileManager.default.removeItem(at: url) }
      }
      DispatchQueue.global().asyncAfter(deadline: .now() + 5) { if race.win() { continuation.resume(throwing: StudioError("The microphone didn’t stop properly. Record that again.")) } }
    }
    do {
      guard let audio = try? AVAudioFile(forReading: url), Double(audio.length) / audio.processingFormat.sampleRate >= 0.2 else { throw StudioError("That was too short. Record a little longer.") }
      return try await StudioClips.describe(store, owner, take.file, url)
    } catch { try? FileManager.default.removeItem(at: url); throw error }
  }
  func cancel() {
    epoch += 1
    guard let take = take else { return }
    self.take = nil
    Self.line.async { Self.release(take.recorder, take.recorder.url) }
  }
}
