import UIKit
import CoreText
import CryptoKit

/// Words as a picture, in pixels of the 1080 wide frame. The screen and the finished video both draw with this.
struct StudioWords: Equatable {
  let text: String, font: String, size: Double, color: String, box: String?, outline: Bool, align: String, width: Double

  init(_ raw: StudioJSON) throws {
    guard let text = raw["text"] as? String, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw StudioError("Type some words first.") }
    guard text.utf16.count <= 280 else { throw StudioError("Shorten those words to 280 characters or fewer.") }
    self.text = text
    font = raw["font"] as? String ?? "classic"
    size = try StudioPlan.number(raw["size"], 8...400, 84, "text size")
    color = raw["color"] as? String ?? "#ffffff"; _ = try Self.paint(color)
    if let box = raw["box"], !(box is NSNull) {
      guard let box = box as? String else { throw StudioPlan.wrong("color") }
      _ = try Self.paint(box); self.box = box
    } else { box = nil }
    outline = raw["outline"] as? Bool ?? false
    align = raw["align"] as? String ?? "center"
    width = try StudioPlan.number(raw["width"], 40...1080, 900, "text width")
  }
  private static func paint(_ hex: String) throws -> UIColor {
    guard hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else { throw StudioPlan.wrong("color") }
    return UIColor(red: CGFloat(value >> 16 & 255) / 255, green: CGFloat(value >> 8 & 255) / 255, blue: CGFloat(value & 255) / 255, alpha: 1)
  }
  private var face: UIFont {
    let points = CGFloat(size)
    func system(_ weight: UIFont.Weight, _ design: UIFontDescriptor.SystemDesign = .default) -> UIFont {
      let base = UIFont.systemFont(ofSize: points, weight: weight)
      return base.fontDescriptor.withDesign(design).map { UIFont(descriptor: $0, size: points) } ?? base
    }
    switch font {
    case "bold": return system(.heavy)
    case "serif": return system(.bold, .serif)
    case "type": return UIFont(name: "AmericanTypewriter-Semibold", size: points) ?? system(.semibold, .monospaced)
    case "hand": return UIFont(name: "BradleyHandITCTT-Bold", size: points) ?? UIFont(name: "Noteworthy-Bold", size: points) ?? system(.semibold, .rounded)
    case "loud": return UIFont(name: "ArchivoBlack-Regular", size: points) ?? UIFont(name: "ArchivoBlack", size: points) ?? system(.black)
    default: return system(.semibold)
    }
  }
  /// Same look, same name. The font is part of it, because the loud one only exists once the app has loaded it.
  var key: String {
    let parts = [text, face.fontName, "\(size)", color, box ?? "", "\(outline)", align, "\(width)"].joined(separator: "\u{1}")
    return SHA256.hash(data: Data(parts.utf8)).map { String(format: "%02x", $0) }.joined()
  }
  /// `scale` draws the same layout with more pixels, so enlarged words stay sharp in the finished video.
  func image(scale wanted: Double = 1) throws -> (CGImage, CGFloat) {
    let face = self.face, ink = try Self.paint(color)
    let paragraph = NSMutableParagraphStyle(); paragraph.lineBreakMode = .byWordWrapping
    let filled = NSAttributedString(string: text, attributes: [.font: face, .paragraphStyle: paragraph, NSAttributedString.Key(kCTForegroundColorAttributeName as String): ink.cgColor])
    let setter = CTFramesetterCreateWithAttributedString(filled)
    let frame = CTFramesetterCreateFrame(setter, CFRangeMake(0, 0), CGPath(rect: CGRect(x: 0, y: 0, width: width, height: 100_000), transform: nil), nil)
    let lines = (CTFrameGetLines(frame) as! [CTLine]).map { line -> (CTLine, CGFloat, CGFloat, CGFloat) in
      var up: CGFloat = 0, down: CGFloat = 0
      let wide = CTLineGetTypographicBounds(line, &up, &down, nil) - CTLineGetTrailingWhitespaceWidth(line)
      return (line, max(0, CGFloat(wide)), max(up, face.ascender), max(down, -face.descender))
    }
    let em = CGFloat(size), stroke = outline ? max(4, em * 0.13) : 0
    let side = box == nil ? 0 : em * 0.28, rise = box == nil ? 0 : em * 0.1
    let gap = box == nil ? em * 0.04 : rise
    // Room for the outline, the box and letters that lean past their own width; the same all round, so the middle stays the middle.
    let room = ceil(max(stroke / 2 + 2, max(side, rise)) + em * 0.1)
    let widest = lines.map { $0.1 }.max() ?? 0
    let wide = ceil(widest) + room * 2
    let tall = ceil(lines.reduce(0) { $0 + $1.2 + $1.3 } + gap * CGFloat(max(0, lines.count - 1))) + room * 2
    guard tall <= 3840 else { throw StudioError("Those words don’t fit. Shorten them or make them smaller.") }
    let scale = min(CGFloat(max(0.1, wanted)), 4096 / max(wide, tall))
    guard let ctx = CGContext(data: nil, width: Int(ceil(wide * scale)), height: Int(ceil(tall * scale)), bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { throw StudioError("Those words couldn’t be drawn. Try again.") }
    ctx.scaleBy(x: scale, y: scale); ctx.setAllowsAntialiasing(true); ctx.setShouldSmoothFonts(false)
    var top = tall - room
    let placed = lines.map { line, lineWide, up, down -> (CTLine, CGPoint, CGRect) in
      let x = room + (align == "left" ? 0 : align == "right" ? widest - lineWide : (widest - lineWide) / 2)
      let rect = CGRect(x: x, y: top - up - down, width: lineWide, height: up + down)
      top -= up + down + gap
      return (line, CGPoint(x: x, y: rect.minY + down), rect)
    }
    if let box = box {
      ctx.setFillColor(try Self.paint(box).cgColor)
      for (_, _, rect) in placed where rect.width > 0 {
        let back = rect.insetBy(dx: -side, dy: -rise), round = min(em * 0.22, back.height / 2)
        ctx.addPath(CGPath(roundedRect: back, cornerWidth: round, cornerHeight: round, transform: nil)); ctx.fillPath()
      }
    }
    if outline {
      var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0; ink.getRed(&r, green: &g, blue: &b, alpha: nil)
      let dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35
      ctx.setStrokeColor(dark ? UIColor.white.cgColor : UIColor.black.cgColor)
      ctx.setLineWidth(stroke); ctx.setLineJoin(.round); ctx.setTextDrawingMode(.stroke)
      for (line, point, _) in placed { ctx.textPosition = point; CTLineDraw(line, ctx) }
    }
    ctx.setTextDrawingMode(.fill)
    for (line, point, _) in placed { ctx.textPosition = point; CTLineDraw(line, ctx) }
    guard let image = ctx.makeImage() else { throw StudioError("Those words couldn’t be drawn. Try again.") }
    return (image, scale)
  }

  private static var folder: URL { FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("StudioWords", isDirectory: true) }
  static func forget() { try? FileManager.default.removeItem(at: folder) }
  static func draw(_ raw: String) throws -> StudioJSON {
    guard let spec = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? StudioJSON else { throw StudioPlan.wrong("words") }
    let words = try StudioWords(spec), key = words.key, fm = FileManager.default
    let file = folder.appendingPathComponent(key + ".png")
    if let source = CGImageSourceCreateWithURL(file as CFURL, nil), let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
       let width = info[kCGImagePropertyPixelWidth] as? Int, let height = info[kCGImagePropertyPixelHeight] as? Int { return ["uri": file.absoluteString, "width": width, "height": height] }
    let (image, _) = try words.image()
    guard let png = UIImage(cgImage: image).pngData() else { throw StudioError("Those words couldn’t be drawn. Try again.") }
    try fm.createDirectory(at: folder, withIntermediateDirectories: true)
    // Every keystroke makes a picture, so the oldest go once there are a lot of them.
    if let all = try? fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey]), all.count > 400 {
      let age = { (url: URL) in (try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast }
      for old in all.sorted(by: { age($0) < age($1) }).prefix(200) { try? fm.removeItem(at: old) }
    }
    try png.write(to: file, options: .atomic)
    return ["uri": file.absoluteString, "width": image.width, "height": image.height]
  }
}
