import AVFoundation
import ExpoModulesCore
import UIKit

final class StudioCameraView: ExpoView, AVCaptureFileOutputRecordingDelegate {
  private static let simulatorUnavailable = "A camera and microphone are required. Simulator capture is unavailable; test recording on an iPhone."
  private static var runtimeFailureMessage: String {
    #if targetEnvironment(simulator)
    return simulatorUnavailable
    #else
    return "Camera stopped. Reopen the project to recover retained media."
    #endif
  }
  let onState = EventDispatcher()
  var ownerId = ""
  var projectId = ""
  var shotId = ""
  var facing = "front" { didSet { if oldValue != facing { configure(); setNeedsLayout() } } }
  var wantsRecording = false { didSet { wantsRecording ? start() : stop(interrupted: false) } }
  private let session = AVCaptureSession()
  private let output = AVCaptureMovieFileOutput()
  private let queue = DispatchQueue(label: "io.lynxr.studio.camera")
  private var preview: AVCaptureVideoPreviewLayer!
  private var record: StudioJSON?
  private var recordOwner = ""
  private var recordProject = ""
  private var interrupted = false
  private var observer: NSObjectProtocol?
  private var accountObserver: NSObjectProtocol?
  private var interruptionObserver: NSObjectProtocol?
  private var runtimeObserver: NSObjectProtocol?
  private var resumeObserver: NSObjectProtocol?
  private var foregroundObserver: NSObjectProtocol?
  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    preview = AVCaptureVideoPreviewLayer(session: session); preview.videoGravity = .resizeAspectFill; layer.addSublayer(preview)
    observer = NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.stop(interrupted: true) }
    accountObserver = NotificationCenter.default.addObserver(forName: Notification.Name("LynxrStudioAccountChanged"), object: nil, queue: .main) { [weak self] note in
      guard let self = self, self.ownerId != note.userInfo?["owner"] as? String else { return }
      self.stop(interrupted: true); self.queue.async { [weak self] in self?.session.stopRunning() }
    }
    resumeObserver = NotificationCenter.default.addObserver(forName: AVCaptureSession.interruptionEndedNotification, object: session, queue: .main) { [weak self] _ in self?.configure() }
    foregroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.configure() }
    interruptionObserver = NotificationCenter.default.addObserver(forName: AVCaptureSession.wasInterruptedNotification, object: session, queue: .main) { [weak self] _ in self?.stop(interrupted: true); self?.emit("error", "Camera interrupted. Retained takes remain in your project; reopen recording to continue.") }
    runtimeObserver = NotificationCenter.default.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: .main) { [weak self] _ in self?.stop(interrupted: true); self?.emit("error", Self.runtimeFailureMessage) }
  }
  deinit { if let observer = observer { NotificationCenter.default.removeObserver(observer) }; if let observer = accountObserver { NotificationCenter.default.removeObserver(observer) }; if let observer = interruptionObserver { NotificationCenter.default.removeObserver(observer) }; if let observer = runtimeObserver { NotificationCenter.default.removeObserver(observer) }; if let observer = resumeObserver { NotificationCenter.default.removeObserver(observer) }; if let observer = foregroundObserver { NotificationCenter.default.removeObserver(observer) } }
  override func layoutSubviews() {
    super.layoutSubviews(); preview.frame = bounds
    if let c = preview.connection, c.isVideoOrientationSupported { c.videoOrientation = .portrait; if c.isVideoMirroringSupported { c.automaticallyAdjustsVideoMirroring = false; c.isVideoMirrored = facing == "front" } }
  }
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { configure() } else { stop(interrupted: true); queue.async { [weak self] in self?.session.stopRunning() } }
  }
  private func emit(_ state: String, _ message: String? = nil) {
    DispatchQueue.main.async { [weak self] in self?.onState(["state": state, "message": message ?? ""]) }
  }
  private func configure() {
    guard window != nil else { return }
    #if targetEnvironment(simulator)
    // Do not initialize an unsupported capture session: its later runtime
    // notification can overwrite the useful Simulator explanation.
    emit("error", Self.simulatorUnavailable)
    #else
    guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized, AVCaptureDevice.authorizationStatus(for: .audio) == .authorized else {
      emit("error", "Allow camera and microphone access in Settings to record."); return
    }
    queue.async { [weak self] in
      guard let self = self, !self.output.isRecording, self.record == nil else { return }
      do { try StudioStore.shared.check(self.ownerId) }
      catch { self.emit("error", "Your account changed. Reopen recording from your project."); return }
      self.session.beginConfiguration(); self.session.sessionPreset = .hd1920x1080
      for input in self.session.inputs { self.session.removeInput(input) }
      do {
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: self.facing == "front" ? .front : .back), let mic = AVCaptureDevice.default(for: .audio) else { throw StudioError("A camera and microphone are required. Simulator capture is unavailable; test recording on an iPhone.") }
        let camera = try AVCaptureDeviceInput(device: device); let audio = try AVCaptureDeviceInput(device: mic)
        guard self.session.canAddInput(camera), self.session.canAddInput(audio) else { throw StudioError("Camera is currently unavailable.") }
        self.session.addInput(camera); self.session.addInput(audio)
        if !self.session.outputs.contains(self.output) {
          guard self.session.canAddOutput(self.output) else { throw StudioError("Video recording is unavailable.") }; self.session.addOutput(self.output)
        }
        self.session.commitConfiguration(); self.session.startRunning()
        if self.session.isRunning && !self.session.isInterrupted { self.emit("ready") }
        else { self.emit("error", "Camera is unavailable or interrupted. Close other camera apps, then reopen recording.") }
      } catch { self.session.commitConfiguration(); self.emit("error", error.localizedDescription) }
    }
    #endif
  }
  private func start() {
    let owner = ownerId, project = projectId, shot = shotId
    queue.async { [weak self] in
      guard let self = self else { return }
      do {
        try StudioStore.shared.check(owner)
        guard self.session.isRunning, !self.session.isInterrupted, !self.output.isRecording, self.record == nil else { throw StudioError("Camera is not ready. Allow camera and microphone access, then reopen recording.") }
        let record = try StudioStore.shared.beginCapture(owner, project, shot)
        self.record = record; self.recordOwner = owner; self.recordProject = project; self.interrupted = false
        if let connection = self.output.connection(with: .video) {
          if connection.isVideoOrientationSupported { connection.videoOrientation = .portrait }
          if connection.isVideoMirroringSupported { connection.automaticallyAdjustsVideoMirroring = false; connection.isVideoMirrored = false }
          if self.output.availableVideoCodecTypes.contains(.h264) { self.output.setOutputSettings([AVVideoCodecKey: AVVideoCodecType.h264], for: connection) }
        }
        self.output.maxRecordedDuration = CMTime(seconds: 180, preferredTimescale: 600)
        self.output.minFreeDiskSpaceLimit = 64 * 1024 * 1024
        self.output.startRecording(to: try StudioStore.shared.mediaURL(owner, project, record["file"] as! String), recordingDelegate: self)
      } catch { if let record = self.record { StudioStore.shared.setCaptureLive(record["takeId"] as! String, false); self.record = nil }; self.emit("error", error.localizedDescription) }
    }
  }
  private func stop(interrupted: Bool) {
    queue.async { [weak self] in
      guard let self = self else { return }
      if interrupted { self.interrupted = true }
      if self.output.isRecording { self.output.stopRecording() }
    }
  }
  func fileOutput(_ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL, from connections: [AVCaptureConnection]) { emit("recording") }
  func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo fileURL: URL, from connections: [AVCaptureConnection], error: Error?) {
    guard let record = record else { return }
    let owner = recordOwner, project = recordProject, interrupted = interrupted || error != nil
    self.record = nil
    Task {
      defer { StudioStore.shared.setCaptureLive(record["takeId"] as! String, false) }
      do { _ = try await StudioStore.shared.finishCapture(owner, project, record, kind: "camera", interrupted: interrupted); emit("saved", interrupted ? "Interrupted take retained. Review before selecting." : nil) }
      catch { emit("error", "Recording stopped. Reopen the project to recover retained media.") }
    }
  }
}
