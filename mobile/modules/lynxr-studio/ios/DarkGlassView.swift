import ExpoModulesCore
import UIKit

/// Dark glass: what is behind it shows through. iOS makes it more solid when Reduce Transparency is on.
final class DarkGlassView: ExpoView {
  private let glass = UIVisualEffectView(effect: nil)

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    overrideUserInterfaceStyle = .dark
    let tint = UIColor(red: 0.09, green: 0.07, blue: 0.08, alpha: 0.3)
    if #available(iOS 26.0, *) {
      let effect = UIGlassEffect(style: .clear)
      effect.tintColor = tint
      glass.effect = effect
      glass.cornerConfiguration = .capsule()
    } else {
      glass.effect = UIBlurEffect(style: .systemUltraThinMaterialDark)
      glass.contentView.backgroundColor = tint.withAlphaComponent(0.2)
    }
    addSubview(glass)
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    glass.frame = bounds
  }
}
