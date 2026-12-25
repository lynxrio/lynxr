import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

/// A profile photo framed so the head can stand out over the top of its circle. Everything runs on this phone.
/// A framed photo is `rise` taller than it is wide: the circle is the bottom square, and the strip above it is where the head goes.
/// A photo with no face in it is kept square and stays a plain circle.
enum AvatarPop {
  static let rise = 0.22

  static func decode(_ data: Data, max: Int) -> CGImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    return CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: max,
      kCGImageSourceShouldCacheImmediately: true
    ] as CFDictionary)
  }
  static func encode(_ image: CGImage, _ type: UTType, quality: Double = 1) -> Data? {
    let out = NSMutableData()
    guard let to = CGImageDestinationCreateWithData(out, type.identifier as CFString, 1, nil) else { return nil }
    CGImageDestinationAddImage(to, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
    return CGImageDestinationFinalize(to) ? out as Data : nil
  }
  private static func canvas(_ width: Int, _ height: Int, opaque: Bool) -> CGContext? {
    let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
      bitmapInfo: (opaque ? CGImageAlphaInfo.noneSkipLast : .premultipliedLast).rawValue)
    context?.interpolationQuality = .high
    return context
  }
  private static func perform(_ request: VNImageBasedRequest, on image: CGImage) throws {
    #if targetEnvironment(simulator)
    request.usesCPUOnly = true
    #endif
    try VNImageRequestHandler(cgImage: image).perform([request])
  }

  /// Crops around the biggest face. Measured from the reference look: the face fills about two fifths of the circle, a little above its middle.
  static func frame(_ image: CGImage, side: Int = 400) -> CGImage? {
    let width = Double(image.width), height = Double(image.height)
    let faces = VNDetectFaceRectanglesRequest()
    try? perform(faces, on: image)
    let face = faces.results?.map(\.boundingBox).max { $0.width * $0.height < $1.width * $1.height }
    var across = min(width, height), left = (width - across) / 2, top = (height - across) / 2, strip = 0.0
    if let face {
      let tall = face.height * height, middle = (1 - face.midY) * height
      across = min(tall / 0.42, width, height)
      left = min(max(face.midX * width - across / 2, 0), width - across)
      top = min(max(middle - across * 0.365, 0), height - across)
      // Hair that runs off the photo would end in a flat line above the circle, so that head stays inside a plain one.
      if middle - tall * 0.86 < 0 { top = 0 } else { strip = rise }
    }
    let scale = Double(side) / across, tall = Int((Double(side) * (1 + strip)).rounded())
    guard let context = canvas(side, tall, opaque: true) else { return nil }
    context.setFillColor(CGColor(red: 0.93, green: 0.93, blue: 0.92, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: side, height: tall))
    // CoreGraphics counts from the bottom: the circle's square sits on zero.
    context.draw(image, in: CGRect(x: -left * scale, y: Double(side) - (height - top) * scale, width: width * scale, height: height * scale))
    return context.makeImage()
  }

  /// The framed photo as a circle with the person's head over the top edge. Nil when the photo was not framed for it.
  static func pop(_ image: CGImage) -> CGImage? {
    let side = Double(image.width), tall = Double(image.height)
    guard abs(tall / side - 1 - rise) < 0.02, let context = canvas(image.width, image.height, opaque: false) else { return nil }
    let all = CGRect(x: 0, y: 0, width: side, height: tall), circle = CGRect(x: 0, y: 0, width: side, height: side)
    context.saveGState(); context.addEllipse(in: circle); context.clip(); context.draw(image, in: all); context.restoreGState()
    let people = VNGeneratePersonSegmentationRequest()
    people.qualityLevel = .accurate; people.outputPixelFormat = kCVPixelFormatType_OneComponent8
    guard (try? perform(people, on: image)) != nil, let buffer = people.results?.first?.pixelBuffer, let mask = gray(buffer) else { return context.makeImage() }
    // Only the top half can leave the circle, and only near the head, so shoulders and hands stay inside.
    context.clip(to: CGRect(x: side * 0.06, y: side * 0.5, width: side * 0.88, height: tall - side * 0.5))
    context.clip(to: all, mask: mask)
    context.draw(image, in: all)
    return context.makeImage()
  }
  private static func gray(_ buffer: CVPixelBuffer) -> CGImage? {
    CVPixelBufferLockBaseAddress(buffer, .readOnly); defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(buffer) else { return nil }
    let width = CVPixelBufferGetWidth(buffer), height = CVPixelBufferGetHeight(buffer), row = CVPixelBufferGetBytesPerRow(buffer)
    guard let provider = CGDataProvider(data: Data(bytes: base, count: row * height) as CFData) else { return nil }
    return CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: row, space: CGColorSpaceCreateDeviceGray(),
      bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue), provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
  }
}
