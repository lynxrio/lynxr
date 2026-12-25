import UIKit
import AVFoundation

/// The live preview of a plan. A rebuilt timeline gets ready underneath and is swapped in once it has a frame to show.
final class StudioPlayer: UIView {
  private final class Deck {
    let player = AVPlayer(), layer: AVPlayerLayer, cut: StudioCut, shape: [String]
    var plan: StudioPlan
    var ticker: Any?, ending: NSObjectProtocol?
    init(_ plan: StudioPlan, _ cut: StudioCut, _ shape: [String]) {
      self.plan = plan; self.cut = cut; self.shape = shape; layer = AVPlayerLayer(player: player)
      layer.videoGravity = .resizeAspect; player.actionAtItemEnd = .pause
    }
    func close() {
      player.pause()
      if let ticker = ticker { player.removeTimeObserver(ticker) }; ticker = nil
      if let ending = ending { NotificationCenter.default.removeObserver(ending) }; ending = nil
      player.replaceCurrentItem(with: nil); layer.removeFromSuperlayer()
    }
  }
  /// Frames are drawn at this width while editing; the finished video uses the full 1080.
  private static let width = 720.0
  var onState: (String, Double, String) -> Void = { _, _, _ in }
  var onTime: (Double) -> Void = { _ in }
  var onEnd: () -> Void = {}
  private let store: StudioStore
  private var owner = "", project = "", raw = "", playing = false
  private var sources = StudioSources()
  private var deck: Deck?, position = 0.0, ended = false
  private var stale = false, work: Task<Void, Never>?, epoch = 0
  private var target: (time: Double, exact: Bool)?, seeking = false
  private var away = false, observers: [NSObjectProtocol] = []

  init(store: StudioStore = .shared) {
    self.store = store
    super.init(frame: .zero)
    clipsToBounds = true
    let center = NotificationCenter.default
    func on(_ name: Notification.Name, _ body: @escaping (StudioPlayer, Notification) -> Void) {
      observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in if let self = self { body(self, note) } })
    }
    on(UIApplication.didEnterBackgroundNotification) { me, _ in me.away = true; me.playback() }
    on(UIApplication.willEnterForegroundNotification) { me, _ in me.away = false; me.playback() }
    on(AVAudioSession.interruptionNotification) { me, note in
      if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.ended.rawValue { me.playback() }
    }
    on(Notification.Name("LynxrStudioAccountChanged")) { me, note in
      if note.userInfo?["owner"] as? String == me.owner { if me.deck == nil { me.stale = true; me.pump() } } else { me.clear() }
    }
  }
  required init?(coder: NSCoder) { nil }
  deinit {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    work?.cancel(); deck?.close()
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin(); CATransaction.setDisableActions(true)
    for layer in layer.sublayers ?? [] { layer.frame = bounds }
    CATransaction.commit()
  }
  override func didMoveToWindow() { super.didMoveToWindow(); playback() }
  private func clear() {
    epoch += 1; work?.cancel(); work = nil
    deck?.close(); deck = nil; target = nil; seeking = false; ended = false; position = 0; sources = StudioSources()
  }

  func show(owner: String, project: String, plan: String, playing: Bool) {
    if owner != self.owner || project != self.project { clear(); self.owner = owner; self.project = project; raw = "" }
    if plan != raw { raw = plan; stale = true }
    if playing != self.playing {
      self.playing = playing
      if playing, ended, target == nil { seek(0, exact: true) }
    }
    playback(); pump()
  }
  private func pump() {
    guard work == nil, stale, !raw.isEmpty, !owner.isEmpty, !project.isEmpty else { return }
    let mine = epoch
    // Quick changes, like dragging a slider, collapse into the newest one.
    work = Task { @MainActor [weak self] in
      while let self = self, self.epoch == mine, self.stale { self.stale = false; await self.refresh(mine) }
      if let self = self, self.epoch == mine { self.work = nil }
    }
  }
  private func refresh(_ mine: Int) async {
    let raw = self.raw, owner = self.owner, project = self.project, store = self.store
    var fresh: Deck?
    do {
      try store.check(owner)
      let plan = try await Task.detached(priority: .userInitiated) { try StudioPlan(raw, words: false) }.value
      guard epoch == mine else { return }
      var copies: [StudioCopies.Kind: URL] = [:]
      for kind in Set(plan.clips.compactMap(\.copy)) {
        if let url = try StudioCopies.ready(store, owner, project, kind) { copies[kind] = url } else { prepare(kind, mine) }
      }
      let shape = StudioCut.shape(plan, copies: copies)
      if let deck = deck, deck.shape == shape {
        if deck.plan != plan, let item = deck.player.currentItem {
          deck.plan = plan; item.audioMix = deck.cut.mix(plan); item.videoComposition = deck.cut.look(plan, width: Self.width)
        }
        return
      }
      if deck == nil { onState("loading", 0, "") }
      let cut = try await StudioCut.build(plan, sources, copies: copies) { try store.mediaURL(owner, project, $0) }
      guard epoch == mine else { return }
      let item = AVPlayerItem(asset: cut.composition)
      item.audioTimePitchAlgorithm = .spectral; item.audioMix = cut.mix(plan); item.videoComposition = cut.look(plan, width: Self.width)
      let next = Deck(plan, cut, shape); fresh = next
      next.layer.frame = bounds; layer.insertSublayer(next.layer, at: 0)
      next.player.replaceCurrentItem(with: item)
      for _ in 0..<1500 where item.status == .unknown { try await Task.sleep(nanoseconds: 10_000_000); guard epoch == mine else { next.close(); return } }
      guard item.status == .readyToPlay else { throw StudioError("This preview couldn’t be shown. Undo your last change and try again. Your clips are safe.") }
      if let deck = deck, deck.player.rate != 0 { deck.player.pause(); position = deck.player.currentTime().seconds }
      var at = -1.0
      // The person may keep scrubbing while this gets ready; land where they are now.
      while at != position {
        at = position
        await next.player.seek(to: StudioCut.time(place(at, plan)), toleranceBefore: .zero, toleranceAfter: .zero)
        guard epoch == mine else { next.close(); return }
      }
      for _ in 0..<100 where !next.layer.isReadyForDisplay { try await Task.sleep(nanoseconds: 10_000_000); guard epoch == mine else { next.close(); return } }
      try store.check(owner)
      if position != at { target = target ?? (position, true) }
      position = min(position, plan.total); if ended, position < plan.total - 0.05 { ended = false }
      deck?.close(); deck = next; fresh = nil; seeking = false; watch(next)
      onState("ready", plan.total, "")
      if target != nil { chase() } else { onTime(position) }
      playback()
    } catch {
      fresh?.close()
      guard epoch == mine, !(error is CancellationError) else { return }
      onState("failed", deck?.plan.total ?? 0, (error as? StudioError)?.message ?? "This preview couldn’t be shown. Try again. Your clips are safe.")
    }
  }
  /// Prepares a clip's sound off to the side. Until it is ready the original plays, or nothing for a very fast clip.
  private func prepare(_ kind: StudioCopies.Kind, _ mine: Int) {
    let owner = self.owner, project = self.project, store = self.store, sources = self.sources
    Task { @MainActor [weak self] in
      guard let url = try? store.mediaURL(owner, project, kind.file), (try? await sources.open(url))?.audio != nil,
            (try? await StudioCopies.make(store, owner, project, kind)) != nil, let self = self, self.epoch == mine else { return }
      self.stale = true; self.pump()
    }
  }
  /// The last moment with a frame of its own.
  private func place(_ time: Double, _ plan: StudioPlan) -> Double { min(max(0, time), max(0, plan.total - 1.0 / 30)) }
  private func watch(_ deck: Deck) {
    deck.ticker = deck.player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 30), queue: .main) { [weak self, weak deck] time in
      guard let self = self, let deck = deck, self.deck === deck, !self.seeking, deck.player.rate != 0, time.seconds.isFinite else { return }
      self.position = min(time.seconds, deck.plan.total); self.onTime(self.position)
    }
    deck.ending = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: deck.player.currentItem, queue: .main) { [weak self, weak deck] _ in
      guard let self = self, let deck = deck, self.deck === deck, !self.seeking else { return }
      self.position = deck.plan.total; self.ended = true; self.onTime(self.position); self.onEnd()
    }
  }
  func seek(_ time: Double, exact: Bool) {
    guard time.isFinite else { return }
    position = max(0, min(time, deck?.plan.total ?? time)); ended = false; target = (position, exact); chase()
  }
  private func chase() {
    guard let deck = deck, !seeking, let next = target else { return }
    target = nil; seeking = true
    let slack = next.exact ? CMTime.zero : CMTime(value: 1, timescale: 5)
    deck.player.seek(to: StudioCut.time(place(next.time, deck.plan)), toleranceBefore: slack, toleranceAfter: slack) { [weak self, weak deck] _ in
      DispatchQueue.main.async {
        guard let self = self, let deck = deck, self.deck === deck else { return }
        self.seeking = false
        if self.target != nil { self.chase() } else { self.onTime(next.time); self.playback() }
      }
    }
  }
  private func playback() {
    guard let deck = deck else { return }
    guard playing, !away, window != nil, !ended, (try? store.check(owner)) != nil else { deck.player.pause(); return }
    guard deck.player.rate == 0 else { return }
    StudioVoice.aloud()
    deck.player.play()
  }
}
