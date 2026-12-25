import CoreImage

/// Filters, adjustments, effects and transitions. Plain color math in the video's own color space, so nothing shifts by itself.
/// `s` is the frame's size against 1080 wide, so a small preview and the finished video look alike.
enum StudioLook {
  static func about(_ frame: CGRect, _ change: CGAffineTransform) -> CGAffineTransform {
    CGAffineTransform(translationX: -frame.midX, y: -frame.midY).concatenating(change).concatenating(CGAffineTransform(translationX: frame.midX, y: frame.midY))
  }
  private static func controls(_ image: CIImage, saturation: Double = 1, contrast: Double = 1, brightness: Double = 0) -> CIImage {
    image.applyingFilter("CIColorControls", parameters: [kCIInputSaturationKey: saturation, kCIInputContrastKey: contrast, kCIInputBrightnessKey: brightness])
  }
  private static func gains(_ image: CIImage, _ r: Double, _ g: Double, _ b: Double) -> CIImage {
    image.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: r, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: g, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: b, w: 0)])
  }
  private static func gray(_ image: CIImage) -> CIImage {
    let luma = CIVector(x: 0.2126, y: 0.7152, z: 0.0722, w: 0)
    return image.applyingFilter("CIColorMatrix", parameters: ["inputRVector": luma, "inputGVector": luma, "inputBVector": luma])
  }
  private static func blur(_ image: CIImage, _ radius: Double) -> CIImage {
    radius < 0.3 ? image : image.clampedToExtent().applyingFilter("CIGaussianBlur", parameters: [kCIInputRadiusKey: radius]).cropped(to: image.extent)
  }
  static func fade(_ image: CIImage, _ opacity: Double) -> CIImage {
    opacity >= 0.999 ? image : image.applyingFilter("CIColorMatrix", parameters: ["inputAVector": CIVector(x: 0, y: 0, z: 0, w: max(0, opacity))])
  }
  private static func mix(_ from: CIImage, _ to: CIImage, _ amount: Double) -> CIImage {
    if amount <= 0.001 { return from }; if amount >= 0.999 { return to }
    return from.applyingFilter("CIDissolveTransition", parameters: [kCIInputTargetImageKey: to, kCIInputTimeKey: amount]).cropped(to: from.extent)
  }
  private static func solid(_ level: Double, _ alpha: Double, _ frame: CGRect) -> CIImage {
    CIImage(color: CIColor(red: level, green: level, blue: level, alpha: alpha)).cropped(to: frame)
  }
  private static func vignette(_ image: CIImage, _ amount: Double) -> CIImage {
    let box = image.extent, reach = hypot(box.width, box.height) / 2
    let shade = CIFilter(name: "CIRadialGradient", parameters: [kCIInputCenterKey: CIVector(x: box.midX, y: box.midY), "inputRadius0": reach * 0.45, "inputRadius1": reach * 1.05,
      "inputColor0": CIColor(red: 0, green: 0, blue: 0, alpha: 0), "inputColor1": CIColor(red: 0, green: 0, blue: 0, alpha: 0.85 * amount)])!.outputImage!
    return shade.cropped(to: box).composited(over: image)
  }

  static func filter(_ image: CIImage, _ kind: String?, _ amount: Double, _ s: Double) -> CIImage {
    guard let kind = kind, amount > 0 else { return image }
    let looked: CIImage
    switch kind {
    case "warm": looked = controls(gains(image, 1.09, 1.01, 0.84), saturation: 1.08)
    case "cool": looked = controls(gains(image, 0.87, 0.99, 1.12), saturation: 1.02)
    case "pop": looked = controls(image, saturation: 1.42, contrast: 1.14)
    case "fade": looked = controls(image, saturation: 0.78, contrast: 0.76, brightness: 0.06)
    case "mono": looked = gray(image)
    case "noir": looked = vignette(controls(gray(image), contrast: 1.5, brightness: -0.04), 0.6)
    case "film":
      let toned = controls(image, saturation: 0.82, contrast: 1.06).applyingFilter("CIColorPolynomial", parameters: [
        "inputRedCoefficients": CIVector(x: 0.03, y: 0.94, z: 0.12, w: -0.07), "inputGreenCoefficients": CIVector(x: 0.04, y: 0.94, z: 0.04, w: -0.04),
        "inputBlueCoefficients": CIVector(x: 0.09, y: 0.9, z: -0.04, w: -0.07)])
      looked = vignette(toned, 0.35)
    case "soft":
      let glow = blur(image, 16 * s)
      looked = controls(mix(image, glow.applyingFilter("CIScreenBlendMode", parameters: [kCIInputBackgroundImageKey: gains(image, 0.55, 0.55, 0.55)]), 0.6), contrast: 0.94, brightness: 0.01)
    default: return image
    }
    return mix(image, looked.cropped(to: image.extent), amount)
  }
  static func adjust(_ image: CIImage, _ a: StudioPlan.Adjust, _ s: Double) -> CIImage {
    if a == StudioPlan.Adjust() { return image }
    var out = image
    if a.warmth != 0 { out = gains(out, 1 + 0.16 * a.warmth, 1 + 0.02 * a.warmth, 1 - 0.22 * a.warmth) }
    if a.brightness != 0 {
      // A curve, not a shift: black stays black and white stays white.
      let bend = 0.75 * a.brightness, curve = CIVector(x: 0, y: 1 + bend, z: -bend, w: 0)
      out = out.applyingFilter("CIColorPolynomial", parameters: ["inputRedCoefficients": curve, "inputGreenCoefficients": curve, "inputBlueCoefficients": curve])
    }
    if a.contrast != 0 || a.saturation != 0 { out = controls(out, saturation: 1 + a.saturation, contrast: a.contrast < 0 ? 1 + 0.5 * a.contrast : 1 + 0.7 * a.contrast) }
    if a.sharpen > 0 { out = out.clampedToExtent().applyingFilter("CIUnsharpMask", parameters: [kCIInputRadiusKey: 2.5 * s, kCIInputIntensityKey: 1.2 * a.sharpen]).cropped(to: image.extent) }
    if a.vignette > 0 { out = vignette(out, a.vignette) }
    return out
  }

  /// `k` is how far the clip has gone (1 = at the cut). `arriving` is the clip after the cut.
  static func transition(_ image: CIImage, _ kind: String, _ k: Double, arriving: Bool, _ frame: CGRect, _ s: Double) -> CIImage {
    guard k > 0.001 else { return image }
    let side: Double = arriving ? 1 : -1
    func moved(_ change: CGAffineTransform) -> CIImage { image.transformed(by: change).cropped(to: frame).composited(over: solid(0, 1, frame)) }
    switch kind {
    case "black": return solid(0, k, frame).composited(over: image)
    case "white": return solid(1, k, frame).composited(over: image)
    case "blur": return blur(image, 46 * s * k)
    case "zoom": return blur(moved(about(frame, CGAffineTransform(scaleX: 1 + 0.9 * k, y: 1 + 0.9 * k))), 14 * s * k)
    case "slide": return moved(CGAffineTransform(translationX: side * k * frame.width, y: 0))
    case "spin":
      let angle = -side * k * .pi / 2
      // Just large enough that no corner shows while it turns.
      let cover = abs(cos(angle)) + frame.height / frame.width * abs(sin(angle))
      return blur(moved(about(frame, CGAffineTransform(scaleX: cover, y: cover).rotated(by: -angle))), 10 * s * k)
    default: return image
    }
  }

  static func effect(_ image: CIImage, _ effect: StudioPlan.Effect, _ time: Double, _ frame: CGRect, _ s: Double, flashes: [Double]) -> CIImage {
    let t = time - effect.start
    switch effect.kind {
    case "blur": return blur(image, 22 * s)
    case "shake":
      let x = (sin(t * 37) + sin(t * 61 + 1.3)) * 11 * s, y = (sin(t * 43 + 0.7) + sin(t * 71 + 2.1)) * 11 * s
      return image.transformed(by: about(frame, CGAffineTransform(scaleX: 1.06, y: 1.06)).concatenating(CGAffineTransform(translationX: x, y: y))).cropped(to: frame)
    case "zoom":
      let size = 1 + 0.07 * (1 - cos(t * .pi))
      return image.transformed(by: about(frame, CGAffineTransform(scaleX: size, y: size))).cropped(to: frame)
    case "split":
      // The colors drift apart, with a wider jump every so often.
      let jump = sin(t * 5.3) * sin(t * 13.7) > 0.55 ? 2.4 : 1
      let push = (9 + 5 * sin(t * 7)) * jump * s
      func only(_ r: Double, _ g: Double, _ b: Double, _ dx: Double) -> CIImage {
        gains(image, r, g, b).clampedToExtent().transformed(by: CGAffineTransform(translationX: dx, y: 0)).cropped(to: frame)
      }
      let blend = { (a: CIImage, b: CIImage) in a.applyingFilter("CIMaximumCompositing", parameters: [kCIInputBackgroundImageKey: b]) }
      return blend(only(1, 0, 0, -push), blend(only(0, 1, 0, 0), only(0, 0, 1, push))).cropped(to: frame)
    case "grain":
      let step = floor(time * 24), dx = (step * 127.1).truncatingRemainder(dividingBy: 997), dy = (step * 311.7).truncatingRemainder(dividingBy: 991)
      let pick = CIVector(x: 0, y: 0, z: 0, w: 1)
      let noise = CIFilter(name: "CIRandomGenerator")!.outputImage!
        .applyingFilter("CIColorMatrix", parameters: ["inputRVector": pick, "inputGVector": pick, "inputBVector": pick, "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: 0, y: 0, z: 0, w: 1)])
        .transformed(by: CGAffineTransform(translationX: -dx, y: -dy).concatenating(CGAffineTransform(scaleX: max(1, 2 * s), y: max(1, 2 * s)))).cropped(to: frame)
      return mix(image, noise.applyingFilter("CISoftLightBlendMode", parameters: [kCIInputBackgroundImageKey: image]).cropped(to: frame), 0.55)
    case "flash":
      guard let last = flashes.last(where: { $0 <= time + 1e-6 }), time - last < 0.25 else { return image }
      return solid(1, 0.75 * (1 - (time - last) / 0.25), frame).composited(over: image)
    default: return image
    }
  }
}
