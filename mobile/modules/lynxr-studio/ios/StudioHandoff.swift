import UIKit
import Photos
import AVFoundation

/// OS-mediated export only. No platform credentials, network publishing or arbitrary URLs.
@MainActor final class StudioHandoff {
  static let shared = StudioHandoff()
  private var busy = false
  private var activity: UIActivityViewController?
  private var continuation: CheckedContinuation<String, Error>?

  func accountChanged() {
    activity?.dismiss(animated: false)
    finish(.failure(StudioError("Account changed. The handoff was closed; your original video is retained.")))
  }
  private func finish(_ result: Result<String, Error>) {
    guard let pending = continuation else { return }
    continuation = nil; activity = nil
    pending.resume(with: result)
  }
  static func exportURL(_ store: StudioStore, _ owner: String, _ project: String, _ exportID: String) async throws -> URL {
    let manifest = try store.load(owner, project)
    guard let exports = manifest["exports"] as? [StudioJSON],
      let export = exports.first(where: { $0["id"] as? String == exportID }),
      export["status"] as? String == "done", let file = export["file"] as? String,
      file.hasPrefix("exports/"), file.hasSuffix(".mp4") else {
      throw StudioError("Choose a completed MP4 export.")
    }
    let url = try store.mediaURL(owner, project, file)
    let details = try await StudioMedia.inspect(url)
    try store.check(owner)
    guard let duration = details["duration"] as? Double, duration.isFinite, duration > 0,
      let width = details["width"] as? Int, width > 0, let height = details["height"] as? Int, height > 0 else {
      throw StudioError("This export is not a playable video. Export it again; your takes are retained.")
    }
    return url
  }
  func share(_ owner: String, _ project: String, _ exportID: String) async throws -> String {
    guard !busy else { throw StudioError("Finish the current save or share first.") }
    busy = true; defer { busy = false }
    let url = try await Self.exportURL(StudioStore.shared, owner, project, exportID)
    guard let window = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
      .filter({ $0.activationState == .foregroundActive }).flatMap({ $0.windows }).first(where: { $0.isKeyWindow }),
      var presenter = window.rootViewController else { throw StudioError("Open Lynxr to share this video.") }
    while let presented = presenter.presentedViewController { presenter = presented }
    try StudioStore.shared.check(owner)
    let controller = UIActivityViewController(activityItems: [url], applicationActivities: nil)
    controller.overrideUserInterfaceStyle = .light
    if UIDevice.current.userInterfaceIdiom == .pad, let popover = controller.popoverPresentationController {
      popover.sourceView = presenter.view
      popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.maxY - 30, width: 1, height: 1)
    }
    return try await withCheckedThrowingContinuation { pending in
      self.continuation = pending; self.activity = controller
      controller.completionWithItemsHandler = { [weak self] type, completed, _, error in
        Task { @MainActor in
          guard let self else { return }
          do {
            try StudioStore.shared.check(owner)
            if error != nil { throw StudioError("The receiving app couldn’t accept this video. Your original is retained.") }
            self.finish(.success(completed ? (type == .saveToCameraRoll ? "saved" : "shared") : "cancelled"))
          } catch { self.finish(.failure(error)) }
        }
      }
      presenter.present(controller, animated: !UIAccessibility.isReduceMotionEnabled)
    }
  }
  func save(_ owner: String, _ project: String, _ exportID: String) async throws -> String {
    guard !busy else { throw StudioError("Finish the current save or share first.") }
    busy = true; defer { busy = false }
    let url = try await Self.exportURL(StudioStore.shared, owner, project, exportID)
    let permission = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
    try StudioStore.shared.check(owner)
    guard permission == .authorized || permission == .limited else {
      throw StudioError("Allow Photos additions in iOS Settings, or use Share video → Save to Files. Your video is still in Lynxr.")
    }
    try await PHPhotoLibrary.shared().performChanges {
      PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: url)
    }
    try StudioStore.shared.check(owner)
    return "saved"
  }
}
