import UIKit
import UniformTypeIdentifiers
final class ShareViewController: UIViewController {
  private let label = UILabel()
  private let openButton = UIButton(type: .system)
  private var finished = false
  private var savedCount = 0
  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    preferredContentSize = CGSize(width: 380, height: 320)
    label.numberOfLines = 0; label.textAlignment = .center; label.text = "Checking video link…"
    label.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(label)
    openButton.setTitle("Analyze in Lynxr", for: .normal)
    openButton.titleLabel?.font = .preferredFont(forTextStyle: .headline)
    openButton.isHidden = true
    openButton.translatesAutoresizingMaskIntoConstraints = false
    openButton.addTarget(self, action: #selector(openInLynxr), for: .touchUpInside)
    view.addSubview(openButton)
    let close = UIButton(type: .system); close.setTitle("Done (Keep browsing)", for: .normal)
    close.translatesAutoresizingMaskIntoConstraints = false; close.addTarget(self, action: #selector(finish), for: .touchUpInside); view.addSubview(close)
    NSLayoutConstraint.activate([
      label.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 28), label.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -28), label.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
      openButton.topAnchor.constraint(equalTo: label.bottomAnchor, constant: 20), openButton.centerXAnchor.constraint(equalTo: view.centerXAnchor), openButton.heightAnchor.constraint(greaterThanOrEqualToConstant: 48),
      close.topAnchor.constraint(equalTo: openButton.bottomAnchor, constant: 8), close.centerXAnchor.constraint(equalTo: view.centerXAnchor), close.heightAnchor.constraint(greaterThanOrEqualToConstant: 48), close.bottomAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -20)])
    Task { await receive() }
  }
  @objc private func openInLynxr() {
    finished = true
    guard let url = URL(string: "lynxr-mobile://inbox") else {
      extensionContext?.completeRequest(returningItems: nil); return
    }
    var responder: UIResponder? = self
    while let current = responder {
      let selector = NSSelectorFromString("openURL:")
      if current.responds(to: selector) {
        current.perform(selector, with: url)
        break
      }
      responder = current.next
    }
    extensionContext?.completeRequest(returningItems: nil)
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
    guard !urls.isEmpty, urls.count <= 25 else { label.text = "Share up to 25 Instagram or TikTok video links. You can also paste multiple links directly in Lynxr."; return }
    do {
      let count = try SharedInbox.save(Array(urls), expected: snapshot)
      savedCount = count
      openButton.isHidden = false
      label.text = count == 0 ? "Already in your Lynxr queue. Tap Analyze in Lynxr to run batch analysis." : "Sent \(count) link\(count == 1 ? "" : "s") to Lynxr. Tap Analyze in Lynxr now, or keep browsing."
    } catch let error as NSError {
      label.text = error.domain == "LynxrAccountChanged" ? "Your Lynxr account changed. Open Lynxr to check the account, then share again. Nothing was saved." : error.domain == "LynxrInboxFull" ? "Your queue is full. Analyze or clear links in Lynxr, then share again." : "Couldn’t send these links. Open Lynxr and paste them there."
    }
  }
}
