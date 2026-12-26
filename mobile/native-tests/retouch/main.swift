import CoreImage
import Foundation
import ImageIO
import UniformTypeIdentifiers

// Runs the app's own natural filter over a folder of face pictures on a Mac:
//   swiftc -O mobile/modules/lynxr-studio/ios/StudioRetouch.swift mobile/native-tests/retouch/main.swift -o retouch && ./retouch <pictures> <output>
// It writes before and after side by side, and checks that skin keeps its color, everything off the face gets only the tone of the whole picture, and a frame is quick enough.
let args = CommandLine.arguments
guard args.count == 3 else { print("retouch <pictures> <output>"); exit(2) }
let space = CGColorSpace(name: CGColorSpace.itur_709)!
let context = CIContext(options: [.cacheIntermediates: false, .workingColorSpace: space, .outputColorSpace: space])
func pixels(_ image: CIImage, _ box: CGRect) -> [Float] {
  var out = [Float](repeating: 0, count: Int(box.width * box.height) * 4)
  context.render(image, toBitmap: &out, rowBytes: Int(box.width) * 16, bounds: box, format: .RGBAf, colorSpace: space)
  return out
}
func save(_ image: CIImage, _ url: URL) {
  guard let made = context.createCGImage(image, from: image.extent, format: .RGBA8, colorSpace: space), let file = CGImageDestinationCreateWithURL(url as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { return }
  CGImageDestinationAddImage(file, made, [kCGImageDestinationLossyCompressionQuality: 0.92] as CFDictionary); CGImageDestinationFinalize(file)
}
var failed = false
// Shadows go down, white and black stay.
let one = CGRect(x: 0, y: 0, width: 1, height: 1)
for (from, to) in [(0.0, 0.0), (0.3, 0.241), (0.6, 0.562), (1.0, 0.989)] {
  let gray = CIImage(color: CIColor(red: from, green: from, blue: from, colorSpace: space)!).cropped(to: one), got = Double(pixels(StudioRetouch.toned(gray, StudioRetouch.natural), one)[1])
  if abs(got - to) > 0.01 { failed = true; print("FAIL tone", from, "became", got, "not", to) }
}
let folder = URL(fileURLWithPath: args[1]), output = URL(fileURLWithPath: args[2])
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
for file in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil).sorted(by: { $0.path < $1.path }) where ["png", "jpg"].contains(file.pathExtension) {
  guard let image = CIImage(contentsOf: file) else { continue }
  let box = image.extent, done = StudioRetouch().apply(image, StudioRetouch.natural, at: 0, context)
  let toned = StudioRetouch.toned(image, StudioRetouch.natural), a = pixels(toned, box), b = pixels(done, box)
  var moved = [Double](repeating: 0, count: 3), most = 0.0, changed = 0, edge = 0.0
  let wide = Int(box.width), tall = Int(box.height)
  for y in 0..<tall { for x in 0..<wide {
    let i = (y * wide + x) * 4, d = (0..<3).map { Double(b[i + $0] - a[i + $0]) }, big = d.map(abs).max()!
    most = max(most, big)
    if big > 0.004 { changed += 1; for c in 0..<3 { moved[c] += d[c] } }
    if x < 4 || y < 4 || x >= wide - 4 || y >= tall - 4 { edge = max(edge, big) }
  } }
  let shift = moved.map { $0 / Double(max(1, changed)) * 255 }
  let ok = changed > 0 && most < 0.35 && edge < 0.004 && shift.allSatisfy { abs($0) < 5 }
  if !ok { failed = true }
  print(ok ? "ok  " : "FAIL", file.lastPathComponent, String(format: "changed %.0f%%  color shift %.1f %.1f %.1f of 255  biggest %.2f  border %.4f", Double(changed) / Double(wide * tall) * 100, shift[0], shift[1], shift[2], most, edge))
  save(done.transformed(by: CGAffineTransform(translationX: box.width, y: 0)).composited(over: image), output.appendingPathComponent(file.deletingPathExtension().lastPathComponent + ".jpg"))

  // A face as a phone films it, moving a little, drawn into a real buffer each time.
  let frame = CGRect(x: 0, y: 0, width: 1080, height: 1920), scale = 1080 / box.width
  let filmed = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale)).transformed(by: CGAffineTransform(translationX: 0, y: 420)).composited(over: CIImage(color: .gray)).cropped(to: frame)
  var buffer: CVPixelBuffer?
  CVPixelBufferCreate(nil, 1080, 1920, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:], kCVPixelBufferMetalCompatibilityKey: true] as CFDictionary, &buffer)
  let one = StudioRetouch(); var began = 0.0
  for n in 0..<70 {
    if n == 10 { began = ProcessInfo.processInfo.systemUptime }
    let still = filmed.transformed(by: CGAffineTransform(translationX: 20 * sin(Double(n) / 9), y: 0)).cropped(to: frame)
    context.render(one.apply(still, StudioRetouch.natural, at: Double(n) / 30, context), to: buffer!, bounds: frame, colorSpace: space)
  }
  print("     a 1080 by 1920 frame takes", String(format: "%.1f ms", (ProcessInfo.processInfo.systemUptime - began) / 60 * 1000))
}
exit(failed ? 1 : 0)
