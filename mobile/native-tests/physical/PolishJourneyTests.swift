import XCTest

/// Rendered UI acceptance against disposable local fixtures. Never runs on a phone.
final class PolishJourneyTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile.dev.mission012")
  override func setUpWithError() throws {
    #if !targetEnvironment(simulator)
    throw XCTSkip("Polish walkthrough uses only local Simulator fixtures")
    #endif
    continueAfterFailure = false
    addUIInterruptionMonitor(withDescription: "Simulator camera and speech") { alert in
      let text = alert.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " ").lowercased()
      guard ["camera", "microphone", "speech"].contains(where: text.contains) else { return false }
      if alert.buttons["Allow"].firstMatch.exists { alert.buttons["Allow"].firstMatch.tap(); return true }; return false
    }
  }
  func evidence(_ name: String) {
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = name; shot.lifetime = .keepAlways; add(shot)
  }
  func dismissPasswordPrompt() {
    for surface in [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
      if surface.staticTexts["Save Password?"].exists && surface.buttons["Not Now"].exists { surface.buttons["Not Now"].tap() }
    }
  }
  func tap(_ name: String) {
    dismissPasswordPrompt()
    let button = app.buttons[name].firstMatch
    XCTAssertTrue(button.waitForExistence(timeout: 20), name)
    for _ in 0..<12 {
      if button.isHittable { break }
      if name == "All videos", button.frame.minY > 70, button.frame.maxY < app.frame.maxY - 140 {
        button.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); return
      }
      if button.frame.minY < 70 { app.swipeDown() } else { app.swipeUp() }
    }
    if !button.isHittable { evidence("Blocked " + name); print(button.debugDescription) }; XCTAssertTrue(button.isHittable, name); button.tap()
  }
  func open(_ path: String) {
    if app.buttons["Back to shots"].exists { tap("Back to shots") }
    if app.buttons["Back to projects"].exists { tap("Back to projects") }
    if app.buttons["Back to library"].exists { tap("Back to library") }
    if path.isEmpty { return }
    if path == "settings" { tap("Account"); return }
    tap("Menu")
    tap(["create":"New script", "projects":"Creator projects", "discover":"Campaigns & ideas"][path]!)
  }
  func signIn() {
    app.terminate(); app.launch()
    if app.buttons["Account"].waitForExistence(timeout: 5) {
      tap("Account")
      if app.staticTexts["creator-p0-web-a@example.invalid"].waitForExistence(timeout: 5) {
        open(""); XCTAssertTrue(app.buttons["Menu"].waitForExistence(timeout: 15)); return
      }
      tap("Sign out")
    }
    let email = app.textFields["Email"]
    XCTAssertTrue(email.waitForExistence(timeout: 20)); evidence("00 Sign in")
    email.tap(); email.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: (email.value as? String)?.count ?? 0)); for c in "creator-p0-web-a@example.invalid" { email.typeText(String(c)) }; XCTAssertEqual(email.value as? String, "creator-p0-web-a@example.invalid")
    let password = app.secureTextFields["Password"]
    password.tap(); password.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: (password.value as? String)?.count ?? 0)); for c in "LynxrQaLocalOnly42!" { password.typeText(String(c)) }; XCTAssertEqual((password.value as? String)?.count, 19); password.typeText("\n")
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 30))
    for surface in [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
      if surface.staticTexts["Save Password?"].exists && surface.buttons["Not Now"].exists { surface.buttons["Not Now"].tap() }
    }
  }
  func findFixture() {
    let search = app.textFields["Search library"]
    search.tap()
    for c in "QA fixture" { search.typeText(String(c)) }
    XCTAssertEqual(search.value as? String, "QA fixture")
    search.typeText("\n")
    tap("script-creator-p0-script-a")
  }
  func test01PrimaryScreens() {
    signIn(); evidence("01 Library initial"); tap("All videos"); evidence("01 Library")
    findFixture(); XCTAssertTrue(app.buttons["Record with teleprompter"].waitForExistence(timeout: 15)); evidence("02 Script")
    tap("Record with teleprompter"); XCTAssertTrue(app.buttons["record-shot"].waitForExistence(timeout: 15)); evidence("03 Shots")
    tap("Back to projects"); evidence("06 Projects")
  }
  func test03OtherScreens() {
    signIn()
    open("create"); XCTAssertTrue(app.textFields["Video URL"].waitForExistence(timeout: 15)); evidence("07 Create")
    let url = app.textFields["Video URL"]; url.tap(); for c in "https://www.instagram.com/reel/PolishQA1234/" { url.typeText(String(c)) }; XCTAssertEqual(url.value as? String,"https://www.instagram.com/reel/PolishQA1234/"); XCTAssertTrue(app.keyboards.firstMatch.exists); evidence("08 Create keyboard"); url.typeText("\n")
    tap("Review source and brand"); XCTAssertTrue(app.buttons["Generate script"].waitForExistence(timeout: 10)); XCTAssertEqual(app.switches["Content rights and AI processing consent"].value as? String, "0"); evidence("09 Create review")
    open("discover"); XCTAssertTrue(app.buttons["Analyze brief locally"].waitForExistence(timeout: 15)); evidence("10 Campaigns")
    open("settings"); XCTAssertTrue(app.buttons["Privacy policy"].waitForExistence(timeout: 15)); evidence("11 Settings")
    tap("App information"); evidence("12 App information")
    open("")
  }
  func waitForPreview() {
    let video = app.otherElements["Video preview"].firstMatch
    XCTAssertTrue(video.waitForExistence(timeout: 15))
    let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", "Ready"), object: video)
    XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 30), .completed, "Wait for actual native player readiness before assessing the preview")
  }
  func test02EditorExport() {
    signIn(); open("projects"); tap("project-16000000-0000-4000-8000-000000000016")
    tap("Edit clips")
    waitForPreview()
    evidence("13 Editor")
    tap("Use full selected take"); tap("Start later +0.25s"); tap("End earlier −0.25s")
    XCTAssertEqual(app.textFields["Trim start seconds"].value as? String,"0.25")
    XCTAssertEqual(app.textFields["Trim end seconds"].value as? String,"2.75")
    evidence("19 Labeled trim controls")
    tap("Captions & text")
    XCTAssertTrue(app.buttons["Transcribe selected take"].waitForExistence(timeout: 10))
    evidence("20 Optional captions")
    tap("Captions & text"); tap("Save shot edits")
    if !app.buttons["Preview take"].firstMatch.exists { tap("Takes · 1") }; tap("Preview take"); waitForPreview(); evidence("14 Editor preview")
    tap("Review export"); evidence("15 Export")
    let captions = app.switches["Include captions and text overlays"]
    XCTAssertTrue(captions.exists); XCTAssertEqual(captions.value as? String, "0")
    for _ in 0..<8 where !captions.isHittable { app.swipeUp() }
    captions.tap(); XCTAssertEqual(captions.value as? String,"1")
    captions.tap(); XCTAssertEqual(captions.value as? String,"0")
    let completed = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Export done ·"))
    let before = completed.count
    tap("Export playable MP4")
    let exported = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in completed.count > before }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [exported], timeout: 120), .completed)
    let share = app.buttons["Share finished video"].firstMatch
    XCTAssertTrue(share.waitForExistence(timeout: 120)); evidence("16 Finished export")
    tap("Play finished MP4"); waitForPreview(); evidence("17 Playback")
    tap("Share finished video"); XCTAssertTrue(app.buttons["Share to Instagram"].waitForExistence(timeout: 15)); waitForPreview(); evidence("18 Sharing"); tap("Done")
  }
  func test04RecorderControls() {
    signIn(); tap("All videos"); findFixture(); tap("Record with teleprompter"); tap("record-shot")
    XCTAssertTrue(app.buttons["Prompter settings"].waitForExistence(timeout: 20))
    evidence("04 Recorder")
    tap("Prompter settings"); tap("Text 27"); tap("Speed 24")
    XCTAssertTrue(app.buttons["Text 33"].exists); XCTAssertTrue(app.buttons["Speed 36"].exists)
    evidence("05 Recorder controls")
    tap("Prompter settings"); tap("Hide prompter"); XCTAssertFalse(app.staticTexts["Teleprompter"].exists)
    tap("Show prompter"); tap("Next beat")
    XCTAssertTrue(app.buttons["Use rear camera"].exists)
    tap("Back to shots")
  }

  func test05FeedbackConsent() {
    signIn(); tap("Account"); tap("Feedback")
    let context = app.switches["Include technical context"]
    XCTAssertEqual(context.value as? String, "0")
    let field = app.textFields["Feedback message or correction"].firstMatch
    let text = app.textViews["Feedback message or correction"].firstMatch
    let input = text.exists ? text : field
    XCTAssertTrue(input.exists); input.tap()
    for c in "Synthetic MVP feedback acceptance only" { input.typeText(String(c)) }
    for _ in 0..<8 where !context.isHittable { app.swipeUp() }
    context.tap()
    let consent = app.switches["I agree to send this feedback to Lynxr support"]
    for _ in 0..<8 where !consent.isHittable { app.swipeUp() }
    XCTAssertEqual(consent.value as? String, "0"); consent.tap()
    evidence("21 Feedback form")
    tap("Send feedback")
    XCTAssertTrue(app.staticTexts["Feedback received."].waitForExistence(timeout: 30))
    evidence("22 Feedback received")
  }

}
