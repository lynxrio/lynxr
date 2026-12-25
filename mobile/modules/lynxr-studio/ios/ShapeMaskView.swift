import ExpoModulesCore
import UIKit

/// Shows its second child only where its first child is drawn, and keeps up while that first child moves.
final class ShapeMaskView: ExpoView {
  private let body = UIView()
  private weak var shape: UIView?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    addSubview(body)
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    body.frame = bounds
  }
  override func mountChildComponentView(_ childComponentView: UIView, index: Int) {
    if index == 0, shape == nil {
      shape = childComponentView
      body.mask = childComponentView
    } else {
      body.addSubview(childComponentView)
    }
  }
  override func unmountChildComponentView(_ childComponentView: UIView, index: Int) {
    if childComponentView === shape {
      body.mask = nil
      shape = nil
    } else {
      childComponentView.removeFromSuperview()
    }
  }
}
