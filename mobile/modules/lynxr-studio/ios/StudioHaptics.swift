import AVFoundation
import CoreHaptics
import UIKit

/// Short touch effects for emphasis and rewards. See src/haptics.ts for when each one is used.
@MainActor enum StudioHaptics {
  static func play(_ kind: String) {
    // The camera's audio session silences haptics by default. The recorder turns this off again before it records.
    try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)
    switch kind {
    case "tick": UISelectionFeedbackGenerator().selectionChanged()
    case "tap": UIImpactFeedbackGenerator(style: .light).impactOccurred()
    case "hit": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
    case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
    case "reward":
      Task { @MainActor in
        let build = UIImpactFeedbackGenerator(style: .medium)
        build.prepare()
        for strength in [0.4, 0.65, 0.9] {
          build.impactOccurred(intensity: strength)
          try? await Task.sleep(nanoseconds: 90_000_000)
        }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
      }
    default: break
    }
  }

  private static var engine: CHHapticEngine?
  private static var last: CHHapticPatternPlayer?

  /// A weight landing: a knock with a low body under it. `strength` is 0 to 1, and more of it is harder, deeper and longer.
  /// `stop` is running into something hard, `slam` the biggest one there is. A new one cuts the last one off, so quick taps stay separate.
  static func thud(_ strength: Double, _ kind: String) {
    try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)
    let s = Float(min(1, max(0, strength)))
    guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else {
      UIImpactFeedbackGenerator(style: s > 0.5 ? .heavy : .medium).impactOccurred(intensity: CGFloat(0.4 + 0.6 * s))
      return
    }
    func knock(_ at: Double, _ power: Float, _ sharp: Float) -> CHHapticEvent {
      CHHapticEvent(eventType: .hapticTransient, parameters: [.init(parameterID: .hapticIntensity, value: power), .init(parameterID: .hapticSharpness, value: sharp)], relativeTime: at)
    }
    func body(_ at: Double, _ power: Float, _ length: Double) -> CHHapticEvent {
      CHHapticEvent(eventType: .hapticContinuous, parameters: [
        .init(parameterID: .hapticIntensity, value: power), .init(parameterID: .hapticSharpness, value: 0.02),
        .init(parameterID: .attackTime, value: 0), .init(parameterID: .decayTime, value: Float(length)), .init(parameterID: .sustained, value: 0),
      ], relativeTime: at, duration: length)
    }
    let events: [CHHapticEvent]
    switch kind {
    case "stop": events = [knock(0, 0.9, 0.75), knock(0.065, 0.45, 0.6)]
    case "slam": events = [knock(0, 1, 0.15), body(0.005, 1, 0.24), knock(0.03, 0.8, 0)]
    default: events = [knock(0, 0.35 + 0.65 * s, 0.5 - 0.4 * s), body(0.005, 0.2 + 0.8 * s, 0.03 + 0.1 * Double(s))]
    }
    do {
      if engine == nil {
        let made = try CHHapticEngine()
        made.playsHapticsOnly = true
        made.isAutoShutdownEnabled = true
        made.resetHandler = { Task { @MainActor in engine = nil } }
        engine = made
      }
      try engine?.start()
      try last?.stop(atTime: CHHapticTimeImmediate)
      last = try engine?.makePlayer(with: CHHapticPattern(events: events, parameters: []))
      try last?.start(atTime: CHHapticTimeImmediate)
    } catch {
      engine = nil
      last = nil
      UIImpactFeedbackGenerator(style: .heavy).impactOccurred(intensity: CGFloat(0.4 + 0.6 * s))
    }
  }

  /// Nothing may buzz or chime into a take.
  nonisolated static func quietForRecording() {
    try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(false)
  }
}
