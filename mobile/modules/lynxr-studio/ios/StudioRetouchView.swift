import AVFoundation
import CoreImage
import Metal
import QuartzCore
import UIKit

/// The viewfinder with the filter on it, over the plain one. The recording itself stays as filmed.
final class StudioRetouchView: UIView, AVCaptureVideoDataOutputSampleBufferDelegate {
  override class var layerClass: AnyClass { CAMetalLayer.self }
  private var metal: CAMetalLayer { layer as! CAMetalLayer }
  let output = AVCaptureVideoDataOutput()
  let queue = DispatchQueue(label: "io.lynxr.studio.camera.retouch", qos: .userInteractive)
  private let device = MTLCreateSystemDefaultDevice()
  private lazy var commands = device?.makeCommandQueue()
  private lazy var context: CIContext? = commands.map { CIContext(mtlCommandQueue: $0, options: [.cacheIntermediates: false, .workingColorSpace: Self.space, .outputColorSpace: Self.space]) }
  private static let space = CGColorSpace(name: CGColorSpace.itur_709)!
  private let lock = NSLock()
  private var wanted = 0.0, room = CGSize.zero, target: CAMetalLayer?
  private var retouch = StudioRetouch()
  private var showing = false

  /// 0 is off: the plain viewfinder underneath shows instead.
  var amount: Double {
    get { lock.withLock { wanted } }
    set { lock.withLock { wanted = newValue }; if newValue <= 0 { hide() } }
  }
  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false; isHidden = true
    metal.device = device; metal.pixelFormat = .bgra8Unorm; metal.framebufferOnly = false; metal.isOpaque = true
    // The plain viewfinder shows the camera's values as they are. Calling them video here would lift every shadow.
    metal.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
    // A late frame is skipped, never waited for.
    metal.allowsNextDrawableTimeout = true
    target = metal
    output.alwaysDiscardsLateVideoFrames = true
    output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange]
    output.setSampleBufferDelegate(self, queue: queue)
  }
  required init?(coder: NSCoder) { nil }
  override func layoutSubviews() {
    super.layoutSubviews()
    let scale = min(window?.screen.scale ?? 3, 1080 / max(1, bounds.width))
    let size = CGSize(width: (bounds.width * scale).rounded(), height: (bounds.height * scale).rounded())
    guard size.width > 0, size.height > 0 else { return }
    metal.drawableSize = size
    lock.withLock { room = size }
  }
  /// Joins the camera. If this iPhone can't run it next to the recording, the plain viewfinder stays and the filter still goes on the finished video.
  func join(_ session: AVCaptureSession, front: Bool) {
    if session.outputs.contains(output) { session.removeOutput(output) }
    guard amount > 0, device != nil, session.canAddOutput(output) else { return }
    session.addOutput(output)
    // Frames the size of the screen, whatever the recording is.
    output.automaticallyConfiguresOutputBufferDimensions = false
    output.deliversPreviewSizedOutputBuffers = true
    guard let connection = output.connection(with: .video) else { return }
    if connection.isVideoOrientationSupported { connection.videoOrientation = .portrait }
    if connection.isVideoMirroringSupported { connection.automaticallyAdjustsVideoMirroring = false; connection.isVideoMirrored = front }
    // Too much for this phone's camera next to the recording: the recording comes first.
    if session.hardwareCost > 1 { session.removeOutput(output); return }
    queue.async { [weak self] in self?.retouch = StudioRetouch() }
  }
  func hide() {
    queue.async { [weak self] in
      self?.showing = false
      DispatchQueue.main.async { [weak self] in self?.isHidden = true }
    }
  }
  func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
    let (amount, room, layer) = lock.withLock { (wanted, self.room, target) }
    // A phone this hot needs its strength for the recording.
    if ProcessInfo.processInfo.thermalState == .critical { if showing { hide() }; return }
    guard amount > 0, room.width > 0, let layer = layer, let context = context, let commands = commands, let buffer = CMSampleBufferGetImageBuffer(sample) else { return }
    autoreleasepool {
      let raw = CIImage(cvPixelBuffer: buffer), frame = CGRect(origin: .zero, size: room)
      // Fills the screen the way the plain viewfinder does.
      let scale = max(room.width / raw.extent.width, room.height / raw.extent.height)
      let filled = raw.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        .transformed(by: CGAffineTransform(translationX: (room.width - raw.extent.width * scale) / 2, y: (room.height - raw.extent.height * scale) / 2)).cropped(to: frame)
      let done = retouch.apply(filled, amount, at: CMSampleBufferGetPresentationTimeStamp(sample).seconds, context)
      guard let drawable = layer.nextDrawable(), let buffer = commands.makeCommandBuffer() else { return }
      let destination = CIRenderDestination(width: drawable.texture.width, height: drawable.texture.height, pixelFormat: .bgra8Unorm, commandBuffer: buffer) { drawable.texture }
      destination.colorSpace = Self.space
      guard (try? context.startTask(toRender: done, from: CGRect(x: 0, y: 0, width: drawable.texture.width, height: drawable.texture.height), to: destination, at: .zero)) != nil else { return }
      buffer.present(drawable); buffer.commit()
      if !showing { showing = true; DispatchQueue.main.async { [weak self] in guard let self = self, self.amount > 0 else { return }; self.isHidden = false } }
    }
  }
}
