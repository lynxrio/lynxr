import UIKit
import UniformTypeIdentifiers
final class ShareViewController: UIViewController {
  private let label = UILabel()
  private var finished = false
  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    preferredContentSize = CGSize(width: 380, height: 300)
    label.numberOfLines = 0; label.textAlignment = .center; label.text = "Checking video link…"
    label.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(label)
    let close = UIButton(type: .system); close.setTitle("Done", for: .normal)
    close.translatesAutoresizingMaskIntoConstraints = false; close.addTarget(self, action: #selector(finish), for: .touchUpInside); view.addSubview(close)
    NSLayoutConstraint.activate([
      label.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 28), label.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -28), label.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
      close.topAnchor.constraint(equalTo: label.bottomAnchor, constant: 24), close.centerXAnchor.constraint(equalTo: view.centerXAnchor), close.heightAnchor.constraint(greaterThanOrEqualToConstant: 48), close.bottomAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -20)])
    Task { await receive() }
  }
  @objc private func finish() { finished = true; extensionContext?.completeRequest(returningItems: nil) }
  @MainActor private func receive() async {
    let snapshot: InboxOwnerState
    do { snapshot = try SharedInbox.capture() }
    catch { label.text = "Open Lynxr and sign in before sharing a link. Then share again. Nothing was saved."; return }
    var candidates = Set<String>()
    for item in extensionContext?.inputItems as? [NSExtensionItem] ?? [] {
      if let text = item.attributedContentText?.string { candidates.insert(text) }
      for provider in item.attachments ?? [] {
        for type in [UTType.url.identifier, UTType.plainText.identifier] where provider.hasItemConformingToTypeIdentifier(type) {
          let value: NSSecureCoding? = await withCheckedContinuation { continuation in
            provider.loadItem(forTypeIdentifier: type, options: nil) { item, _ in continuation.resume(returning: item) }
          }
          guard !finished else { return }
          if let url = value as? URL { candidates.insert(url.absoluteString) }
          else if let text = value as? String { candidates.insert(text) }
        }
      }
    }
    let urls = Set(candidates.flatMap { LinkParser.supported(in: $0) })
    guard !finished else { return }
    guard !urls.isEmpty, urls.count <= 8 else { label.text = "Share up to eight Instagram or TikTok video links. You can also paste a link in Lynxr."; return }
    do {
      let count = try SharedInbox.save(Array(urls), expected: snapshot)
      label.text = count == 0 ? "Already saved in your Lynxr inbox. No processing has started." : "Saved \(count) link\(count == 1 ? "" : "s"). Keep browsing; open Lynxr later to review and authorize processing."
    } catch let error as NSError {
      label.text = error.domain == "LynxrAccountChanged" ? "Your Lynxr account changed. Open Lynxr to check the account, then share again. Nothing was saved." : error.domain == "LynxrInboxFull" ? "Your inbox is full. Review saved links in Lynxr, then share again." : "Couldn’t save these links. Open Lynxr and paste them there."
    }
  }
}
