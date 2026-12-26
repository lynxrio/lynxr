import ExpoModulesCore
import AVFoundation
import DeviceCheck
import Speech
import UIKit

public final class LynxrStudioModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LynxrStudio")
    AsyncFunction("setOwner") { (owner: String?) in
      StudioMedia.cancelAll()
      try StudioStore.shared.setOwner(owner)
      DispatchQueue.main.async { StudioHandoff.shared.accountChanged(); CreatorAvatar.shared.accountChanged(); VoiceCalibration.shared.cancel(); StudioVoice.shared.cancel(); StudioPicker.shared.accountChanged(); NotificationCenter.default.post(name: Notification.Name("LynxrStudioAccountChanged"), object: nil, userInfo: ["owner": owner ?? ""]) }
    }
    AsyncFunction("deleteOwnerData") { (owner: String) in
      try StudioStore.shared.deleteOwnerData(owner)
      StudioStrips.forget(owner); StudioCopies.forget(owner); StudioWords.forget()
      DispatchQueue.main.async { StudioHandoff.shared.accountChanged(); CreatorAvatar.shared.accountChanged(); VoiceCalibration.shared.cancel(); StudioVoice.shared.cancel(); StudioPicker.shared.accountChanged(); NotificationCenter.default.post(name: Notification.Name("LynxrStudioAccountChanged"), object: nil, userInfo: ["owner": ""]) }
    }
    AsyncFunction("voiceSnapshot") { (owner: String) async throws -> String in try self.json(await VoiceCalibration.shared.snapshot(owner)) }
    AsyncFunction("voiceStart") { (owner: String, slot: Int, consent: Bool) async throws -> String in try self.json(await VoiceCalibration.shared.start(owner, slot: slot, consent: consent)) }
    AsyncFunction("voiceStop") { (owner: String) async throws -> String in try self.json(await VoiceCalibration.shared.stop(owner)) }
    AsyncFunction("voiceAnalyze") { (owner: String, consent: Bool) async throws -> String in try self.json(await VoiceCalibration.shared.analyze(owner, consent: consent)) }
    AsyncFunction("voiceCancel") { (owner: String) async throws in try await VoiceCalibration.shared.cancel(owner) }
    AsyncFunction("voiceDeleteRecordings") { (owner: String) async throws -> String in try self.json(await VoiceCalibration.shared.deleteRecordings(owner)) }
    AsyncFunction("voiceSaveSummary") { (owner: String, summary: String, recordingIDs: [String]) async throws -> String in try self.json(await VoiceCalibration.shared.saveSummary(owner, json: summary, recordingIDs: recordingIDs)) }
    AsyncFunction("voiceDeleteAll") { (owner: String) async throws -> String in try self.json(await VoiceCalibration.shared.deleteAll(owner)) }
    AsyncFunction("chooseAvatar") { (owner: String) async throws -> String? in try await CreatorAvatar.shared.choose(owner) }
    AsyncFunction("poppedAvatar") { (saved: String) async -> String? in await CreatorAvatar.popped(saved) }
    AsyncFunction("recoverLocalOwner") { (owner: String, previous: String) in try StudioStore.shared.recoverLocalOwner(owner, previous) }
    AsyncFunction("list") { (owner: String) in try self.json(StudioStore.shared.list(owner)) }
    AsyncFunction("load") { (owner: String, id: String) async throws -> String in try self.json(await StudioStore.shared.recover(owner, id)) }
    AsyncFunction("save") { (owner: String, raw: String, expected: Int) in
      guard let value = try JSONSerialization.jsonObject(with: Data(raw.utf8)) as? StudioJSON else { throw StudioError("Invalid project.") }
      return try self.json(StudioStore.shared.save(owner, value, expected: expected))
    }
    AsyncFunction("importMedia") { (owner: String, project: String, shot: String, sourceURI: String) async throws -> String in
      guard let source = URL(string: sourceURI), source.isFileURL else { throw StudioError("Choose a local video file.") }
      return try self.json(await StudioStore.shared.importMedia(owner, project, shot, source: source))
    }
    AsyncFunction("importAudio") { (owner: String, project: String, uri: String, expected: Int, agreed: Bool) async throws -> String in
      guard let source = URL(string: uri), source.isFileURL else { throw StudioError("Choose a local audio file.") }
      return try self.json(await StudioAudio.importTrack(StudioStore.shared, owner, project, source: source, expected: expected, agreed: agreed))
    }
    AsyncFunction("analyzeTake") { (owner: String, project: String, take: String) async throws -> String in
      try self.json(await StudioAnalysis.analyze(StudioStore.shared, owner, project, take))
    }
    AsyncFunction("transcribe") { (owner: String, project: String, shot: String, take: String) async throws -> String in
      try self.json(await StudioSpeech.transcribe(StudioStore.shared, owner, project, shot, take))
    }
    AsyncFunction("transcribeRoll") { (owner: String, project: String, take: String) async throws -> String in
      try self.json(await StudioSpeech.transcribeRoll(StudioStore.shared, owner, project, take))
    }
    AsyncFunction("uri") { (owner: String, id: String, file: String) in try StudioStore.shared.mediaURL(owner, id, file).absoluteString }
    AsyncFunction("readEditorDraft") { (owner: String, id: String) -> String? in
      guard let value = try StudioStore.shared.readEditorDraft(owner, id) else { return nil }
      return try self.json(value)
    }
    AsyncFunction("saveEditorDraft") { (owner: String, id: String, raw: String) in
      guard raw.utf8.count <= 128000, let value = try JSONSerialization.jsonObject(with: Data(raw.utf8)) as? StudioJSON else { throw StudioError("Invalid editing draft.") }
      try StudioStore.shared.saveEditorDraft(owner, id, value)
    }
    AsyncFunction("acknowledgeEditorDraft") { (owner: String, id: String, token: String, revision: Int) in
      try StudioStore.shared.acknowledgeEditorDraft(owner, id, token, revision)
    }
    AsyncFunction("retainEditorDraft") { (owner: String, id: String, token: String) in try StudioStore.shared.retainEditorDraft(owner, id, token) }
    AsyncFunction("retainedEditorDrafts") { (owner: String, id: String) in try self.json(StudioStore.shared.retainedEditorDrafts(owner, id)) }
    AsyncFunction("exportMovieWithOptions") { (owner: String, id: String, includeText: Bool) async throws -> String in try self.json(await StudioMedia.export(StudioStore.shared, owner, id, includeText: includeText)) }
    AsyncFunction("exportMovie") { (owner: String, id: String) async throws -> String in try self.json(await StudioMedia.export(StudioStore.shared, owner, id)) }
    AsyncFunction("exportTimeline") { (owner: String, id: String, plan: String) async throws -> String in try self.json(await StudioMedia.exportTimeline(StudioStore.shared, owner, id, plan)) }
    AsyncFunction("filmstrip") { (owner: String, project: String, file: String, every: Double, height: Int) async throws -> String in
      try self.json(await StudioStrips.strip(StudioStore.shared, owner, project, file, every: every, height: height))
    }
    AsyncFunction("filterFrames") { (owner: String, project: String, file: String, at: Double) async throws -> String in try self.json(await StudioStrips.filters(StudioStore.shared, owner, project, file, at: at)) }
    AsyncFunction("drawWords") { (spec: String) in try self.json(StudioWords.draw(spec)) }
    AsyncFunction("importSound") { (owner: String, project: String, uri: String) async throws -> String in
      guard let source = URL(string: uri), source.isFileURL else { throw StudioError("Choose a local audio file.") }
      return try self.json(await StudioClips.importSound(StudioStore.shared, owner, project, source: source))
    }
    AsyncFunction("startVoice") { (owner: String, project: String) async throws -> String in try self.json(await StudioVoice.shared.start(owner, project)) }
    AsyncFunction("stopVoice") { (owner: String, project: String) async throws -> String in try self.json(await StudioVoice.shared.stop(owner, project)) }
    AsyncFunction("cancelVoice") { () async in await MainActor.run { StudioVoice.shared.cancel() } }
    AsyncFunction("reverseClip") { (owner: String, project: String, file: String, start: Double, end: Double) async throws -> String in
      try self.json(await StudioClips.reverse(StudioStore.shared, owner, project, file, start, end))
    }
    AsyncFunction("pickVideos") { (owner: String, limit: Int) async throws -> String in try self.json(await StudioPicker.shared.choose(owner, limit: limit)) }
    AsyncFunction("shareVideo") { (owner: String, id: String, exportID: String) async throws -> String in
      try await StudioHandoff.shared.share(owner, id, exportID)
    }
    AsyncFunction("saveVideo") { (owner: String, id: String, exportID: String) async throws -> String in
      try await StudioHandoff.shared.save(owner, id, exportID)
    }
    AsyncFunction("thud") { (strength: Double, kind: String) in await MainActor.run { StudioHaptics.thud(strength, kind) } }
    AsyncFunction("haptic") { (kind: String) in await MainActor.run { StudioHaptics.play(kind) } }
    AsyncFunction("cancelExport") { StudioMedia.cancelAll() }
    // Apple's one-time token for this phone, which says nothing about whose it is. For one request only: never kept or logged.
    AsyncFunction("phoneToken") { () async -> String? in
      guard DCDevice.current.isSupported else { return nil }
      return try? await DCDevice.current.generateToken().base64EncodedString()
    }
    AsyncFunction("freeBytes") { StudioStore.shared.availableBytes() }
    AsyncFunction("permissions") { () async -> Bool in
      let video = await AVCaptureDevice.requestAccess(for: .video)
      let audio = await AVCaptureDevice.requestAccess(for: .audio)
      return video && audio
    }
    AsyncFunction("speechPermission") { () async -> String in
      let status = await withCheckedContinuation { (c: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
      switch status {
      case .authorized:
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US")), recognizer.isAvailable, recognizer.supportsOnDeviceRecognition else { return "unavailable" }
        return "authorized"
      case .denied: return "denied"
      case .restricted: return "restricted"
      case .notDetermined: return "notDetermined"
      @unknown default: return "denied"
      }
    }
    #if DEBUG
    // Only fixed locally injected fixtures; no arbitrary filesystem importer in the shipping bridge.
    AsyncFunction("syntheticTake") { (owner: String, id: String, shot: String, color: String) async throws -> String in
      guard ["red", "green", "blue"].contains(color) else { throw StudioError("Unknown synthetic fixture.") }
      let record = try StudioStore.shared.beginCapture(owner, id, shot, kind: "synthetic_fixture")
      let source = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("StudioSynthetic/\(color).mp4")
      let target = try StudioStore.shared.mediaURL(owner, id, record["file"] as! String)
      do {
        try FileManager.default.copyItem(at: source, to: target)
        return try self.json(await StudioStore.shared.finishCapture(owner, id, record, kind: "synthetic_fixture", interrupted: false))
      } catch { StudioStore.shared.setCaptureLive(record["takeId"] as! String, false); throw error }
    }
    #endif
    // The camera stays first: a view asked for without a name is the first one here.
    View(StudioCameraView.self) {
      Events("onState", "onVoice")
      Prop("ownerId") { (view, value: String) in view.ownerId = value }
      Prop("projectId") { (view, value: String) in view.projectId = value }
      Prop("shotId") { (view, value: String) in view.shotId = value }
      Prop("facing") { (view, value: String) in view.facing = value }
      Prop("zoom") { (view, value: Double?) in view.zoom = max(0.1, value ?? 1) }
      Prop("recording") { (view, value: Bool) in view.wantsRecording = value }
      Prop("voiceFollow") { (view, value: Bool) in view.voiceFollow = value }
      // Just under ten minutes, so the last frames never tip a full recording past the 600 second limits.
      Prop("maxSeconds") { (view, value: Double?) in view.maxSeconds = min(599.5, max(1, value ?? 180)) }
    }
    View(ShapeMaskView.self) {}
    View(DarkGlassView.self) {}
    View(StudioPlayerView.self) {
      Events("onState", "onTime", "onEnd")
      Prop("ownerId") { (view, value: String) in view.ownerId = value }
      Prop("projectId") { (view, value: String) in view.projectId = value }
      Prop("plan") { (view, value: String) in view.plan = value }
      Prop("playing") { (view, value: Bool) in view.playing = value }
      OnViewDidUpdateProps { view in view.apply() }
      AsyncFunction("seek") { (view: StudioPlayerView, time: Double, exact: Bool) in view.seek(time, exact) }
    }
  }
  private func json(_ value: Any) throws -> String { String(data: try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]), encoding: .utf8)! }
}
