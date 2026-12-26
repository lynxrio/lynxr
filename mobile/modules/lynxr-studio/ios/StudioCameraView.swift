import AVFoundation
import ExpoModulesCore
import Speech
import UIKit

/// Keep the preview on a UIView backing layer, above Expo's background layers.
private final class StudioPreviewView: UIView {
  override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
  var videoLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
}

/// Samples a downscaled copy of the camera stream so a black viewfinder is
/// reported truthfully instead of looking like a working preview. This is
/// diagnostic only: it never changes the recorded video.
private final class StudioFrameMonitor: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  private let lock = NSLock()
  private var frames = 0
  private var lumaSamples = 0
  private var peakLuma = 0.0

  var sampleCount: Int { lock.lock(); defer { lock.unlock() }; return frames }
  var hasLuma: Bool { lock.lock(); defer { lock.unlock() }; return lumaSamples > 0 }
  var peak: Double { lock.lock(); defer { lock.unlock() }; return peakLuma }
  func reset() { lock.lock(); frames = 0; lumaSamples = 0; peakLuma = 0; lock.unlock() }

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    var luma = 0.0
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    if let base = CVPixelBufferGetBaseAddress(buffer) {
      let width = CVPixelBufferGetWidth(buffer)
      let height = CVPixelBufferGetHeight(buffer)
      let rowBytes = CVPixelBufferGetBytesPerRow(buffer)
      if CVPixelBufferGetPixelFormatType(buffer) == kCVPixelFormatType_32BGRA, width > 0, height > 0 {
        let bytes = base.assumingMemoryBound(to: UInt8.self)
        var total = 0.0
        // Sample a fixed grid rather than every pixel; this is cheap and stable.
        let stepX = max(1, width / 16), stepY = max(1, height / 16)
        var count = 0
        for y in stride(from: 0, to: height, by: stepY) {
          for x in stride(from: 0, to: width, by: stepX) {
            let offset = y * rowBytes + x * 4
            let b = Double(bytes[offset]), g = Double(bytes[offset + 1]), r = Double(bytes[offset + 2])
            total += 0.114 * b + 0.587 * g + 0.299 * r
            count += 1
          }
        }
        if count > 0 { luma = total / Double(count) }
      }
    }
    let analysed = CVPixelBufferGetPixelFormatType(buffer) == kCVPixelFormatType_32BGRA
    CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
    lock.lock()
    frames += 1
    if analysed { lumaSamples += 1; if luma > peakLuma { peakLuma = luma } }
    lock.unlock()
  }
}

/// Feeds the live microphone stream from the capture session into on-device
/// speech recognition. Recognition is deliberately not a second audio session:
/// appending capture buffers avoids interrupting the take being recorded.
private final class StudioVoiceTranscriber: NSObject, AVCaptureAudioDataOutputSampleBufferDelegate {
  private let lock = NSLock()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var lastEmit = 0.0
  private var epoch = 0

  func start(locale: String, handler: @escaping (_ text: String, _ final: Bool, _ error: String) -> Void) -> Bool {
    stop()
    guard SFSpeechRecognizer.authorizationStatus() == .authorized,
          let recognizer = SFSpeechRecognizer(locale: Locale(identifier: locale)),
          recognizer.isAvailable, recognizer.supportsOnDeviceRecognition else { return false }
    let request = SFSpeechAudioBufferRecognitionRequest()
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = true
    request.taskHint = .dictation
    let epoch = lock.withLock { () -> Int in
      self.epoch += 1; self.request = request; self.lastEmit = 0
      return self.epoch
    }
    let task = recognizer.recognitionTask(with: request) { [weak self] result, error in
      guard let self = self, self.lock.withLock({ self.epoch }) == epoch else { return }
      if let result = result {
        let text = result.bestTranscription.formattedString
        let final = result.isFinal
        let now = ProcessInfo.processInfo.systemUptime
        let emit = self.lock.withLock { () -> Bool in
          guard final || now - self.lastEmit >= 0.15 else { return false }
          self.lastEmit = now
          return true
        }
        if emit { handler(text, final, "") }
      }
      if error != nil {
        handler("", true, "On-device speech recognition stopped. Scroll manually, or reopen recording to retry.")
        self.stop()
      }
    }
    let active = lock.withLock { () -> Bool in
      guard self.request === request else { return false }
      self.task = task
      return true
    }
    if !active { task.cancel() }
    return true
  }
  func stop() {
    let (request, task) = lock.withLock { () -> (SFSpeechAudioBufferRecognitionRequest?, SFSpeechRecognitionTask?) in
      self.epoch += 1
      let request = self.request, task = self.task
      self.request = nil; self.task = nil
      return (request, task)
    }
    request?.endAudio(); task?.cancel()
  }
  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard let request = lock.withLock({ self.request }),
          let description = CMSampleBufferGetFormatDescription(sampleBuffer) else { return }
    let format = AVAudioFormat(cmAudioFormatDescription: description)
    let frames = CMSampleBufferGetNumSamples(sampleBuffer)
    guard frames > 0, let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames)) else { return }
    pcm.frameLength = AVAudioFrameCount(frames)
    guard CMSampleBufferCopyPCMDataIntoAudioBufferList(sampleBuffer, at: 0, frameCount: Int32(frames), into: pcm.mutableAudioBufferList) == noErr else { return }
    request.append(pcm)
  }
}

final class StudioCameraView: ExpoView, AVCaptureFileOutputRecordingDelegate {
  private static let simulatorUnavailable = "A camera and microphone are required. Simulator capture is unavailable; test recording on an iPhone."
  private static var runtimeFailureMessage: String {
    #if targetEnvironment(simulator)
    return simulatorUnavailable
    #else
    return "Camera stopped. Reopen the project to recover retained media."
    #endif
  }
  private static let captureBlockedMessage = "Screen mirroring or screen recording is active, which stops the iPhone camera. Stop Screen Mirroring / Device Hub screen sharing or Screen Recording, then this preview starts automatically."
  private static let noFramesMessage = "No camera image arrived. Another app may be using the camera, or screen mirroring/recording may be active. Close other camera apps and stop screen sharing, then switch camera or reopen recording."
  private static func blankFramesMessage(_ facing: String) -> String {
    "The \(facing) camera is sending black frames. Check that its lens is not covered, or switch to the other camera. Screen mirroring can also cause this."
  }

  let onState = EventDispatcher()
  let onVoice = EventDispatcher()
  var ownerId = "" { didSet { scheduleConfigure(force: false) } }
  var projectId = "" { didSet { scheduleConfigure(force: false) } }
  var shotId = "" { didSet { scheduleConfigure(force: false) } }
  var facing = "front" { didSet { if oldValue != facing { scheduleConfigure(force: true); setNeedsLayout() } } }
  /// How close the picture is: 1 is the main lens as it is, below 1 is the wide one. It can change while filming.
  var zoom = 1.0 {
    didSet {
      guard oldValue != zoom else { return }
      let wanted = zoom
      queue.async { [weak self] in self?.zoomed = wanted; self?.applyZoom() }
    }
  }
  var wantsRecording = false { didSet { wantsRecording ? start() : stop(interrupted: false) } }
  var voiceFollow = false { didSet { if oldValue != voiceFollow { if voiceFollow { beginVoice() } else { voice.stop() } } } }
  /// How strong the natural filter is, from 0 (off) to 1. The recording stays as filmed; the take remembers it for the edit.
  var retouch = 0.0 {
    didSet {
      guard oldValue != retouch else { return }
      retouched.amount = retouch
      // Off takes its feed out of the camera altogether, so a phone that struggles with it is really rid of it.
      if (oldValue > 0) != (retouch > 0) { scheduleConfigure(force: true) }
    }
  }
  /// 180 seconds for one shot; up to 600 for a continuous recording.
  var maxSeconds = 180.0
  private let session = AVCaptureSession()
  private let output = AVCaptureMovieFileOutput()
  private let health = AVCaptureVideoDataOutput()
  private let monitor = StudioFrameMonitor()
  private let audioOutput = AVCaptureAudioDataOutput()
  private let voice = StudioVoiceTranscriber()
  private let queue = DispatchQueue(label: "io.lynxr.studio.camera")
  private let healthQueue = DispatchQueue(label: "io.lynxr.studio.camera.health")
  private let voiceQueue = DispatchQueue(label: "io.lynxr.studio.camera.voice")
  private let previewView = StudioPreviewView()
  private let retouched = StudioRetouchView(frame: .zero)
  private var preview: AVCaptureVideoPreviewLayer!
  private var record: StudioJSON?
  private var recordOwner = ""
  private var recordProject = ""
  private var interrupted = false
  private var configuredFacing: String?
  /// Read and written on `queue` only.
  private var zoomed = 1.0
  /// What the camera itself calls 1. A camera that starts at its wide lens counts from there. Read and written on `queue` only.
  private var mainLens = 1.0
  private var recordsHEVC = false
  private var startedAt: Double = 0
  private var healthChecked = false
  private var healthAvailable = false
  private var voiceAvailable = false
  private var observers: [NSObjectProtocol] = []

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    previewView.frame = bounds
    previewView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(previewView)
    retouched.frame = bounds
    retouched.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(retouched)
    preview = previewView.videoLayer
    preview.session = session
    preview.videoGravity = .resizeAspectFill
    preview.backgroundColor = UIColor.black.cgColor

    let center = NotificationCenter.default
    observers = [
      center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.stop(interrupted: true) },
      center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.scheduleConfigure(force: true) },
      center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.suspendForBackground() },
      center.addObserver(forName: Notification.Name("LynxrStudioAccountChanged"), object: nil, queue: .main) { [weak self] note in
        guard let self = self, self.ownerId != note.userInfo?["owner"] as? String else { return }
        self.stop(interrupted: true); self.queue.async { [weak self] in self?.session.stopRunning() }
      },
      center.addObserver(forName: UIScreen.capturedDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
        guard let self = self else { return }
        // Mirroring is not an AVCapture interruption. Never disable capture
        // merely because an authorized device viewer is connected.
        self.scheduleConfigure(force: false)
      },
      center.addObserver(forName: AVCaptureSession.interruptionEndedNotification, object: session, queue: .main) { [weak self] _ in self?.scheduleConfigure(force: true) },
      center.addObserver(forName: AVCaptureSession.wasInterruptedNotification, object: session, queue: .main) { [weak self] note in
        guard let self = self else { return }
        self.stop(interrupted: true)
        self.emit("error", Self.interruptionMessage(note))
      },
      center.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: .main) { [weak self] note in
        guard let self = self else { return }
        self.stop(interrupted: true)
        let code = (note.userInfo?[AVCaptureSessionErrorKey] as? NSError)?.code
        self.emit("error", code == AVError.deviceWasDisconnected.rawValue ? "The camera was disconnected. Reopen recording to recover retained media." : Self.runtimeFailureMessage)
        self.scheduleConfigure(force: true)
      },
    ]
  }
  deinit {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    previewView.frame = bounds
    retouched.frame = bounds
    updatePreviewConnection()
  }
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { setNeedsLayout(); scheduleConfigure(force: true) }
    else { stop(interrupted: true); queue.async { [weak self] in self?.session.stopRunning() } }
  }
  private func emit(_ state: String, _ message: String? = nil) {
    if state == "error" { retouched.hide() }
    DispatchQueue.main.async { [weak self] in self?.onState(["state": state, "message": message ?? ""]) }
  }
  /// Ready, and how far this camera can zoom either way.
  private func emitReady() {
    var event: [String: Any] = ["state": "ready", "message": ""]
    if let device = camera { let range = zoomRange(device); event["nearest"] = range.lowerBound; event["furthest"] = range.upperBound }
    DispatchQueue.main.async { [weak self] in self?.onState(event) }
  }
  private var screenCaptured: Bool {
    window?.windowScene?.screen.isCaptured ?? false
  }
  private static func interruptionMessage(_ note: Notification) -> String {
    guard let raw = note.userInfo?[AVCaptureSessionInterruptionReasonKey] as? Int,
          let reason = AVCaptureSession.InterruptionReason(rawValue: raw) else {
      return "Camera interrupted. Retained takes remain in your project; reopen recording to continue."
    }
    switch reason {
    case .videoDeviceInUseByAnotherClient: return "Another app is using the camera. Close it, then reopen recording."
    case .audioDeviceInUseByAnotherClient: return "Another app is using the microphone. Close it, then reopen recording."
    case .videoDeviceNotAvailableInBackground: return "The camera paused while Lynxr was in the background. Reopen recording to continue."
    case .videoDeviceNotAvailableWithMultipleForegroundApps: return "The camera is unavailable while two apps are on screen. Return to Lynxr alone, then reopen recording."
    case .videoDeviceNotAvailableDueToSystemPressure: return "The iPhone is too warm or busy to run the camera. Let it cool, then reopen recording."
    default: return "Camera interrupted. Retained takes remain in your project; reopen recording to continue."
    }
  }
  private func updatePreviewConnection() {
    guard let connection = preview.connection else { return }
    if connection.isVideoOrientationSupported { connection.videoOrientation = .portrait }
    if connection.isVideoMirroringSupported {
      connection.automaticallyAdjustsVideoMirroring = false
      connection.isVideoMirrored = facing == "front"
    }
  }
  private func scheduleConfigure(force: Bool) {
    guard window != nil else { return }
    guard UUID(uuidString: ownerId) != nil, UUID(uuidString: projectId) != nil,
          UUID(uuidString: shotId) != nil else { return }
    #if targetEnvironment(simulator)
    // Do not initialize an unsupported capture session: its later runtime
    // notification can overwrite the useful Simulator explanation.
    emit("error", Self.simulatorUnavailable)
    #else
    guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized,
          AVCaptureDevice.authorizationStatus(for: .audio) == .authorized else {
      emit("error", "Allow camera and microphone access in Settings to record."); return
    }
    let target = facing, seconds = maxSeconds
    queue.async { [weak self] in self?.configure(force: force, facing: target, seconds: seconds) }
    #endif
  }
  private func configure(force: Bool, facing: String, seconds: Double) {
    guard !output.isRecording, record == nil else { return }
    if !force, configuredFacing == facing, session.isRunning, !session.isInterrupted {
      emitReady(); return
    }
    do { try StudioStore.shared.check(ownerId) } catch { emit("error", "Your account changed. Reopen recording from your project."); return }
    retouched.hide()
    session.beginConfiguration()
    var committed = false
    do {
      session.sessionPreset = .high
      for input in session.inputs { session.removeInput(input) }
      let position: AVCaptureDevice.Position = facing == "front" ? .front : .back
      guard let device = Self.bestCamera(position),
            let mic = AVCaptureDevice.default(for: .audio) else {
        throw StudioError("A camera and microphone are required. Test recording on an iPhone.")
      }
      let camera = try AVCaptureDeviceInput(device: device)
      let audio = try AVCaptureDeviceInput(device: mic)
      guard session.canAddInput(camera), session.canAddInput(audio) else { throw StudioError("Camera is currently unavailable. Close other camera apps, then reopen recording.") }
      session.addInput(camera); session.addInput(audio)
      let preset = Self.bestPreset(device, session, seconds: seconds)
      session.sessionPreset = preset
      recordsHEVC = preset == .hd4K3840x2160
      mainLens = Self.mainLens(device)
      if !session.outputs.contains(output) {
        guard session.canAddOutput(output) else { throw StudioError("Video recording is unavailable.") }
        session.addOutput(output)
      }
      if !session.outputs.contains(audioOutput), session.canAddOutput(audioOutput) {
        audioOutput.setSampleBufferDelegate(voice, queue: voiceQueue)
        session.addOutput(audioOutput)
      }
      voiceAvailable = session.outputs.contains(audioOutput)
      if session.outputs.contains(health) { session.removeOutput(health) }
      health.alwaysDiscardsLateVideoFrames = true
      health.videoSettings = [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: 64,
        kCVPixelBufferHeightKey as String: 64,
      ]
      healthAvailable = session.canAddOutput(health)
      if healthAvailable {
        health.setSampleBufferDelegate(monitor, queue: healthQueue)
        session.addOutput(health)
      }
      retouched.join(session, front: facing == "front")
      monitor.reset()
      session.commitConfiguration(); committed = true
      applyZoom()
      if !session.isRunning { session.startRunning() }
      if session.isRunning && !session.isInterrupted {
        configuredFacing = facing
        healthChecked = false
        startedAt = ProcessInfo.processInfo.systemUptime
        DispatchQueue.main.async { [weak self] in self?.updatePreviewConnection() }
        emitReady()
        scheduleHealthWatchdog(facing: facing, generation: startedAt)
        DispatchQueue.main.async { [weak self] in
          guard let self = self, self.voiceFollow else { return }
          self.beginVoice()
        }
      } else {
        emit("error", "Camera is unavailable or interrupted. Close other camera apps, then reopen recording.")
      }
    } catch {
      if !committed { session.commitConfiguration() }
      emit("error", error.localizedDescription)
    }
  }
  /// All of the lenses on that side as one camera, so zooming moves between them without a cut.
  private static func bestCamera(_ position: AVCaptureDevice.Position) -> AVCaptureDevice? {
    let kinds: [AVCaptureDevice.DeviceType] = position == .front ? [.builtInWideAngleCamera]
      : [.builtInTripleCamera, .builtInDualWideCamera, .builtInDualCamera, .builtInWideAngleCamera]
    for kind in kinds { if let device = AVCaptureDevice.default(kind, for: .video, position: position) { return device } }
    return nil
  }
  /// The sharpest this camera records. 4K only when the longest recording fits on the phone, so a nearly full one still films all of it.
  private static func bestPreset(_ device: AVCaptureDevice, _ session: AVCaptureSession, seconds: Double) -> AVCaptureSession.Preset {
    let room = StudioStore.shared.availableBytes() > Int64(seconds * 6_500_000) + 512 * 1024 * 1024
    let wanted: [AVCaptureSession.Preset] = (room ? [.hd4K3840x2160] : []) + [.hd1920x1080]
    return wanted.first { device.supportsSessionPreset($0) && session.canSetSessionPreset($0) } ?? .high
  }
  private static func mainLens(_ device: AVCaptureDevice) -> Double {
    guard device.constituentDevices.first?.deviceType == .builtInUltraWideCamera, let first = device.virtualDeviceSwitchOverVideoZoomFactors.first else { return 1 }
    return max(1, first.doubleValue)
  }
  private var camera: AVCaptureDevice? {
    session.inputs.compactMap { ($0 as? AVCaptureDeviceInput)?.device }.first { $0.hasMediaType(.video) }
  }
  /// From the widest lens to five times past the longest one; beyond that there is only blur.
  private func zoomRange(_ device: AVCaptureDevice) -> ClosedRange<Double> {
    let near = Double(device.minAvailableVideoZoomFactor) / mainLens
    let longest = (device.virtualDeviceSwitchOverVideoZoomFactors.last?.doubleValue ?? mainLens) / mainLens
    return near...max(near, min(Double(device.maxAvailableVideoZoomFactor) / mainLens, max(8, longest * 5)))
  }
  private func applyZoom() {
    guard let device = camera, (try? device.lockForConfiguration()) != nil else { return }
    let range = zoomRange(device), wanted = min(range.upperBound, max(range.lowerBound, zoomed)) * mainLens
    device.videoZoomFactor = max(device.minAvailableVideoZoomFactor, min(device.maxAvailableVideoZoomFactor, CGFloat(wanted)))
    device.unlockForConfiguration()
  }
  private func scheduleHealthWatchdog(facing: String, generation: Double) {
    guard healthAvailable else { return }
    queue.asyncAfter(deadline: .now() + 5.0) { [weak self] in
      guard let self = self, !self.healthChecked, !self.output.isRecording,
            self.startedAt == generation, self.configuredFacing == facing else { return }
      self.healthChecked = true
      let frames = self.monitor.sampleCount, peak = self.monitor.peak
      if frames == 0 { self.emit("error", Self.noFramesMessage) }
      else if self.monitor.hasLuma && peak < 2.0 { self.emit("error", Self.blankFramesMessage(facing)) }
      self.retireHealthOutput()
    }
  }
  /// The viewfinder sample buffers are only needed for the startup health check.
  private func retireHealthOutput() {
    guard !output.isRecording, session.outputs.contains(health) else { return }
    session.beginConfiguration(); session.removeOutput(health); session.commitConfiguration()
  }
  private func beginVoice() {
    guard voiceFollow else { return }
    guard voiceAvailable else {
      emitVoice("", true, "Voice follow needs the microphone, which the camera has not started. Reopen recording.")
      return
    }
    switch SFSpeechRecognizer.authorizationStatus() {
    case .authorized: break
    case .denied, .restricted:
      emitVoice("", true, "Speech Recognition is off, so voice follow cannot start. Allow it in Settings, or scroll manually.")
      return
    default:
      emitVoice("", true, "Allow Speech Recognition to follow your voice, or scroll manually.")
      return
    }
    let startedAt = ProcessInfo.processInfo.systemUptime
    let started = voice.start(locale: "en-US") { [weak self] text, final, error in
      guard let self = self else { return }
      guard error.isEmpty else {
        // A long quiet moment can end the listening with an error. It picks up again while the take is running.
        if ProcessInfo.processInfo.systemUptime - startedAt > 5 {
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            guard let self = self, self.voiceFollow, self.wantsRecording else { return }
            self.beginVoice()
          }
          return
        }
        DispatchQueue.main.async { self.voiceFollow = false }
        self.emitVoice("", true, error)
        return
      }
      self.emitVoice(text, final, "")
      guard final else { return }
      // On-device sessions are time limited; continue while the take is running.
      if ProcessInfo.processInfo.systemUptime - startedAt > 5 {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
          guard let self = self, self.voiceFollow, self.wantsRecording else { return }
          self.beginVoice()
        }
      } else {
        DispatchQueue.main.async { self.voiceFollow = false }
        self.emitVoice("", true, "Voice follow stopped because no speech was recognized. Scroll manually or use the timer.")
      }
    }
    if started {
      emitVoice("", false, "")
    } else {
      emitVoice("", true, "On-device English speech recognition is unavailable on this iPhone. Scroll manually or use the timer.")
    }
  }
  private func emitVoice(_ text: String, _ final: Bool, _ error: String) {
    DispatchQueue.main.async { [weak self] in self?.onVoice(["transcript": text, "final": final, "error": error]) }
  }
  private func start() {
    let owner = ownerId, project = projectId, shot = shotId, limit = maxSeconds, retouch = retouch
    queue.async { [weak self] in
      guard let self = self else { return }
      do {
        try StudioStore.shared.check(owner)
        guard self.session.isRunning, !self.session.isInterrupted, !self.output.isRecording, self.record == nil else { throw StudioError("Camera is not ready. Allow camera and microphone access, then reopen recording.") }
        let record = try StudioStore.shared.beginCapture(owner, project, shot, retouch: retouch)
        self.record = record; self.recordOwner = owner; self.recordProject = project; self.interrupted = false
        if let connection = self.output.connection(with: .video) {
          if connection.isVideoOrientationSupported { connection.videoOrientation = .portrait }
          if connection.isVideoMirroringSupported { connection.automaticallyAdjustsVideoMirroring = false; connection.isVideoMirrored = false }
          // 4K takes about half the room this way.
          let codec: AVVideoCodecType = self.recordsHEVC && self.output.availableVideoCodecTypes.contains(.hevc) ? .hevc : .h264
          if self.output.availableVideoCodecTypes.contains(codec) { self.output.setOutputSettings([AVVideoCodecKey: codec], for: connection) }
        }
        self.output.maxRecordedDuration = CMTime(seconds: limit, preferredTimescale: 600)
        self.output.minFreeDiskSpaceLimit = 64 * 1024 * 1024
        StudioHaptics.quietForRecording()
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
  private func suspendForBackground() {
    voice.stop()
    queue.async { [weak self] in
      guard let self = self, !self.output.isRecording else { return }
      self.configuredFacing = nil
      self.session.stopRunning()
      self.retouched.hide()
    }
    DispatchQueue.main.async { [weak self] in self?.onState(["state": "loading", "message": "Camera paused while Lynxr is in the background."]) }
  }
  func fileOutput(_ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL, from connections: [AVCaptureConnection]) {
    emit("recording")
    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      // Reading a script means not touching the screen, so the phone must not lock itself mid-take.
      UIApplication.shared.isIdleTimerDisabled = true
      // Stop was pressed before the first frame was written.
      if !self.wantsRecording { self.stop(interrupted: false) }
    }
  }
  func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo fileURL: URL, from connections: [AVCaptureConnection], error: Error?) {
    DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = false }
    guard let record = record else { return }
    let owner = recordOwner, project = recordProject
    // Reaching the time limit ends a take normally; it is not an interruption.
    let full = (error as NSError?).map { $0.domain == AVFoundationErrorDomain && $0.code == AVError.maximumDurationReached.rawValue } ?? false
    let interrupted = interrupted || error != nil && !full
    self.record = nil
    Task {
      defer { StudioStore.shared.setCaptureLive(record["takeId"] as! String, false) }
      do { _ = try await StudioStore.shared.finishCapture(owner, project, record, kind: "camera", interrupted: interrupted); emit("saved", interrupted ? "That take got cut off. We kept what you filmed." : nil) }
      catch { emit("error", "Recording stopped. Open this video again to get your footage back.") }
    }
  }
}
