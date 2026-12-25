import XCTest
import AVFoundation
import UIKit
import ImageIO
import UniformTypeIdentifiers

final class StudioNativeTests: XCTestCase {
  let owner = "10000000-0000-4000-8000-000000000001"
  let other = "10000000-0000-4000-8000-000000000002"
  @MainActor func testAvatarThumbnailStripsMetadataAndBoundsSelectedImage() throws {
    let image = UIGraphicsImageRenderer(size: CGSize(width: 1200, height: 800)).image { context in
      UIColor.blue.setFill(); context.fill(CGRect(x: 0, y: 0, width: 1200, height: 800))
    }
    let input = NSMutableData()
    let destination = CGImageDestinationCreateWithData(input, UTType.jpeg.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, image.cgImage!, [kCGImagePropertyGPSDictionary: [kCGImagePropertyGPSLatitude: 37.5, kCGImagePropertyGPSLongitude: -122.4], kCGImagePropertyExifDictionary: [kCGImagePropertyExifUserComment: "PRIVATE FIXTURE METADATA"]] as CFDictionary)
    XCTAssertTrue(CGImageDestinationFinalize(destination))
    let uri = try CreatorAvatar.thumbnail(input as Data)
    let output = Data(base64Encoded: String(uri.dropFirst("data:image/jpeg;base64,".count)))!
    XCTAssertLessThanOrEqual(output.count, 48 * 1024)
    let source = CGImageSourceCreateWithData(output as CFData, nil)!
    let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil)! as NSDictionary
    XCTAssertLessThanOrEqual(properties[kCGImagePropertyPixelWidth] as! Int, 400)
    XCTAssertLessThanOrEqual(properties[kCGImagePropertyPixelHeight] as! Int, 488)
    XCTAssertNil(properties[kCGImagePropertyGPSDictionary])
    XCTAssertNil((properties[kCGImagePropertyExifDictionary] as? NSDictionary)?[kCGImagePropertyExifUserComment])
    XCTAssertThrowsError(try CreatorAvatar.thumbnail(Data("not an image".utf8)))
    XCTAssertThrowsError(try CreatorAvatar.thumbnail(Data(repeating: 0, count: 16 * 1024 * 1024 + 1)))
  }
  @MainActor func testCalibrationSummaryDeletionAndOwnerIsolationWithoutMicrophone() throws {
    let store = StudioStore(root: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    defer { try? FileManager.default.removeItem(at: store.root) }
    try store.setOwner(owner)
    let calibration = VoiceCalibration(store: store)
    let dir = store.root.appendingPathComponent(owner).appendingPathComponent("VoiceCalibration")
    try store.prepare(dir)
    let ids = (0..<3).map { _ in UUID().uuidString }
    let rows: [StudioJSON] = try ids.enumerated().map { slot, id in
      let file = UUID().uuidString + ".m4a"
      try Data("SYNTHETIC STORAGE FIXTURE; NOT AUDIO".utf8).write(to: dir.appendingPathComponent(file))
      return ["id": id, "slot": slot, "file": file, "duration": 4.0, "recordedAt": "2026-12-21T01:00:00Z", "speech": ["engine": "apple_on_device", "locale": "en-US", "cues": [["text": "Synthetic timing fixture only", "start": 0.1, "end": 3.0]]]]
    }
    try JSONSerialization.data(withJSONObject: ["version": 1, "recordings": rows]).write(to: dir.appendingPathComponent("calibration.json"))
    let summary: StudioJSON = ["version": 1, "kind": "on_device_timing_estimate", "measuredAt": "2026-12-21T01:05:00.123Z", "hooks": 3, "recognizedWords": 12, "durationSeconds": 12.0, "speechSeconds": 8.7, "pauseSeconds": 3.3, "suggestedWpm": 60, "deliveryPreference": "", "pronunciationPreference": ""]
    let raw = String(data: try JSONSerialization.data(withJSONObject: summary), encoding: .utf8)!
    XCTAssertThrowsError(try calibration.saveSummary(owner, json: raw, recordingIDs: Array(ids.dropLast()) + [UUID().uuidString]))
    var snapshot = try calibration.saveSummary(owner, json: raw, recordingIDs: ids)
    XCTAssertEqual((snapshot["summary"] as? StudioJSON)?["suggestedWpm"] as? Int, 60)
    XCTAssertNil((snapshot["recordings"] as! [StudioJSON])[0]["file"])
    try store.setOwner(other)
    XCTAssertThrowsError(try calibration.snapshot(owner))
    XCTAssertThrowsError(try calibration.deleteAll(owner))
    try store.setOwner(owner)
    snapshot = try calibration.deleteRecordings(owner)
    XCTAssertTrue((snapshot["recordings"] as! [StudioJSON]).isEmpty)
    XCTAssertNotNil(snapshot["summary"])
    XCTAssertFalse(try FileManager.default.contentsOfDirectory(atPath: dir.path).contains { $0.hasSuffix(".m4a") })
    snapshot = try calibration.deleteAll(owner)
    XCTAssertNil(snapshot["summary"])
    var invalid = summary; invalid["rawTranscript"] = "MUST NEVER BE SAVED"
    XCTAssertThrowsError(try VoiceCalibration.validateSummary(invalid))
  }
  func testRecognizedFillersRemainIsolatedWithExactWordTiming() throws {
    let words: [StudioCaptionWords.Word] = [
      .init(start: 0.1, end: 0.3, text: "I"), .init(start: 0.31, end: 0.5, text: "think"),
      .init(start: 0.52, end: 0.7, text: "Um,"), .init(start: 0.72, end: 0.9, text: "this"),
      .init(start: 0.91, end: 1.1, text: "works"), .init(start: 1.12, end: 1.3, text: "uh"),
      .init(start: 1.31, end: 1.5, text: "erm"), .init(start: 1.6, end: 1.8, text: "today.")
    ]
    let cues = try StudioSpeech.cues(StudioCaptionWords.group(words, duration: 2), duration: 2)
    XCTAssertEqual(cues.compactMap { $0["text"] as? String }, ["I think", "Um,", "this works", "uh", "erm", "today."])
    XCTAssertEqual(cues[1]["start"] as? Double, 0.52)
    XCTAssertEqual(cues[1]["end"] as? Double, 0.7)
    XCTAssertEqual(cues[3]["start"] as? Double, 1.12)
    XCTAssertEqual(cues[4]["end"] as? Double, 1.5)
  }
  func testCaptionGroupingNeverInventsOmittedFillersOrCutsPartsOfWords() throws {
    let words: [StudioCaptionWords.Word] = [
      .init(start: 0.1, end: 0.3, text: "human"), .init(start: 0.4, end: 0.6, text: "umbrella"),
      .init(start: 0.7, end: 0.9, text: "like"), .init(start: 1.0, end: 1.2, text: "um I")
    ]
    let cues = try StudioSpeech.cues(StudioCaptionWords.group(words, duration: 2), duration: 2)
    XCTAssertEqual(cues.compactMap { $0["text"] as? String }, ["human umbrella like um I"])
    XCTAssertFalse(cues.contains { StudioCaptionWords.filler($0["text"] as! String) })
    XCTAssertTrue(StudioCaptionWords.group([], duration: 2).isEmpty)
    for text in ["UM!", "uh?", "erm.", "hmm"] { XCTAssertTrue(StudioCaptionWords.filler(text)) }
    for text in ["ummm", "hmm yes", "uh-huh", "uh oh", "like"] { XCTAssertFalse(StudioCaptionWords.filler(text)) }
  }
  func testCaptionGroupingRetainsBoundsAndExistingCaptionSizeLimits() throws {
    let words: [StudioCaptionWords.Word] = [
      .init(start: -.infinity, end: 0.2, text: "invalid"),
      .init(start: -0.1, end: 0.2, text: "First"),
      .init(start: 0.1, end: 0.3, text: "overlap"),
      .init(start: 0.4, end: 0.6, text: "word"),
      .init(start: 1.5, end: 2.2, text: "Last"),
      .init(start: 2.3, end: 2.5, text: "outside")
    ]
    let cues = try StudioSpeech.cues(StudioCaptionWords.group(words, duration: 2), duration: 2)
    XCTAssertEqual(cues.compactMap { $0["text"] as? String }, ["First word", "Last"])
    XCTAssertEqual(cues.first?["start"] as? Double, 0)
    XCTAssertEqual(cues.last?["end"] as? Double, 2)
    let many = (0..<8).map { StudioCaptionWords.Word(start: Double($0)/4, end: Double($0)/4+0.1, text: "word") }
    let grouped = try StudioSpeech.cues(StudioCaptionWords.group(many, duration: 3), duration: 3)
    XCTAssertEqual(grouped.count, 2)
    XCTAssertEqual((grouped[0]["text"] as! String).split(separator: " ").count, 6)
  }
  func setupProject(shotCount: Int = 3) throws -> (StudioStore, StudioJSON) {
    let store = StudioStore(root: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    try store.setOwner(owner)
    let shots: [StudioJSON] = (0..<shotCount).map { ["id": UUID().uuidString, "label": "Synthetic shot \($0)", "sourceRefs": ["adaptation.beats[\($0)]"], "caption": "SYNTHETIC CAPTION \($0)", "captionEnabled": true, "selectedTakeId": NSNull(), "trimStart": 0, "trimEnd": NSNull()] }
    let p: StudioJSON = ["version": 1, "id": UUID().uuidString, "ownerId": owner, "revision": 0, "createdAt": "2026-12-01T00:00:00Z", "script": ["id": "synthetic-native-script", "title": "SYNTHETIC NATIVE EXPORT TEST", "snapshot": ["id": "synthetic-native-script"]], "shots": shots, "takes": [StudioJSON](), "exports": [StudioJSON](), "recording": NSNull()]
    return (store, try store.save(owner, p, expected: -1))
  }
  func take(_ store: StudioStore, _ p: StudioJSON, _ shot: String, _ color: String) async throws -> StudioJSON {
    let id = p["id"] as! String; let record = try store.beginCapture(owner, id, shot)
    guard let source = Bundle(for: Self.self).url(forResource: color, withExtension: "mp4") else { throw StudioError("Generate native test fixtures first.") }
    try FileManager.default.copyItem(at: source, to: store.mediaURL(owner, id, record["file"] as! String))
    return try await store.finishCapture(owner, id, record, kind: "synthetic_fixture", interrupted: false)
  }
  func audioFixture() async throws -> URL {
    let source = Bundle(for: Self.self).url(forResource: "green", withExtension: "mp4")!
    let path = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a")
    let session = AVAssetExportSession(asset: AVURLAsset(url: source), presetName: AVAssetExportPresetAppleM4A)!
    session.outputURL = path; session.outputFileType = .m4a
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      session.exportAsynchronously { if session.status == .completed { continuation.resume() } else { continuation.resume(throwing: StudioError("Audio fixture failed")) } }
    }
    return path
  }
  func testAudioImportConsentOwnerCASWaveformAndRemovalPreserveBytes() async throws {
    let (store, p) = try setupProject(shotCount: 1); let id = p["id"] as! String
    let source = try await audioFixture(); defer { try? FileManager.default.removeItem(at: source) }
    let original = try Data(contentsOf: source)
    do { _ = try await StudioAudio.importTrack(store, owner, id, source: source, expected: 0, agreed: false); XCTFail("Consent required") } catch {}
    let imported = try await StudioAudio.importTrack(store, owner, id, source: source, expected: 0, agreed: true)
    let mix = imported["audioMix"] as! StudioJSON; let track = mix["track"] as! StudioJSON
    let wave = track["waveform"] as! [Double]
    XCTAssertEqual(wave.count, 64); XCTAssertGreaterThan(wave.max()!, 0.02)
    let copied = try store.mediaURL(owner, id, track["file"] as! String)
    XCTAssertEqual(try Data(contentsOf: copied), original)
    do { _ = try await StudioAudio.importTrack(store, owner, id, source: source, expected: 0, agreed: true); XCTFail("Stale revision required") } catch {}
    var bad = imported; var badMix = mix; var badTrack = track
    badTrack["trimEnd"] = 900.0; badMix["track"] = badTrack; bad["audioMix"] = badMix
    XCTAssertThrowsError(try store.save(owner, bad, expected: imported["revision"] as! Int))
    var removed = imported; removed["audioMix"] = ["originalVolume": 1.0]
    _ = try store.save(owner, removed, expected: imported["revision"] as! Int)
    XCTAssertEqual(try Data(contentsOf: copied), original, "Removal retains original imported bytes")
    try store.setOwner(other)
    do { _ = try await StudioAudio.importTrack(store, owner, id, source: source, expected: 2, agreed: true); XCTFail("Foreign owner") } catch {}
    XCTAssertEqual(try Data(contentsOf: source), original)
  }
  func testCorruptAudioManifestFallsBackAndRetainsImportedBytes() async throws {
    let (store, initial) = try setupProject(shotCount: 1); let id = initial["id"] as! String
    let source = try await audioFixture(); defer { try? FileManager.default.removeItem(at: source) }
    let original = try Data(contentsOf: source)
    var p = try await StudioAudio.importTrack(store, owner, id, source: source, expected: initial["revision"] as! Int, agreed: true)
    var mix = p["audioMix"] as! StudioJSON; var track = mix["track"] as! StudioJSON
    let copy = try store.mediaURL(owner, id, track["file"] as! String)
    track["waveform"] = "corrupt waveform"; mix["track"] = track; p["audioMix"] = mix
    try JSONSerialization.data(withJSONObject: p).write(to: store.folder(owner, id).appendingPathComponent("manifest.json"))
    let recovered = try store.load(owner, id)
    XCTAssertEqual(recovered["revision"] as? Int, initial["revision"] as? Int)
    XCTAssertNil(recovered["audioMix"])
    XCTAssertEqual(try Data(contentsOf: copy), original)
  }
  func testSoundtrackActuallyReplacesMutedOriginalInRenderedExport() async throws {
    let (store, initial) = try setupProject(shotCount: 1); let id = initial["id"] as! String
    let shot = (initial["shots"] as! [StudioJSON])[0]["id"] as! String
    var p = try await take(store, initial, shot, "red") // Original tone440 Hz.
    let source = try await audioFixture(); defer { try? FileManager.default.removeItem(at: source) } // Track660 Hz.
    p = try await StudioAudio.importTrack(store, owner, id, source: source, expected: p["revision"] as! Int, agreed: true)
    var mix = p["audioMix"] as! StudioJSON; mix["originalVolume"] = 0.0
    var track = mix["track"] as! StudioJSON; track["trimStart"] = 0.25; track["trimEnd"] = 2.0; track["volume"] = 0.5
    mix["track"] = track; p["audioMix"] = mix; p = try store.save(owner, p, expected: p["revision"] as! Int)
    p = try await StudioMedia.export(store, owner, id, includeText: false)
    let result = (p["exports"] as! [StudioJSON]).last!
    XCTAssertEqual(result["status"] as? String, "done"); XCTAssertEqual(result["duration"] as! Double, 3, accuracy: 0.2)
    let url = try store.mediaURL(owner, id, result["file"] as! String)
    let asset = AVURLAsset(url: url); let stream = try await asset.loadTracks(withMediaType: .audio).first!
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: stream, outputSettings: [AVFormatIDKey:kAudioFormatLinearPCM, AVLinearPCMBitDepthKey:32, AVLinearPCMIsFloatKey:true, AVLinearPCMIsNonInterleaved:false, AVSampleRateKey:8000, AVNumberOfChannelsKey:1])
    reader.add(output); XCTAssertTrue(reader.startReading())
    var samples = [Double]()
    while let sample = output.copyNextSampleBuffer() {
      if let block = CMSampleBufferGetDataBuffer(sample) {
        var length=0; var pointer:UnsafeMutablePointer<Int8>?
        XCTAssertEqual(CMBlockBufferGetDataPointer(block, atOffset:0, lengthAtOffsetOut:nil, totalLengthOut:&length, dataPointerOut:&pointer), 0)
        let values=UnsafeRawPointer(pointer!).assumingMemoryBound(to:Float.self)
        for i in 0..<(length/4) { samples.append(Double(values[i])) }
      }
    }
    XCTAssertEqual(reader.status, .completed)
    func energy(_ frequency:Double) -> Double {
      var a=0.0,b=0.0
      for i in 800..<min(8000,samples.count) { let phase=2*Double.pi*frequency*Double(i)/8000;a += samples[i]*cos(phase);b += samples[i]*sin(phase) }
      return a*a+b*b
    }
    XCTAssertGreaterThan(energy(660), energy(440)*100, "Rendered audio must contain selected soundtrack, not muted source tone")
    let tail=samples.suffix(4000).map { abs($0) }.reduce(0,+)/4000
    XCTAssertLessThan(tail,0.002,"Short soundtrack ends naturally without looping")
    let attachment=XCTAttachment(contentsOfFile:url);attachment.name="SYNTHETIC-soundtrack-trim-mix.mp4";attachment.lifetime = .keepAlways;add(attachment)
  }
  func testAccountDeletionRefusesForeignOwnerLiveWorkAndPreservesOtherFolder() throws {
    let (store, p) = try setupProject()
    let otherDir = store.root.appendingPathComponent(other)
    try FileManager.default.createDirectory(at: otherDir, withIntermediateDirectories: true)
    let preserved = otherDir.appendingPathComponent("retained.bin")
    let bytes = Data("synthetic other-owner bytes".utf8)
    try bytes.write(to: preserved)
    XCTAssertThrowsError(try store.deleteOwnerData(other))
    store.setCaptureLive("unit", true)
    XCTAssertThrowsError(try store.deleteOwnerData(owner))
    store.setCaptureLive("unit", false)
    store.setExportLive("unit", true)
    XCTAssertThrowsError(try store.deleteOwnerData(owner))
    store.setExportLive("unit", false)
    try store.deleteOwnerData(owner)
    try store.deleteOwnerData(owner) // Idempotent after a later sign-out/cleanup failure.
    XCTAssertFalse(FileManager.default.fileExists(atPath: store.root.appendingPathComponent(owner).path))
    XCTAssertEqual(try Data(contentsOf: preserved), bytes)
    XCTAssertThrowsError(try store.save(owner, p, expected: -1))
    try FileManager.default.removeItem(at: store.root)
  }
  func testOwnerCASPathsAndStoragePressure() throws {
    let (store, p) = try setupProject(); let id = p["id"] as! String
    XCTAssertThrowsError(try store.save(owner, p, expected: -1))
    var changed = p; changed["script"] = ["id": "replacement"]
    XCTAssertThrowsError(try store.save(owner, changed, expected: 0))
    XCTAssertThrowsError(try store.mediaURL(owner, id, "media/../../outside.mp4"))
    XCTAssertThrowsError(try store.space(Int64.max))
    try store.setOwner(other); XCTAssertThrowsError(try store.load(owner, id)); XCTAssertEqual(try store.list(other).count, 0)
    try store.setOwner(owner); XCTAssertEqual(try store.load(owner, id)["revision"] as? Int, 0)
  }
  func testUnfinishedTakeRecoveryMissingDamagedAndManifestBackup() async throws {
    let (store, initial) = try setupProject(); let id = initial["id"] as! String; let shot = (initial["shots"] as! [StudioJSON])[0]["id"] as! String
    let record = try store.beginCapture(owner, id, shot)
    let source = Bundle(for: Self.self).url(forResource: "red", withExtension: "mp4")!
    try FileManager.default.copyItem(at: source, to: store.mediaURL(owner, id, record["file"] as! String))
    store.setCaptureLive(record["takeId"] as! String, false) // Process death: in-memory live set disappears.
    var p = try await store.recover(owner, id)
    XCTAssertEqual((p["takes"] as! [StudioJSON])[0]["interrupted"] as? Bool, true)
    XCTAssertEqual((p["takes"] as! [StudioJSON])[0]["state"] as? String, "ready")
    XCTAssertTrue((p["shots"] as! [StudioJSON])[0]["selectedTakeId"] is NSNull, "Recovered partial takes require explicit selection")
    let damaged = try store.beginCapture(owner, id, shot); try Data("not a movie".utf8).write(to: store.mediaURL(owner, id, damaged["file"] as! String)); store.setCaptureLive(damaged["takeId"] as! String, false)
    p = try await store.recover(owner, id); XCTAssertEqual((p["takes"] as! [StudioJSON])[1]["state"] as? String, "damaged")
    let missing = try store.beginCapture(owner, id, shot); store.setCaptureLive(missing["takeId"] as! String, false)
    p = try await store.recover(owner, id); XCTAssertEqual((p["takes"] as! [StudioJSON])[2]["state"] as? String, "missing")
    XCTAssertTrue(FileManager.default.fileExists(atPath: try store.mediaURL(owner, id, damaged["file"] as! String).path))
    try Data("damaged manifest".utf8).write(to: store.folder(owner, id).appendingPathComponent("manifest.json"))
    XCTAssertNoThrow(try store.load(owner, id))
  }
  func testStructurallyDamagedManifestFallsBackToValidBackup() throws {
    let (store, initial) = try setupProject()
    let id = initial["id"] as! String
    var changed = initial
    changed["revision"] = initial["revision"] as! Int + 1
    changed["updatedAt"] = "2026-12-13T00:00:00Z"
    _ = try store.save(owner, changed, expected: initial["revision"] as! Int)
    var corrupted = try store.load(owner, id)
    corrupted["shots"] = "not-a-shot-list"
    try JSONSerialization.data(withJSONObject: corrupted).write(
      to: store.folder(owner, id).appendingPathComponent("manifest.json")
    )

    let recovered = try store.load(owner, id)
    XCTAssertEqual(recovered["revision"] as? Int, initial["revision"] as? Int)
    XCTAssertEqual((recovered["shots"] as? [StudioJSON])?.count, 3)
  }
  func testThreeClipsRetakeTrimReorderCaptionExportAndRestart() async throws {
    let (store, original) = try setupProject(); let id = original["id"] as! String; let shots = original["shots"] as! [StudioJSON]
    var p = original
    for (index, color) in ["red", "green", "blue"].enumerated() { p = try await take(store, p, shots[index]["id"] as! String, color) }
    let previousTake = ((p["shots"] as! [StudioJSON])[1]["selectedTakeId"] as! String)
    p = try await take(store, p, shots[1]["id"] as! String, "green")
    XCTAssertEqual((p["takes"] as! [StudioJSON]).count, 4)
    let retakenShot = (p["shots"] as! [StudioJSON])[1]
    let selectedRetake = retakenShot["selectedTakeId"] as? String
    XCTAssertNotNil(selectedRetake)
    XCTAssertNotEqual(selectedRetake, previousTake)
    XCTAssertEqual((p["takes"] as! [StudioJSON]).filter { $0["shotId"] as? String == shots[1]["id"] as? String }.count, 2)
    XCTAssertTrue((p["takes"] as! [StudioJSON]).contains { $0["id"] as? String == previousTake })
    var ordered = p["shots"] as! [StudioJSON]
    for i in ordered.indices { ordered[i]["trimStart"] = 0.5; ordered[i]["trimEnd"] = 2.5 }
    p["shots"] = [ordered[2], ordered[0], ordered[1]]
    p = try store.save(owner, p, expected: p["revision"] as! Int)
    // Recreate the native store to prove no process-local manifest dependency.
    let restarted = StudioStore(root: store.root); try restarted.setOwner(owner)
    p = try await StudioMedia.export(restarted, owner, id)
    let export = (p["exports"] as! [StudioJSON]).last!
    XCTAssertEqual(export["status"] as? String, "done"); XCTAssertEqual(export["width"] as? Int, 1080); XCTAssertEqual(export["height"] as? Int, 1920); XCTAssertEqual(export["hasAudio"] as? Bool, true)
    XCTAssertEqual(export["duration"] as! Double, 6, accuracy: 0.2)
    let url = try restarted.mediaURL(owner, id, export["file"] as! String)
    let asset = AVURLAsset(url: url); let generator = AVAssetImageGenerator(asset: asset); generator.appliesPreferredTrackTransform = true
    let image = try generator.copyCGImage(at: CMTime(seconds: 1, preferredTimescale: 600), actualTime: nil)
    XCTAssertEqual(image.width, 1080); XCTAssertEqual(image.height, 1920)
    let attached = XCTAttachment(contentsOfFile: url); attached.name = "SYNTHETIC-verified-native-export.mp4"; attached.lifetime = .keepAlways; add(attached)
    let recipeURL = try restarted.mediaURL(owner, id, "exports/\(export["id"] as! String).json")
    let recipe = try JSONSerialization.jsonObject(with: Data(contentsOf: recipeURL)) as! StudioJSON
    XCTAssertEqual((recipe["clips"] as! [StudioJSON]).map { $0["shotId"] as! String }, [shots[2]["id"] as! String, shots[0]["id"] as! String, shots[1]["id"] as! String])
    for t in p["takes"] as! [StudioJSON] { XCTAssertTrue(FileManager.default.fileExists(atPath: try restarted.mediaURL(owner, id, t["file"] as! String).path)) }
    // A prior export remains valid when another attempt is interrupted.
    var result = p["exports"] as! [StudioJSON]; result.append(["id": UUID().uuidString, "status": "running", "file": "exports/\(UUID().uuidString).mp4", "recipeRevision": p["revision"]!]); p["exports"] = result
    p = try restarted.save(owner, p, expected: p["revision"] as! Int); p = try await restarted.recover(owner, id)
    XCTAssertEqual((p["exports"] as! [StudioJSON]).last!["status"] as? String, "interrupted")
    XCTAssertTrue(FileManager.default.fileExists(atPath: url.path))
  }
  func testSpeechTimingValidationGapCutsAndTakeFence() async throws {
    let cues: [StudioJSON] = [["start": 0.2, "end": 0.7, "text": "First words"], ["start": 1.5, "end": 1.8, "text": "Last words"]]
    XCTAssertEqual(try StudioSpeech.cues(cues, duration: 2).count, 2)
    XCTAssertThrowsError(try StudioSpeech.cues([["start": 0.8, "end": 0.3, "text": "Bad"]], duration: 2))
    XCTAssertThrowsError(try StudioSpeech.cues(cues.reversed().map { $0 }, duration: 2))
    let ranges = try StudioSpeech.ranges(0, 2, cues, remove: true)
    XCTAssertEqual(ranges.count, 2); XCTAssertEqual(ranges[0].0, 0.05, accuracy: 0.001); XCTAssertEqual(ranges[1].1, 1.95, accuracy: 0.001)
    let (store, original) = try setupProject(shotCount: 1)
    let id = original["id"] as! String, shot = (original["shots"] as! [StudioJSON])[0]["id"] as! String
    var project = try await take(store, original, shot, "red")
    var shots = project["shots"] as! [StudioJSON]
    shots[0]["speechEdits"] = [shots[0]["selectedTakeId"] as! String: ["takeId": UUID().uuidString, "enabled": true, "removePauses": true, "cues": cues]]
    project["shots"] = shots; project = try store.save(owner, project, expected: project["revision"] as! Int)
    do { _ = try await StudioMedia.export(store, owner, id); XCTFail("Stale transcript accepted") } catch { }
    shots[0]["speechEdits"] = [shots[0]["selectedTakeId"] as! String: ["takeId": shots[0]["selectedTakeId"]!, "enabled": true, "removePauses": true, "cues": cues]]
    project["shots"] = shots; project = try store.save(owner, project, expected: project["revision"] as! Int)
    project = try await StudioMedia.export(store, owner, id)
    let output = (project["exports"] as! [StudioJSON]).last!
    XCTAssertEqual(output["duration"] as! Double, 1.4, accuracy: 0.1)
    XCTAssertGreaterThan(output["processingSeconds"] as! Double, 0)
    XCTAssertEqual((project["takes"] as! [StudioJSON]).count, 1)
    let restarted = StudioStore(root: store.root); try restarted.setOwner(owner)
    XCTAssertNotNil((try restarted.load(owner, id)["shots"] as! [StudioJSON])[0]["speechEdits"])
  }
  func testImportsAuthorizedMediaAndExportsCaptionedVideo() async throws {
    guard let source = Bundle(for: Self.self).url(forResource: "real-media-input", withExtension: "mp4") else {
      #if LYNXR_REQUIRE_REAL_MEDIA
      XCTFail("The required real-media fixture was not bundled in the native test target."); return
      #else
      throw XCTSkip("Set LYNXR_REAL_MEDIA_FIXTURE to run imported-media acceptance.")
      #endif
    }
    let originalBytes = try Data(contentsOf: source)
    let (store, initial) = try setupProject(shotCount: 1)
    let id = initial["id"] as! String
    let shots = initial["shots"] as! [StudioJSON]
    let shotId = shots[0]["id"] as! String
    do { _ = try await store.importMedia(other, id, shotId, source: source); XCTFail("Cross-owner media import") } catch { }
    do { _ = try await store.importMedia(owner, id, UUID().uuidString, source: source); XCTFail("Import to an unknown shot") } catch { }
    XCTAssertTrue((try store.load(owner, id)["recording"] as? NSNull) != nil)
    var project = try await store.importMedia(owner, id, shotId, source: source)
    let imported = (project["takes"] as! [StudioJSON]).last!
    XCTAssertEqual(imported["kind"] as? String, "imported")
    XCTAssertEqual(imported["state"] as? String, "ready")
    XCTAssertTrue(imported["hasAudio"] as! Bool)
    XCTAssertEqual((project["shots"] as! [StudioJSON])[0]["selectedTakeId"] as? String, imported["id"] as? String)
    XCTAssertEqual(try Data(contentsOf: source), originalBytes, "Import must leave the selected source unchanged.")
    var editedShot = (project["shots"] as! [StudioJSON])[0]
    editedShot["caption"] = "Hi, I'm astronaut Scott Kelly."
    project["shots"] = [editedShot]
    project = try store.save(owner, project, expected: project["revision"] as! Int)
    project = try await StudioMedia.export(store, owner, id)
    let export = (project["exports"] as! [StudioJSON]).last!
    XCTAssertEqual(export["status"] as? String, "done")
    XCTAssertEqual(export["width"] as? Int, 1080)
    XCTAssertEqual(export["height"] as? Int, 1920)
    XCTAssertEqual(export["hasAudio"] as? Bool, true)
    XCTAssertEqual(export["duration"] as! Double, imported["duration"] as! Double, accuracy: 0.4)
    let url = try store.mediaURL(owner, id, export["file"] as! String)
    let attachment = XCTAttachment(contentsOfFile: url)
    attachment.name = "imported-captioned-studio-export.mp4"
    attachment.lifetime = .keepAlways
    add(attachment)
    let measurement: StudioJSON = ["environment": "iOS simulator; not a physical-device acceptance benchmark", "sourceKind": "real NASA technical fixture; manual whole-shot caption", "outputDurationSeconds": export["duration"]!, "exportProcessingSeconds": export["processingSeconds"]!, "includesSourcePlaybackTime": false, "sourceBytesRetained": try Data(contentsOf: source) == originalBytes, "milestone90PercentEstablished": false]
    let timing = XCTAttachment(data: try JSONSerialization.data(withJSONObject: measurement, options: [.prettyPrinted, .sortedKeys]), uniformTypeIdentifier: "public.json")
    timing.name = "real-media-processing-measurement.json"; timing.lifetime = .keepAlways; add(timing)
    let frame = AVAssetImageGenerator(asset: AVURLAsset(url: url))
    frame.appliesPreferredTrackTransform = true
    let image = try frame.copyCGImage(at: CMTime(seconds: 2, preferredTimescale: 600), actualTime: nil)
    let frameAttachment = XCTAttachment(image: UIImage(cgImage: image))
    frameAttachment.name = "imported-captioned-studio-frame"
    frameAttachment.lifetime = .keepAlways
    add(frameAttachment)
  }
  func testCancelledExportAndMissingSelectedFileRetainOtherMedia() async throws {
    let (store, original) = try setupProject(); let id = original["id"] as! String
    var p = original
    for (i, color) in ["red", "green", "blue"].enumerated() { p = try await take(store, p, (original["shots"] as! [StudioJSON])[i]["id"] as! String, color) }
    let running = Task { try await StudioMedia.export(store, owner, id) }
    for _ in 0..<200 {
      if ((try store.load(owner, id))["exports"] as! [StudioJSON]).last?["status"] as? String == "running" { break }
      try await Task.sleep(nanoseconds: 10_000_000)
    }
    StudioMedia.cancelAll()
    do { _ = try await running.value; XCTFail("Cancelled export unexpectedly completed") } catch { }
    p = try await store.recover(owner, id)
    let cancelled = (p["exports"] as! [StudioJSON]).last!
    XCTAssertEqual(cancelled["status"] as? String, "interrupted")
    XCTAssertEqual(cancelled["reason"] as? String, "Export interrupted. Source clips and prior exports are retained.")
    let takes = p["takes"] as! [StudioJSON]
    for t in takes { XCTAssertTrue(FileManager.default.fileExists(atPath: try store.mediaURL(owner, id, t["file"] as! String).path)) }
    try FileManager.default.removeItem(at: store.mediaURL(owner, id, takes[0]["file"] as! String)) // Explicit disposable-fixture loss.
    p = try await store.recover(owner, id)
    XCTAssertEqual((p["takes"] as! [StudioJSON])[0]["state"] as? String, "missing")
    do { _ = try await StudioMedia.export(store, owner, id); XCTFail("Missing selected file must block export") } catch { }
  }

  @MainActor func testHandoffRequiresOwnedCompletedPlayableExport() async throws {
    let (store, initial) = try setupProject(); var p = initial
    let id = p["id"] as! String
    for shot in p["shots"] as! [StudioJSON] { p = try await take(store, p, shot["id"] as! String, "red") }
    p = try await StudioMedia.export(store, owner, id)
    let video = (p["exports"] as! [StudioJSON]).last!
    let exportID = video["id"] as! String
    let url = try await StudioHandoff.exportURL(store, owner, id, exportID)
    XCTAssertEqual(url, try store.mediaURL(owner, id, video["file"] as! String))
    try store.setOwner(other)
    do { _ = try await StudioHandoff.exportURL(store, owner, id, exportID); XCTFail("Cross-owner handoff") } catch {}
    try store.setOwner(owner)
    do { _ = try await StudioHandoff.exportURL(store, owner, id, UUID().uuidString); XCTFail("Unknown export") } catch {}
    for patch: StudioJSON in [["status": "running"], ["file": "media/\(UUID().uuidString).mp4"], ["file": "exports/\(UUID().uuidString).mp4"]] {
      var invalid = video; invalid.merge(patch) { _, new in new }; var manifest = p; manifest["exports"] = [invalid]
      // Corruption in disposable temporary test storage, never user manifests.
      try JSONSerialization.data(withJSONObject: manifest).write(to: store.folder(owner, id).appendingPathComponent("manifest.json"))
      do { _ = try await StudioHandoff.exportURL(store, owner, id, exportID); XCTFail("Invalid media accepted") } catch {}
    }
    XCTAssertTrue(FileManager.default.fileExists(atPath: url.path), "Validation never removes the original")
  }

  func testRecoveryCopiesAllBytesAndPreservesOriginalWorkspace() throws {
    let (store, p) = try setupProject(); let id = p["id"] as! String
    let source = try store.folder(owner, id)
    XCTAssertEqual(source.standardizedFileURL.path, source.resolvingSymlinksInPath().path, "System path aliases normalize without admitting linked workspace content")
    let media = source.appendingPathComponent("media")
    try FileManager.default.createDirectory(at: media, withIntermediateDirectories: true)
    let fixture = Data("synthetic immutable recording".utf8)
    try fixture.write(to: media.appendingPathComponent("fixture.mov"))
    let original = try Data(contentsOf: source.appendingPathComponent("manifest.json"))
    try store.setOwner(other)
    XCTAssertEqual(try store.recoverLocalOwner(other, owner), 1)
    XCTAssertEqual(try store.recoverLocalOwner(other, owner), 1, "Idempotent retry does not overwrite")
    let recovered = try store.load(other, id)
    XCTAssertEqual(recovered["ownerId"] as? String, other)
    XCTAssertEqual(recovered["revision"] as? Int, p["revision"] as? Int)
    XCTAssertEqual(try Data(contentsOf: store.folder(other,id).appendingPathComponent("media/fixture.mov")), fixture)
    XCTAssertEqual(try Data(contentsOf: source.appendingPathComponent("manifest.json")), original)
    XCTAssertEqual(try Data(contentsOf: media.appendingPathComponent("fixture.mov")), fixture)
    try store.setOwner(owner); XCTAssertEqual(try store.list(owner).count, 1)
  }
  func testRecoveryRefusesExistingTargetAndAccountMismatch() throws {
    let (store, p) = try setupProject(); let id = p["id"] as! String
    XCTAssertThrowsError(try store.recoverLocalOwner(other, owner))
    let original = try Data(contentsOf: store.folder(owner,id).appendingPathComponent("manifest.json"))
    try FileManager.default.createDirectory(at: store.root.appendingPathComponent(other), withIntermediateDirectories: true)
    try store.setOwner(other)
    XCTAssertThrowsError(try store.recoverLocalOwner(other, owner))
    try store.setOwner(owner)
    XCTAssertEqual(try Data(contentsOf: store.folder(owner,id).appendingPathComponent("manifest.json")), original)
  }
  func testRecoveryRefusesLinksAndDamagedSourcesWithoutPartialCommit() throws {
    let (store, p) = try setupProject(); let id = p["id"] as! String
    let source = try store.folder(owner,id)
    let link = source.appendingPathComponent("linked")
    try FileManager.default.createSymbolicLink(at: link, withDestinationURL: FileManager.default.temporaryDirectory)
    try store.setOwner(other)
    XCTAssertThrowsError(try store.recoverLocalOwner(other, owner))
    XCTAssertFalse(FileManager.default.fileExists(atPath: store.root.appendingPathComponent(other).path))
    try FileManager.default.removeItem(at: link)
    try Data("damaged synthetic manifest".utf8).write(to: source.appendingPathComponent("manifest.json"))
    XCTAssertThrowsError(try store.recoverLocalOwner(other, owner))
    XCTAssertFalse(FileManager.default.fileExists(atPath: store.root.appendingPathComponent(other).path))
    XCTAssertTrue(FileManager.default.fileExists(atPath: source.path))
  }

  func draft(_ p: StudioJSON) -> StudioJSON {
    return ["version": 1, "id": UUID().uuidString, "ownerId": owner, "projectId": p["id"]!, "shotId": (p["shots"] as! [StudioJSON])[0]["id"]!, "baseRevision": p["revision"]!, "state": "pending", "fields": ["spoken": "Unsaved authored words", "visual": "", "onScreen": "Filming notes", "target": "-", "start": "0", "end": "3", "caption": "Bottom caption", "captionEnabled": true, "overlayText": "Top overlay"]]
  }
  func testEditorDraftRestartAcknowledgementAndRetention() throws {
    let (store,p) = try setupProject(); let id = p["id"] as! String
    let folder = try store.folder(owner,id); let manifest = folder.appendingPathComponent("manifest.json")
    let before = try Data(contentsOf: manifest); let d = draft(p); let token = d["id"] as! String
    try store.saveEditorDraft(owner,id,d)
    let restarted = StudioStore(root: store.root); try restarted.setOwner(owner)
    XCTAssertEqual((try restarted.readEditorDraft(owner,id)?["fields"] as? StudioJSON)?["target"] as? String,"-")
    XCTAssertEqual(try Data(contentsOf: manifest),before)
    XCTAssertFalse(try restarted.acknowledgeEditorDraft(owner,id,UUID().uuidString,0))
    XCTAssertThrowsError(try restarted.acknowledgeEditorDraft(owner,id,token,1))
    XCTAssertTrue(try restarted.acknowledgeEditorDraft(owner,id,token,0))
    XCTAssertEqual(try restarted.readEditorDraft(owner,id)?["state"] as? String,"applied")
    var pending = d; pending["id"] = UUID().uuidString
    try restarted.saveEditorDraft(owner,id,pending)
    let bytes = try Data(contentsOf: folder.appendingPathComponent("editor-draft.json"))
    var current=try restarted.load(owner,id);current["futureField"]="preserved current project"
    _=try restarted.save(owner,current,expected:current["revision"] as! Int)
    let retainedManifestBefore=try Data(contentsOf:manifest)
    XCTAssertTrue(try restarted.retainEditorDraft(owner,id,pending["id"] as! String))
    XCTAssertEqual(try Data(contentsOf: folder.appendingPathComponent("retained-drafts/\(pending["id"] as! String).json")),bytes)
    XCTAssertEqual(try restarted.retainedEditorDrafts(owner,id).count,1)
    XCTAssertEqual(try Data(contentsOf: manifest),retainedManifestBefore)
    XCTAssertThrowsError(try restarted.acknowledgeEditorDraft(owner,id,pending["id"] as! String,0))
    try restarted.setOwner(other); XCTAssertThrowsError(try restarted.readEditorDraft(owner,id)); XCTAssertThrowsError(try restarted.retainedEditorDrafts(owner,id))
  }
  func testDamagedDraftAndConflictingArchiveAreNeverReplaced() throws {
    let (store,p) = try setupProject(); let id=p["id"] as! String; let folder=try store.folder(owner,id)
    let d=draft(p);try store.saveEditorDraft(owner,id,d)
    let archives=folder.appendingPathComponent("retained-drafts");try FileManager.default.createDirectory(at: archives,withIntermediateDirectories:true)
    let conflict=archives.appendingPathComponent("\(d["id"] as! String).json");let bytes=Data("existing conflicting draft".utf8);try bytes.write(to:conflict)
    XCTAssertThrowsError(try store.retainEditorDraft(owner,id,d["id"] as! String));XCTAssertEqual(try Data(contentsOf:conflict),bytes)
    let journal=folder.appendingPathComponent("editor-draft.json");let damaged=Data("damaged draft".utf8);try damaged.write(to:journal)
    XCTAssertThrowsError(try store.readEditorDraft(owner,id));XCTAssertThrowsError(try store.saveEditorDraft(owner,id,d));XCTAssertEqual(try Data(contentsOf:journal),damaged)
    var wrong=d;wrong["ownerId"]=other;XCTAssertThrowsError(try store.saveEditorDraft(owner,id,wrong))
  }
  func testTopOverlayAndBottomCaptionAreBothRenderedAndSourcesRetained() async throws {
    let (store,initial)=try setupProject();var p=initial;let id=p["id"] as! String
    for shot in p["shots"] as! [StudioJSON] {p=try await take(store,p,shot["id"] as! String,"red")}
    let takes=p["takes"] as! [StudioJSON]
    let sourceBytes=try takes.map {try Data(contentsOf:store.mediaURL(owner,id,$0["file"] as! String))}
    var shots=p["shots"] as! [StudioJSON];for i in shots.indices {shots[i]["overlayText"]="TOP AUTHORED TEXT";shots[i]["onScreen"]="NOT RENDERED FILMING NOTES"}
    p["shots"]=shots;p=try store.save(owner,p,expected:p["revision"] as! Int)
    p=try await StudioMedia.export(store,owner,id);let result=(p["exports"] as! [StudioJSON]).last!
    XCTAssertEqual(result["status"] as? String,"done")
    let recipe=try JSONSerialization.jsonObject(with:Data(contentsOf:store.mediaURL(owner,id,"exports/\(result["id"] as! String).json"))) as! StudioJSON
    XCTAssertEqual((recipe["clips"] as! [StudioJSON])[0]["overlayText"] as? String,"TOP AUTHORED TEXT")
    let generator=AVAssetImageGenerator(asset:AVURLAsset(url:try store.mediaURL(owner,id,result["file"] as! String)));generator.appliesPreferredTrackTransform=true
    let image=try generator.copyCGImage(at:CMTime(seconds:1,preferredTimescale:600),actualTime:nil)
    let frame=XCTAttachment(image:UIImage(cgImage:image));frame.name="Native rendered top overlay and bottom caption";frame.lifetime = .keepAlways;add(frame)
    let movie=XCTAttachment(contentsOfFile:try store.mediaURL(owner,id,result["file"] as! String));movie.name="SYNTHETIC-native-overlay-caption.mp4";movie.lifetime = .keepAlways;add(movie)
    var pixels=[UInt8](repeating:0,count:1080*1920*4)
    let context=CGContext(data:&pixels,width:1080,height:1920,bitsPerComponent:8,bytesPerRow:1080*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    context.draw(image,in:CGRect(x:0,y:0,width:1080,height:1920))
    func red(_ y:Int)->Int {Int(pixels[(y*1080+80)*4])}
    XCTAssertGreaterThan(red(960),180,"Untouched center retains synthetic red")
    XCTAssertGreaterThan(red(200),180,"Caption has no opaque purple panel")
    XCTAssertGreaterThan(red(1500),180,"Overlay background stays transparent")
    func brightPixels(_ lower:Int,_ upper:Int)->Int {
      var count=0
      for y in lower..<upper {for x in 90..<990 {let offset=(y*1080+x)*4;if pixels[offset]>190 && pixels[offset+1]>190 && pixels[offset+2]>190 {count+=1}}}
      return count
    }
    XCTAssertGreaterThan(brightPixels(150,530),100,"Bottom caption includes visible glyphs")
    XCTAssertGreaterThan(brightPixels(1390,1770),100,"Upper overlay includes visible glyphs")
    for (i,t) in takes.enumerated(){XCTAssertEqual(try Data(contentsOf:store.mediaURL(owner,id,t["file"] as! String)),sourceBytes[i])}
    // Existing saved caption choices stay intact when exporting without text.
    let savedShots=p["shots"] as! [StudioJSON]
    p=try await StudioMedia.export(store,owner,id,includeText:false)
    let clean=(p["exports"] as! [StudioJSON]).last!
    let cleanRecipe=try JSONSerialization.jsonObject(with:Data(contentsOf:store.mediaURL(owner,id,"exports/\(clean["id"] as! String).json"))) as! StudioJSON
    XCTAssertEqual(cleanRecipe["includeText"] as? Bool,false)
    for clip in cleanRecipe["clips"] as! [StudioJSON] {
      XCTAssertEqual(clip["caption"] as? String,"");XCTAssertEqual(clip["overlayText"] as? String,"")
      XCTAssertTrue((clip["speechCues"] as! [StudioJSON]).isEmpty)
    }
    XCTAssertEqual(try JSONSerialization.data(withJSONObject:p["shots"]!,options:.sortedKeys),try JSONSerialization.data(withJSONObject:savedShots,options:.sortedKeys))
    let cleanGenerator=AVAssetImageGenerator(asset:AVURLAsset(url:try store.mediaURL(owner,id,clean["file"] as! String)));cleanGenerator.appliesPreferredTrackTransform=true
    let cleanImage=try cleanGenerator.copyCGImage(at:CMTime(seconds:1,preferredTimescale:600),actualTime:nil)
    context.draw(cleanImage,in:CGRect(x:0,y:0,width:1080,height:1920))
    XCTAssertEqual(brightPixels(150,530),0,"Clean output has no caption glyphs")
    XCTAssertEqual(brightPixels(1390,1770),0,"Clean output has no overlay glyphs")
    for (i,t) in takes.enumerated(){XCTAssertEqual(try Data(contentsOf:store.mediaURL(owner,id,t["file"] as! String)),sourceBytes[i])}
    var invalid=p;shots[0]["overlayText"]=String(repeating:"😀",count:71);invalid["shots"]=shots
    _=try store.save(owner,invalid,expected:p["revision"] as! Int)
    do {_=try await StudioMedia.export(store,owner,id);XCTFail("Oversized overlay accepted")}catch{}
    XCTAssertTrue(FileManager.default.fileExists(atPath:try store.mediaURL(owner,id,result["file"] as! String).path))
  }

  func testMeasuredAnalysisAndReversibleEffectsRenderActualMP4() async throws {
    let (store,initial)=try setupProject(shotCount:1); var p=initial; let id=p["id"] as! String
    p=try await take(store,p,(p["shots"] as! [StudioJSON])[0]["id"] as! String,"red")
    let original=(p["takes"] as! [StudioJSON])[0], takeID=original["id"] as! String
    let source=try store.mediaURL(owner,id,original["file"] as! String), bytes=try Data(contentsOf:source)
    p=try await StudioAnalysis.analyze(store,owner,id,takeID)
    let analysis=((p["takes"] as! [StudioJSON])[0]["analysis"] as! StudioJSON), audio=analysis["audio"] as! StudioJSON
    XCTAssertGreaterThan(audio["peak"] as! Double,0.05);XCTAssertLessThan(audio["peak"] as! Double,0.3)
    XCTAssertGreaterThan((audio["windows"] as! [StudioJSON]).count,20);XCTAssertEqual(analysis["inferenceCostUSD"] as? Int,0)
    var shots=p["shots"] as! [StudioJSON]
    shots[0]["renderEdits"]=[takeID:["removedRanges":[[0.8,1.3]],"zoom":1.08,"captionPosition":"top","framing":"fill","fadeSeconds":0.12,"gain":2.0,"noiseGateDB":-60.0]]
    p["shots"]=shots;p=try store.save(owner,p,expected:p["revision"] as! Int)
    p=try await StudioMedia.export(store,owner,id);let edited=(p["exports"] as! [StudioJSON]).last!
    XCTAssertEqual(edited["status"] as? String,"done");XCTAssertEqual(edited["duration"] as! Double,2.5,accuracy:0.2)
    XCTAssertEqual(try Data(contentsOf:source),bytes)
    let recipe=try JSONSerialization.jsonObject(with:Data(contentsOf:store.mediaURL(owner,id,"exports/\(edited["id"] as! String).json"))) as! StudioJSON
    XCTAssertEqual((recipe["clips"] as! [StudioJSON]).count,2)
    let url=try store.mediaURL(owner,id,edited["file"] as! String)
    let generator=AVAssetImageGenerator(asset:AVURLAsset(url:url));generator.appliesPreferredTrackTransform=true
    let image=try generator.copyCGImage(at:CMTime(seconds:0.5,preferredTimescale:600),actualTime:nil)
    var pixels=[UInt8](repeating:0,count:1080*1920*4)
    CGContext(data:&pixels,width:1080,height:1920,bitsPerComponent:8,bytesPerRow:1080*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!.draw(image,in:CGRect(x:0,y:0,width:1080,height:1920))
    var topGlyphs=0,bottomGlyphs=0
    for y in 150..<1770 {for x in 90..<990 {let i=(y*1080+x)*4;if pixels[i]>190 && pixels[i+1]>190 && pixels[i+2]>190 {if y<530{topGlyphs+=1};if y>=1390{bottomGlyphs+=1}}}}
    XCTAssertGreaterThan(topGlyphs,100);XCTAssertEqual(bottomGlyphs,0)
    let attachment=XCTAttachment(contentsOfFile:url);attachment.name="SYNTHETIC-Build27-reviewed-edits.mp4";attachment.lifetime = .keepAlways;add(attachment)
    // Undo through a later revision, retaining the source and edited export.
    shots=p["shots"] as! [StudioJSON];shots[0].removeValue(forKey:"renderEdits");p["shots"]=shots;p=try store.save(owner,p,expected:p["revision"] as! Int)
    p=try await StudioMedia.export(store,owner,id,includeText:false);let undone=(p["exports"] as! [StudioJSON]).last!
    XCTAssertEqual(undone["duration"] as! Double,3,accuracy:0.2);XCTAssertEqual(try Data(contentsOf:source),bytes);XCTAssertTrue(FileManager.default.fileExists(atPath:url.path))
    let measurement:StudioJSON=["environment":"iOS Simulator; synthetic signal fixture, not creator-quality or physical acceptance","analysisSeconds":analysis["processingSeconds"]!,"editedExportSeconds":edited["processingSeconds"]!,"undoExportSeconds":undone["processingSeconds"]!,"externalInferenceUSD":0,"originalBytesRetained":true,"outputDurationSeconds":edited["duration"]!]
    let receipt=XCTAttachment(data:try JSONSerialization.data(withJSONObject:measurement,options:.sortedKeys),uniformTypeIdentifier:"public.json");receipt.name="Build27-measured-editing-benchmark.json";receipt.lifetime = .keepAlways;add(receipt)
  }
  func testEditingInstructionValidationAndForeignOwnerAnalysis() async throws {
    XCTAssertEqual(try StudioAnalysis.keep(0,10,[[2,3],[5,6]]).map{[$0.0,$0.1]},[[0,2],[3,5],[6,10]])
    XCTAssertThrowsError(try StudioAnalysis.keep(0,10,[[0,10]]))
    XCTAssertThrowsError(try StudioAnalysis.renderSettings(["zoom":99]))
    let (store,p)=try setupProject(shotCount:1);try store.setOwner(other)
    do{_=try await StudioAnalysis.analyze(store,owner,p["id"] as! String,UUID().uuidString);XCTFail("Foreign owner analyzed")}catch{}
  }

  func testMeasuredQuietWindowsAndExportOnlyNoiseGate() async throws {
    let (store,initial)=try setupProject(shotCount:1);var p=initial;let id=p["id"] as! String
    p=try await take(store,p,(p["shots"] as! [StudioJSON])[0]["id"] as! String,"pause")
    let take=(p["takes"] as! [StudioJSON])[0],file=try store.mediaURL(owner,id,take["file"] as! String),bytes=try Data(contentsOf:file)
    p=try await StudioAnalysis.analyze(store,owner,id,take["id"] as! String)
    let audio=((p["takes"] as! [StudioJSON])[0]["analysis"] as! StudioJSON)["audio"] as! StudioJSON
    let windows=audio["windows"] as! [StudioJSON]
    let quiet=windows.filter{($0["start"] as! Double)>2.4 && ($0["end"] as! Double)<3.6}
    XCTAssertFalse(quiet.isEmpty);XCTAssertTrue(quiet.allSatisfy{($0["rmsDB"] as! Double)<(-50)})
    let voice=windows.filter{($0["start"] as! Double)>1.2 && ($0["end"] as! Double)<1.8}
    XCTAssertTrue(voice.allSatisfy{($0["rmsDB"] as! Double)>(-25)})
    let dest=try store.mediaURL(owner,id,"exports/\(UUID().uuidString).wav")
    try store.prepare(dest.deletingLastPathComponent())
    _=try await StudioAudioRender.process(file,destination:dest,gain:2,gateDB:-45,store:store,owner:owner)
    let pcm=try AVAudioFile(forReading:dest),buffer=AVAudioPCMBuffer(pcmFormat:pcm.processingFormat,frameCapacity:AVAudioFrameCount(pcm.length))!
    try pcm.read(into:buffer);let values=buffer.floatChannelData![0],rate=pcm.processingFormat.sampleRate
    func rms(_ start:Double,_ end:Double)->Double{let a=Int(start*rate),b=min(Int(end*rate),Int(buffer.frameLength));var sum=0.0;for i in a..<b{sum+=Double(values[i]*values[i])};return sqrt(sum/Double(b-a))}
    XCTAssertLessThan(rms(2.5,3.5),0.0005,"Quiet signal attenuated after release")
    XCTAssertGreaterThan(rms(1.2,1.8),0.25,"Loud signal preserved and normalized")
    let peak=(0..<Int(buffer.frameLength)).map{abs(values[$0])}.max()!;XCTAssertLessThanOrEqual(peak,0.891)
    XCTAssertEqual(try Data(contentsOf:file),bytes)
  }

}
