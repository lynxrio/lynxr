import Foundation
import AVFoundation
import UIKit
import Speech

/// Optional audio only. Existing on-device recognition; no network, biometrics or training uploads.
@MainActor final class VoiceCalibration: NSObject, AVAudioRecorderDelegate {
  static let shared = VoiceCalibration()
  private struct Capture { let owner: String; let slot: Int; let file: String; let recorder: AVAudioRecorder }
  private var capture: Capture?
  private var analysis: UUID?
  private var observers: [NSObjectProtocol] = []
  private let store: StudioStore
  init(store: StudioStore = .shared) {
    self.store = store
    super.init()
    for name in [UIApplication.willResignActiveNotification, AVAudioSession.interruptionNotification] {
      observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        Task { @MainActor in self?.cancel() }
      })
    }
  }
  func cancel() {
    if let current = capture {
      current.recorder.stop(); try? FileManager.default.removeItem(at: current.recorder.url)
      capture = nil
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
    if analysis != nil { analysis = nil; StudioSpeech.cancelAll() }
  }
  func cancel(_ owner: String) throws { try store.check(owner); cancel() }
  private func folder(_ owner: String) throws -> URL {
    try store.check(owner); try store.validID(owner)
    let dir = store.root.appendingPathComponent(owner, isDirectory: true).appendingPathComponent("VoiceCalibration", isDirectory: true)
    guard dir.standardizedFileURL.path == dir.resolvingSymlinksInPath().path else { throw StudioError("Linked calibration folders are unavailable.") }
    try store.prepare(dir); return dir
  }
  private func read(_ owner: String) throws -> StudioJSON {
    let path = try folder(owner).appendingPathComponent("calibration.json")
    guard FileManager.default.fileExists(atPath: path.path) else { return ["version": 1, "recordings": [StudioJSON]()] }
    guard let data = try JSONSerialization.jsonObject(with: Data(contentsOf: path)) as? StudioJSON, data["version"] as? Int == 1,
      let rows = data["recordings"] as? [StudioJSON], rows.count <= 3 else { throw StudioError("Calibration data needs recovery. Your recordings are retained.") }
    if let summary = data["summary"] { guard let summary = summary as? StudioJSON else { throw StudioError("Calibration summary is incompatible. Your recordings are retained.") }; try Self.validateSummary(summary) }
    return data
  }
  private func write(_ owner: String, _ value: StudioJSON) throws {
    try store.check(owner)
    let path = try folder(owner).appendingPathComponent("calibration.json")
    try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]).write(to: path, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
  private func audioURL(_ owner: String, _ file: String) throws -> URL {
    guard file.hasSuffix(".m4a"), UUID(uuidString: String(file.dropLast(4))) != nil else { throw StudioError("Invalid calibration recording.") }
    let path = try folder(owner).appendingPathComponent(file)
    guard path.standardizedFileURL.path == path.resolvingSymlinksInPath().path else { throw StudioError("Linked recordings are unavailable.") }
    return path
  }
  func snapshot(_ owner: String) throws -> StudioJSON {
    var value = try read(owner)
    // File paths never cross the bridge. IDs are local recording identifiers only.
    value["recordings"] = (value["recordings"] as! [StudioJSON]).map { row -> StudioJSON in
      var publicRow = row; publicRow.removeValue(forKey: "file"); return publicRow
    }
    value["recording"] = capture?.owner == owner
    value["analyzing"] = analysis != nil
    return value
  }
  func start(_ owner: String, slot: Int, consent: Bool) async throws -> StudioJSON {
    try store.check(owner)
    guard consent, (0..<3).contains(slot) else { throw StudioError("Confirm local recording and choose one of the three hooks.") }
    guard capture == nil, analysis == nil, !store.mediaBusy() else { throw StudioError("Finish recording, export or recognition before calibrating your voice.") }
    let allowed = await AVCaptureDevice.requestAccess(for: .audio)
    try store.check(owner)
    guard allowed else { throw StudioError("Allow microphone access in Settings to record. Calibration is optional.") }
    guard UIApplication.shared.applicationState == .active else { throw StudioError("Return to Lynxr and start recording again.") }
    guard capture == nil, analysis == nil, !store.mediaBusy() else { throw StudioError("Another recording or recognition is active. Try again after it finishes.") }
    _ = try read(owner)
    let file = UUID().uuidString + ".m4a", url = try audioURL(owner, file)
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker]); try session.setActive(true)
    do {
      let recorder = try AVAudioRecorder(url: url, settings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1, AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue])
      recorder.delegate = self
      capture = Capture(owner: owner, slot: slot, file: file, recorder: recorder)
      guard recorder.record(forDuration: 45) else { throw StudioError("Microphone recording could not start. Try again.") }
    } catch { cancel(); throw error }
    return try snapshot(owner)
  }
  @discardableResult func stop(_ owner: String) throws -> StudioJSON {
    try store.check(owner)
    guard let current = capture, current.owner == owner else { throw StudioError("No calibration recording is active. Record the hook again if it was interrupted.") }
    capture = nil; current.recorder.stop()
    defer { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
    do {
      let audio = try AVAudioFile(forReading: current.recorder.url)
      let duration = Double(audio.length) / audio.processingFormat.sampleRate
      guard duration.isFinite, duration >= 1, duration <= 46 else { throw StudioError("Record at least one second of your hook and try again.") }
      var value = try read(owner), rows = value["recordings"] as! [StudioJSON]
      let previous = rows.first(where: { $0["slot"] as? Int == current.slot })
      rows.removeAll { $0["slot"] as? Int == current.slot }
      rows.append(["id": UUID().uuidString, "slot": current.slot, "file": current.file, "duration": duration, "recordedAt": ISO8601DateFormatter().string(from: Date()), "localConsent": "voice-local-v1"])
      value["recordings"] = rows; try write(owner, value)
      if let old = previous?["file"] as? String { try? FileManager.default.removeItem(at: audioURL(owner, old)) }
      return try snapshot(owner)
    } catch { try? FileManager.default.removeItem(at: current.recorder.url); throw error }
  }
  func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {
    guard let current = capture, current.recorder === recorder else { return }
    if flag { _ = try? stop(current.owner) } else { cancel() }
  }
  func analyze(_ owner: String, consent: Bool) async throws -> StudioJSON {
    try store.check(owner)
    guard consent, capture == nil, analysis == nil, !store.mediaBusy() else { throw StudioError("Confirm on-device analysis and finish other media work first.") }
    var value = try read(owner), rows = value["recordings"] as! [StudioJSON]
    guard rows.count == 3, Set(rows.compactMap { $0["slot"] as? Int }) == Set(0..<3) else { throw StudioError("Record all three hooks before analyzing your pace.") }
    let authorization = await withCheckedContinuation { (c: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
    try store.check(owner)
    guard authorization == .authorized else { throw StudioError("Speech Recognition permission is required for optional on-device calibration. No audio was uploaded.") }
    for _ in 0..<20 {
      if UIApplication.shared.applicationState == .active { break }
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    guard UIApplication.shared.applicationState == .active, capture == nil, analysis == nil, !store.mediaBusy() else { throw StudioError("Return to Lynxr and retry calibration after other media work finishes.") }
    let token = UUID(); analysis = token
    defer { if analysis == token { analysis = nil } }
    for index in rows.indices {
      guard analysis == token else { throw StudioError("Calibration analysis was interrupted. Recordings are retained.") }
      guard let file = rows[index]["file"] as? String, let duration = rows[index]["duration"] as? Double else { throw StudioError("Calibration recording is unavailable.") }
      let cues = try await StudioSpeech.recognize(store, owner, url: audioURL(owner, file), duration: duration)
      try store.check(owner)
      guard analysis == token else { throw StudioError("Calibration analysis was interrupted. Recordings are retained.") }
      guard !cues.isEmpty else { throw StudioError("No meaningful speech was recognized. Record the hook again or use manual teleprompter speed.") }
      rows[index]["speech"] = ["engine": "apple_on_device", "locale": "en-US", "cues": cues]
      value["recordings"] = rows; try write(owner, value)
    }
    return try snapshot(owner)
  }
  func deleteRecordings(_ owner: String) throws -> StudioJSON {
    try store.check(owner)
    if capture?.owner == owner || analysis != nil { cancel() }
    var value = try read(owner)
    value["recordings"] = [StudioJSON]()
    try write(owner, value)
    // Keep an explicitly saved timing summary. Remove raw audio, including any
    // interrupted orphan captures, only inside this owner's private folder.
    for url in try FileManager.default.contentsOfDirectory(at: folder(owner), includingPropertiesForKeys: nil) where url.pathExtension == "m4a" {
      try FileManager.default.removeItem(at: url)
    }
    return try snapshot(owner)
  }
  func saveSummary(_ owner: String, json: String, recordingIDs: [String]) throws -> StudioJSON {
    try store.check(owner)
    guard capture == nil, analysis == nil, let bytes = json.data(using: .utf8), bytes.count <= 4096,
      let summary = try JSONSerialization.jsonObject(with: bytes) as? StudioJSON else { throw StudioError("Finish calibration before saving its timing estimate.") }
    var value = try read(owner)
    let rows = value["recordings"] as! [StudioJSON]
    guard rows.count == 3, Set(recordingIDs).count == 3, Set(rows.compactMap { $0["id"] as? String }) == Set(recordingIDs),
      rows.allSatisfy({ ($0["speech"] as? StudioJSON)?["engine"] as? String == "apple_on_device" }) else { throw StudioError("Calibration recordings changed. Analyze all three hooks again.") }
    try Self.validateSummary(summary)
    value["summary"] = summary
    try write(owner, value)
    return try snapshot(owner)
  }
  static func validateSummary(_ s: StudioJSON) throws {
    let keys: Set<String> = ["version", "kind", "measuredAt", "hooks", "recognizedWords", "durationSeconds", "speechSeconds", "pauseSeconds", "suggestedWpm", "deliveryPreference", "pronunciationPreference"]
    guard Set(s.keys) == keys, s["version"] as? Int == 1, s["kind"] as? String == "on_device_timing_estimate", s["hooks"] as? Int == 3,
      let at = s["measuredAt"] as? String, ISO8601DateFormatter().date(from: at) != nil || isoFractionalDate(at) != nil,
      let words = s["recognizedWords"] as? Int, (9...2000).contains(words),
      let duration = s["durationSeconds"] as? Double, duration.isFinite, (3...138).contains(duration),
      let speech = s["speechSeconds"] as? Double, speech.isFinite, speech > 0, speech <= duration,
      let pauses = s["pauseSeconds"] as? Double, pauses.isFinite, pauses >= 0, pauses <= duration, abs(duration - speech - pauses) < 0.03,
      let wpm = s["suggestedWpm"] as? Int, (60...240).contains(wpm),
      ["deliveryPreference", "pronunciationPreference"].allSatisfy({ (s[$0] as? String).map { $0.utf16.count <= 300 } == true }) else { throw StudioError("Calibration timing summary is incompatible. Analyze your hooks again.") }
  }
  private static func isoFractionalDate(_ value: String) -> Date? {
    let formatter = ISO8601DateFormatter(); formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter.date(from: value)
  }
  func deleteAll(_ owner: String) throws -> StudioJSON {
    try store.check(owner)
    if capture?.owner == owner || analysis != nil { cancel() }
    let dir = try folder(owner)
    try FileManager.default.removeItem(at: dir)
    return try snapshot(owner)
  }
}
