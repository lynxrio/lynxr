import CoreImage
import CoreVideo
import Vision

/// The natural filter: evens the skin, fades spots, softens the folds, lifts the shade under the eyes, wakes up the eyes and teeth.
/// It never changes the shape of a face or lightens anyone's skin, and never leaves the phone.
///
/// The whole picture gets a little crisper. The rest is worked out on a small copy of the face, and only the difference is laid over the real frame.
/// Pores, lashes and hair are finer than that copy, so none of the smoothing reaches them.
/// `StudioRetouch` remembers the face between frames, so use one for each clip, from one queue.
final class StudioRetouch {
  /// How strong it is on the camera, and where its slider starts in the editor.
  static let natural = 0.65

  private struct Face {
    /// Outline from ear to ear, both eyes, both brows, lips, inside of the lips, and the nose. In the frame's own pixels.
    var parts: [[CGPoint]]
    var tone: [Double]
    var strength: Double
    var seen: Double
    var center: CGPoint { StudioRetouch.middle(parts[0]) }
  }
  private var faces: [Face] = []
  private var last: Double?
  private var size = CGSize.zero
  private var small: CVPixelBuffer?
  private static let space = CGColorSpace(name: CGColorSpace.itur_709)!

  func apply(_ image: CIImage, _ amount: Double, at time: Double, _ context: CIContext) -> CIImage {
    let frame = image.extent
    guard amount > 0.001, !frame.isInfinite, frame.width >= 64, frame.height >= 64 else { return image }
    // Vision and the small copies count from the corner of the frame.
    let still = image.transformed(by: CGAffineTransform(translationX: -frame.minX, y: -frame.minY))
    let bounds = CGRect(origin: .zero, size: frame.size)
    look(still, bounds, time, context)
    var out = still
    for face in faces where face.strength > 0.01 { out = Self.retouch(out, face, amount / Self.natural * face.strength, bounds) }
    out = Self.crisp(out, amount)
    return out.transformed(by: CGAffineTransform(translationX: frame.minX, y: frame.minY)).cropped(to: frame)
  }

  /// The finest detail of the whole picture a little crisper: hair, lashes, cloth. It never depends on the face, so nothing pumps.
  static func crisp(_ image: CIImage, _ amount: Double) -> CIImage {
    clamp(image.clampedToExtent().applyingFilter("CIUnsharpMask", parameters: [kCIInputRadiusKey: min(image.extent.width, image.extent.height) * 0.00125, kCIInputIntensityKey: 0.8 * min(1.2, max(0, amount / natural))])).cropped(to: image.extent)
  }

  // MARK: Finding the face

  private func look(_ image: CIImage, _ bounds: CGRect, _ time: Double, _ context: CIContext) {
    let step = last.map { time - $0 } ?? -1
    // The same frame drawn again.
    if abs(step) < 1e-4, size == bounds.size { return }
    let jumped = step < 0 || step > 0.25 || size != bounds.size
    if jumped { faces = [] }
    last = time; size = bounds.size
    let found = detect(image, bounds, context)
    var next: [Face] = []
    for var face in found {
      let reach = Self.width(face.parts[0])
      guard let old = faces.min(by: { Self.apart($0.center, face.center) < Self.apart($1.center, face.center) }), Self.apart(old.center, face.center) < reach * 0.5,
            zip(old.parts, face.parts).allSatisfy({ $0.count == $1.count }) else {
        // Someone new fades in, unless the video itself just jumped here.
        face.strength = jumped ? 1 : min(1, max(0, step) / 0.25)
        next.append(face); continue
      }
      // Still when the face is still, so nothing shimmers; right behind it when it moves.
      let pull = min(1, 0.3 + Self.apart(old.center, face.center) / (reach * 0.015))
      for part in face.parts.indices { for i in face.parts[part].indices {
        let a = old.parts[part][i], b = face.parts[part][i]
        face.parts[part][i] = CGPoint(x: a.x + (b.x - a.x) * pull, y: a.y + (b.y - a.y) * pull)
      } }
      face.tone = zip(old.tone, face.tone).map { $0 + ($1 - $0) * 0.15 }
      face.strength = min(1, old.strength + step / 0.25)
      next.append(face)
    }
    // A face lost for a moment (a hand, a turn) fades out instead of blinking.
    for var old in faces where time - old.seen < 0.3 && !next.contains(where: { Self.apart($0.center, old.center) < Self.width(old.parts[0]) * 0.5 }) {
      old.strength = max(0, old.strength - step / 0.25)
      next.append(old)
    }
    faces = next
  }

  private func detect(_ image: CIImage, _ bounds: CGRect, _ context: CIContext) -> [Face] {
    let k = min(1, 640 / max(bounds.width, bounds.height)), wide = max(1, Int(bounds.width * k)), tall = max(1, Int(bounds.height * k))
    if small == nil || CVPixelBufferGetWidth(small!) != wide || CVPixelBufferGetHeight(small!) != tall {
      small = nil
      let attributes = [kCVPixelBufferIOSurfacePropertiesKey: [:], kCVPixelBufferMetalCompatibilityKey: true] as CFDictionary
      CVPixelBufferCreate(nil, wide, tall, kCVPixelFormatType_32BGRA, attributes, &small)
    }
    guard let small = small else { return [] }
    context.render(image.transformed(by: CGAffineTransform(scaleX: CGFloat(wide) / bounds.width, y: CGFloat(tall) / bounds.height), highQualityDownsample: k < 0.6),
                   to: small, bounds: CGRect(x: 0, y: 0, width: wide, height: tall), colorSpace: Self.space)
    let request = VNDetectFaceLandmarksRequest()
    guard (try? VNImageRequestHandler(cvPixelBuffer: small, orientation: .up, options: [:]).perform([request])) != nil else { return [] }
    let found = (request.results ?? []).filter { $0.boundingBox.width * bounds.width >= 48 }
      .sorted { $0.boundingBox.width * $0.boundingBox.height > $1.boundingBox.width * $1.boundingBox.height }.prefix(2)
    return found.compactMap { seen in
      guard let marks = seen.landmarks else { return nil }
      let regions = [marks.faceContour, marks.leftEye, marks.rightEye, marks.leftEyebrow, marks.rightEyebrow, marks.outerLips, marks.innerLips, marks.nose]
      let parts = regions.compactMap { $0?.pointsInImage(imageSize: bounds.size) }
      guard parts.count == regions.count, parts.allSatisfy({ $0.count >= 3 }), let shape = Shape(parts) else { return nil }
      return Face(parts: parts, tone: Self.tone(small, shape.cheeks.map { CGPoint(x: $0.x * CGFloat(wide) / bounds.width, y: $0.y * CGFloat(tall) / bounds.height) }, reach: max(2, Int(shape.width * k * 0.033))),
                  strength: 1, seen: last ?? 0)
    }
  }
  /// The color of their skin: the middle value of a small patch on each cheek, so a shine or a spot doesn't count.
  private static func tone(_ buffer: CVPixelBuffer, _ spots: [CGPoint], reach: Int) -> [Double] {
    CVPixelBufferLockBaseAddress(buffer, .readOnly); defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    let wide = CVPixelBufferGetWidth(buffer), tall = CVPixelBufferGetHeight(buffer), row = CVPixelBufferGetBytesPerRow(buffer)
    guard let base = CVPixelBufferGetBaseAddress(buffer)?.assumingMemoryBound(to: UInt8.self) else { return [0.7, 0.55, 0.47] }
    var sums = [0.0, 0.0, 0.0], count = 0.0
    for spot in spots {
      var values: [[UInt8]] = [[], [], []]
      // Pictures count from the bottom, memory from the top.
      let cx = Int(spot.x), cy = tall - 1 - Int(spot.y)
      for y in max(0, cy - reach)..<max(max(0, cy - reach), min(tall, cy + reach)) { for x in max(0, cx - reach)..<max(max(0, cx - reach), min(wide, cx + reach)) {
        let at = y * row + x * 4
        values[0].append(base[at + 2]); values[1].append(base[at + 1]); values[2].append(base[at])
      } }
      guard !values[0].isEmpty else { continue }
      for c in 0..<3 { values[c].sort(); sums[c] += Double(values[c][values[c].count / 2]) / 255 }
      count += 1
    }
    return count == 0 ? [0.7, 0.55, 0.47] : sums.map { $0 / count }
  }

  // MARK: Where everything is

  private static func middle(_ points: [CGPoint]) -> CGPoint {
    let n = CGFloat(max(1, points.count))
    return CGPoint(x: points.reduce(0) { $0 + $1.x } / n, y: points.reduce(0) { $0 + $1.y } / n)
  }
  private static func apart(_ a: CGPoint, _ b: CGPoint) -> CGFloat { hypot(a.x - b.x, a.y - b.y) }
  private static func width(_ outline: [CGPoint]) -> CGFloat { max(1, apart(outline.first ?? .zero, outline.last ?? .zero)) }

  /// The areas of one face, tilted the way the head is.
  private struct Shape {
    let width: CGFloat, face: [CGPoint], keep: [[CGPoint]], eyes: [[CGPoint]], mouth: [CGPoint]
    let under: [[CGPoint]], folds: [(CGPoint, CGPoint)], cheeks: [CGPoint]
    init?(_ parts: [[CGPoint]]) {
      let outline = parts[0], lips = parts[5], nose = parts[7]
      var pair = [parts[1], parts[2]]
      if middle(pair[0]).x > middle(pair[1]).x { pair.reverse() }
      let a = middle(pair[0]), b = middle(pair[1]), gap = apart(a, b), chin = middle(lips)
      let wide = max(StudioRetouch.width(outline), gap * 1.9)
      guard gap > 4, wide > 20 else { return nil }
      width = wide
      let side = CGPoint(x: (b.x - a.x) / gap, y: (b.y - a.y) / gap), between = CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2)
      var down = CGPoint(x: side.y, y: -side.x)
      if (chin.x - between.x) * down.x + (chin.y - between.y) * down.y < 0 { down = CGPoint(x: -down.x, y: -down.y) }
      func at(_ from: CGPoint, _ across: CGFloat, _ below: CGFloat) -> CGPoint { CGPoint(x: from.x + side.x * across + down.x * below, y: from.y + side.y * across + down.y * below) }
      func across(_ p: CGPoint) -> CGFloat { (p.x - between.x) * side.x + (p.y - between.y) * side.y }
      func below(_ p: CGPoint) -> CGFloat { (p.x - between.x) * down.x + (p.y - between.y) * down.y }
      func grown(_ points: [CGPoint], _ by: CGFloat) -> [CGPoint] {
        let m = middle(points)
        return points.map { CGPoint(x: m.x + ($0.x - m.x) * by, y: m.y + ($0.y - m.y) * by) }
      }
      // Vision has no points on the forehead, so an arc closes the outline over it.
      let jaw = across(outline[0]) <= across(outline[outline.count - 1]) ? outline : outline.reversed()
      let ends = (jaw[0], jaw[jaw.count - 1]), mid = CGPoint(x: (ends.0.x + ends.1.x) / 2, y: (ends.0.y + ends.1.y) / 2)
      let half = apart(ends.0, ends.1) / 2, rise = max(wide * 0.3, wide * 0.5 + below(mid))
      face = jaw + stride(from: 1, through: 12, by: 1).map { i -> CGPoint in
        let t = CGFloat(i) / 13 * .pi
        return at(mid, cos(t) * half, -sin(t) * rise)
      }
      eyes = pair.map { grown($0, 0.96) }
      keep = pair.map { grown($0, 1.25) } + [parts[3], parts[4]].map { grown($0, 1.15) } + [grown(lips, 1.06)]
      mouth = parts[6]
      under = pair.map { eye in
        let m = middle(eye), span = (eye.map(across).max()! - eye.map(across).min()!)
        let turn = stride(from: 0, through: 8, by: 1).map { CGFloat($0) / 8 * .pi }
        return turn.map { at(m, cos($0) * span * 0.60, span * (0.16 + 0.10 * sin($0))) } + turn.reversed().map { at(m, cos($0) * span * 0.56, span * (0.20 + 0.52 * sin($0))) }
      }
      let corners = (lips.min { across($0) < across($1) }!, lips.max { across($0) < across($1) }!)
      let wings = (nose.min { across($0) < across($1) }!, nose.max { across($0) < across($1) }!)
      folds = [(wings.0, corners.0, CGFloat(-1)), (wings.1, corners.1, CGFloat(1))].map { wing, corner, way in
        (at(wing, way * wide * 0.02, -wide * 0.02), at(corner, way * wide * 0.06, wide * 0.03))
      }
      cheeks = [(a, corners.0), (b, corners.1)].map { eye, corner in
        at(CGPoint(x: (eye.x + corner.x) / 2, y: (eye.y + corner.y) / 2), across(eye) * 0.12, 0)
      }
    }
  }

  /// Areas drawn white on black, three to a picture.
  private static func paint(_ wide: Int, _ tall: Int, _ draw: (CGContext, _ part: (Int) -> Void) -> Void) -> CIImage? {
    guard let canvas = CGContext(data: nil, width: wide, height: tall, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
    canvas.setFillColor(red: 0, green: 0, blue: 0, alpha: 1); canvas.fill(CGRect(x: 0, y: 0, width: wide, height: tall))
    canvas.setBlendMode(.lighten); canvas.setLineCap(.round)
    draw(canvas) { part in
      canvas.setFillColor(red: part == 0 ? 1 : 0, green: part == 1 ? 1 : 0, blue: part == 2 ? 1 : 0, alpha: 1)
      canvas.setStrokeColor(red: part == 0 ? 1 : 0, green: part == 1 ? 1 : 0, blue: part == 2 ? 1 : 0, alpha: 1)
    }
    // These are amounts, not colors: nothing may convert them.
    return canvas.makeImage().map { CIImage(cgImage: $0, options: [.colorSpace: NSNull()]) }
  }

  // MARK: The look

  private static func matrix(_ image: CIImage, _ r: [CGFloat], _ g: [CGFloat], _ b: [CGFloat], add: [CGFloat] = [0, 0, 0]) -> CIImage {
    image.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: r[0], y: r[1], z: r[2], w: 0), "inputGVector": CIVector(x: g[0], y: g[1], z: g[2], w: 0),
      "inputBVector": CIVector(x: b[0], y: b[1], z: b[2], w: 0), "inputBiasVector": CIVector(x: add[0], y: add[1], z: add[2], w: 0)])
  }
  /// The same sum in all three colors.
  private static func sum(_ image: CIImage, _ of: [CGFloat], add: CGFloat = 0, most: CGFloat = 1) -> CIImage { clamp(matrix(image, of, of, of, add: [add, add, add]), most) }
  private static func scaled(_ image: CIImage, _ by: CGFloat, add: CGFloat = 0, most: CGFloat = 1) -> CIImage { clamp(matrix(image, [by, 0, 0], [0, by, 0], [0, 0, by], add: [add, add, add]), most) }
  private static func clamp(_ image: CIImage, _ most: CGFloat = 1) -> CIImage {
    image.applyingFilter("CIColorClamp", parameters: ["inputMinComponents": CIVector(x: 0, y: 0, z: 0, w: 0), "inputMaxComponents": CIVector(x: most, y: most, z: most, w: 1)])
  }
  private static func soft(_ image: CIImage, _ radius: CGFloat) -> CIImage {
    radius < 0.2 ? image : image.clampedToExtent().applyingFilter("CIGaussianBlur", parameters: [kCIInputRadiusKey: radius]).cropped(to: image.extent)
  }
  private static func grow(_ image: CIImage, _ way: String, _ radius: CGFloat) -> CIImage {
    image.clampedToExtent().applyingFilter(way, parameters: [kCIInputRadiusKey: radius]).cropped(to: image.extent)
  }
  private static func times(_ a: CIImage, _ b: CIImage) -> CIImage { a.applyingFilter("CIMultiplyCompositing", parameters: [kCIInputBackgroundImageKey: b]) }
  private static func plus(_ a: CIImage, _ b: CIImage) -> CIImage { a.applyingFilter("CILinearDodgeBlendMode", parameters: [kCIInputBackgroundImageKey: b]) }
  /// How far `a` is above `b`, up to `most`.
  private static func above(_ a: CIImage, _ b: CIImage, _ most: CGFloat = 1) -> CIImage { clamp(b.applyingFilter("CISubtractBlendMode", parameters: [kCIInputBackgroundImageKey: a]), most) }
  private static func toward(_ from: CIImage, _ to: CIImage, _ mask: CIImage) -> CIImage {
    to.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: from, kCIInputMaskImageKey: mask])
  }

  private static func retouch(_ image: CIImage, _ face: Face, _ power: Double, _ bounds: CGRect) -> CIImage {
    guard let shape = Shape(face.parts) else { return image }
    let around = shape.face + shape.keep.flatMap { $0 }
    let xs = around.map(\.x), ys = around.map(\.y), edge = shape.width * 0.15
    let area = CGRect(x: xs.min()! - edge, y: ys.min()! - edge, width: xs.max()! - xs.min()! + edge * 2, height: ys.max()! - ys.min()! + edge * 2).integral.intersection(bounds)
    guard !area.isNull, area.width >= 16, area.height >= 16 else { return image }
    let w = min(240, shape.width), wide = Int((area.width * w / shape.width).rounded(.up)), tall = Int((area.height * w / shape.width).rounded(.up))
    let kx = CGFloat(wide) / area.width, ky = CGFloat(tall) / area.height, box = CGRect(x: 0, y: 0, width: wide, height: tall)
    let source = image.cropped(to: area).clampedToExtent()
      .transformed(by: CGAffineTransform(translationX: -area.minX, y: -area.minY).concatenating(CGAffineTransform(scaleX: kx, y: ky)), highQualityDownsample: kx < 0.6).cropped(to: box)
      // Drawn once at this size: left to itself, Core Image samples it differently each time it is used, and the difference shows as faint edges.
      .insertingIntermediate(cache: true)
    func here(_ p: CGPoint) -> CGPoint { CGPoint(x: (p.x - area.minX) * kx, y: (p.y - area.minY) * ky) }
    func path(_ points: [CGPoint]) -> CGPath { let p = CGMutablePath(); p.addLines(between: points.map(here)); p.closeSubpath(); return p }
    guard let first = paint(wide, tall, { canvas, part in
      part(0); canvas.addPath(path(shape.face)); canvas.fillPath()
      part(1); for one in shape.keep { canvas.addPath(path(one)); canvas.fillPath() }
      part(2); canvas.setLineWidth(w * 0.075)
      for (from, to) in shape.folds { canvas.move(to: here(from)); canvas.addLine(to: here(to)); canvas.strokePath() }
    }), let second = paint(wide, tall, { canvas, part in
      part(0); for one in shape.under { canvas.addPath(path(one)); canvas.fillPath() }
      part(1); for one in shape.eyes { canvas.addPath(path(one)); canvas.fillPath() }
      part(2); canvas.addPath(path(shape.mouth)); canvas.fillPath()
    }) else { return image }

    let whole = scaled(soft(sum(first, [1, 0, 0]), w * 0.03), 2, add: -1)
    let free = scaled(scaled(soft(sum(first, [0, 1, 0]), w * 0.014), 1.6), -1, add: 1)
    let folds = soft(sum(first, [0, 0, 1]), w * 0.02)
    let eyes = soft(sum(second, [0, 1, 0]), w * 0.006), mouth = soft(sum(second, [0, 0, 1]), w * 0.008)

    // Only what has the color of their skin: not hair, a beard, glasses or a hand holding something up.
    let t = face.tone.map { CGFloat($0) }
    let tone = CIImage(color: CIColor(red: t[0], green: t[1], blue: t[2], colorSpace: space) ?? CIColor(red: t[0], green: t[1], blue: t[2])).cropped(to: box)
    let y: [CGFloat] = [0.2126, 0.7152, 0.0722]
    func parted(_ image: CIImage) -> CIImage { matrix(image, y, [-y[0], -y[1], 1 - y[2]], [1 - y[0], -y[1], -y[2]], add: [0, 0.5, 0.5]) }
    let off = parted(soft(source, w * 0.012)).applyingFilter("CIDifferenceBlendMode", parameters: [kCIInputBackgroundImageKey: parted(tone)])
    let match = soft(sum(off, [-3.24, -5.76, -5.76], add: 2.1), w * 0.008)
    // Thin dark things are lost in that soft color: the rims of glasses, single hairs, nostrils. They are darker than what is right beside them, which a shaded cheek is not.
    let light = soft(sum(source, y), w * 0.005), near = grow(grow(light, "CIMorphologyMaximum", w * 0.03), "CIMorphologyMinimum", w * 0.03)
    let share = scaled(soft(near, w * 0.01), 1, add: 0.01).applyingFilter("CIDivideBlendMode", parameters: [kCIInputBackgroundImageKey: light])
    let lit = clamp(plus(soft(grow(scaled(share, 6, add: -2.52), "CIMorphologyMinimum", 2), w * 0.005), folds))
    let open = times(times(whole, free), lit), under = times(soft(sum(second, [1, 0, 0]), w * 0.02), open)
    let skin = times(open, match), p = CGFloat(max(0, power))

    // Even out the skin, keeping every edge (a guided filter).
    let reach = w * 0.035, mean = soft(source, reach)
    let spread = above(soft(times(source, source), reach), times(mean, mean))
    let held = scaled(spread, 1, add: 0.004).applyingFilter("CIDivideBlendMode", parameters: [kCIInputBackgroundImageKey: spread])
    let kept = soft(held, reach * 0.6), base = soft(times(mean, scaled(held, -1, add: 1)), reach * 0.6)
    var now = toward(source, plus(times(kept, source), base), scaled(skin, 0.35 * p))

    // Small dark spots fade; they don't vanish. A spot is what is darker than everything right around it.
    let seen = soft(now, w * 0.004), clean = soft(grow(grow(seen, "CIMorphologyMaximum", w * 0.03), "CIMorphologyMinimum", w * 0.03), w * 0.01)
    now = toward(now, plus(now, scaled(above(clean, seen, 0.26), 1, add: -0.012)), scaled(skin, 0.75 * p))

    // Fill in what is darker than the skin around it: smile lines and under the eyes, nowhere else, so the nose keeps its shape.
    let fold = above(soft(now, w * 0.05), soft(now, w * 0.008), 0.16)
    now = toward(now, plus(now, fold), plus(scaled(times(folds, skin), 0.28 * p), scaled(under, 0.22 * p)))
    // Under the eyes, bring light and color closer to the cheek.
    let need = above(tone, soft(now, w * 0.02), 0.13)
    now = toward(now, plus(now, need), scaled(times(under, scaled(match, 1.5)), 0.3 * p))

    // A touch more life in the skin: its own color, 5% stronger.
    let more: CGFloat = 0.05, rich = clamp(matrix(now, [1 + more - more * y[0], -more * y[1], -more * y[2]], [-more * y[0], 1 + more - more * y[1], -more * y[2]], [-more * y[0], -more * y[1], 1 + more - more * y[2]]))
    now = toward(now, rich, scaled(times(whole, match), p))

    // Give the nose, brows and lips back their shape.
    let shaped = now.clampedToExtent().applyingFilter("CIUnsharpMask", parameters: [kCIInputRadiusKey: w * 0.02, kCIInputIntensityKey: 0.18]).cropped(to: box)
    now = toward(now, shaped, scaled(times(whole, lit), p))

    // Eyes a little clearer, teeth a little less yellow.
    let clear = scaled(now.clampedToExtent().applyingFilter("CIUnsharpMask", parameters: [kCIInputRadiusKey: w * 0.03, kCIInputIntensityKey: 0.18]).cropped(to: box), 1.03)
    now = toward(now, clear, scaled(eyes, p))
    let teeth = times(sum(now, [-4.9, 7, 0]), sum(now, y.map { $0 * 5 }, add: -1.25))
    now = toward(now, sum(now, y.map { $0 * 1.05 }, add: 0.02), scaled(times(mouth, teeth), 0.30 * p))

    // Half gray is no change; lighter adds, darker takes away. That goes over the real frame.
    let change = scaled(source, -1, add: 1).applyingFilter("CIDissolveTransition", parameters: [kCIInputTargetImageKey: now, kCIInputTimeKey: 0.5]).cropped(to: box)
    let laid = change.clampedToExtent().transformed(by: CGAffineTransform(scaleX: 1 / kx, y: 1 / ky).concatenating(CGAffineTransform(translationX: area.minX, y: area.minY))).cropped(to: area)
    return laid.applyingFilter("CILinearLightBlendMode", parameters: [kCIInputBackgroundImageKey: image]).cropped(to: bounds)
  }
}
