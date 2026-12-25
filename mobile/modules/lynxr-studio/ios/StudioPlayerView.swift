import ExpoModulesCore
import UIKit

/// The editor's preview on the screen's side: props in, events out.
final class StudioPlayerView: ExpoView {
  let onState = EventDispatcher()
  let onTime = EventDispatcher()
  let onEnd = EventDispatcher()
  var ownerId = "", projectId = "", plan = "", playing = false
  private let player = StudioPlayer()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    addSubview(player)
    player.onState = { [weak self] state, duration, message in self?.onState(["state": state, "duration": duration, "message": message]) }
    player.onTime = { [weak self] time in self?.onTime(["time": time]) }
    player.onEnd = { [weak self] in self?.onEnd([:]) }
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    player.frame = bounds
  }
  func apply() { player.show(owner: ownerId, project: projectId, plan: plan, playing: playing) }
  func seek(_ time: Double, _ exact: Bool) { player.seek(time, exact: exact) }
}
