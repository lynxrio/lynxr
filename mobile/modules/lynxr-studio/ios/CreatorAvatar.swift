import UIKit
import PhotosUI
import UniformTypeIdentifiers

/// User-selected thumbnail only. No original metadata, photo path or credentials leave native code.
@MainActor final class CreatorAvatar: NSObject, PHPickerViewControllerDelegate {
  static let shared = CreatorAvatar()
  private var pending: CheckedContinuation<String?, Error>?
  private var picker: PHPickerViewController?
  private var owner: String?
  private var epoch = UUID()

  nonisolated static func thumbnail(_ data: Data) throws -> String {
    guard data.count <= 16 * 1024 * 1024, let image = AvatarPop.decode(data, max: 1600), let framed = AvatarPop.frame(image)
    else { throw StudioError("Choose a supported image smaller than 16 MB.") }
    for quality in [0.8, 0.6, 0.4, 0.25] {
      if let jpeg = AvatarPop.encode(framed, .jpeg, quality: quality), jpeg.count <= 48 * 1024 {
        return "data:image/jpeg;base64," + jpeg.base64EncodedString()
      }
    }
    throw StudioError("Couldn’t prepare a small profile image. Choose another photo.")
  }
  /// A saved photo as the app draws it: a circle with the head over the top. Nil means draw it as a plain circle.
  nonisolated static func popped(_ saved: String) async -> String? {
    await Task.detached(priority: .userInitiated) {
      guard let comma = saved.firstIndex(of: ","), let data = Data(base64Encoded: String(saved[saved.index(after: comma)...])),
        let image = AvatarPop.decode(data, max: 800), let png = AvatarPop.pop(image).flatMap({ AvatarPop.encode($0, .png) }) else { return nil }
      return "data:image/png;base64," + png.base64EncodedString()
    }.value
  }
  func accountChanged() {
    epoch = UUID(); picker?.dismiss(animated: false)
    finish(.failure(StudioError("Your account changed. The profile image was not saved.")))
  }
  private func finish(_ result: Result<String?, Error>) {
    guard let continuation = pending else { return }
    pending = nil; picker = nil; owner = nil
    continuation.resume(with: result)
  }
  func choose(_ expected: String) async throws -> String? {
    try StudioStore.shared.check(expected)
    guard pending == nil else { throw StudioError("Finish choosing the current photo first.") }
    guard let window = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
      .filter({ $0.activationState == .foregroundActive }).flatMap({ $0.windows }).first(where: { $0.isKeyWindow }),
      var presenter = window.rootViewController else { throw StudioError("Open Lynxr to choose a profile photo.") }
    while let next = presenter.presentedViewController { presenter = next }
    var config = PHPickerConfiguration(); config.filter = .images; config.selectionLimit = 1
    let controller = PHPickerViewController(configuration: config); controller.delegate = self
    owner = expected; epoch = UUID(); picker = controller
    return try await withCheckedThrowingContinuation { continuation in
      pending = continuation; presenter.present(controller, animated: !UIAccessibility.isReduceMotionEnabled)
    }
  }
  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: !UIAccessibility.isReduceMotionEnabled)
    guard let expected = owner else { return }
    guard let provider = results.first?.itemProvider else { finish(.success(nil)); return }
    let captured = epoch
    guard let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .image) == true }) else {
      finish(.failure(StudioError("Choose a supported image."))); return
    }
    provider.loadDataRepresentation(forTypeIdentifier: type) { data, error in
      Task { @MainActor in
        guard self.epoch == captured, self.pending != nil else { return }
        do {
          try StudioStore.shared.check(expected)
          guard error == nil, let data else { throw StudioError("Couldn’t load that photo. Try another image.") }
          let thumbnail = try await Task.detached(priority: .userInitiated) { try Self.thumbnail(data) }.value
          guard self.epoch == captured, self.pending != nil else { return }
          try StudioStore.shared.check(expected)
          self.finish(.success(thumbnail))
        } catch { self.finish(.failure(error)) }
      }
    }
  }
}
