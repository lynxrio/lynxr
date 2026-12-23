import AVFoundation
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

  /// Nothing may buzz or chime into a take.
  nonisolated static func quietForRecording() {
    try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(false)
  }
}
