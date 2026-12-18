import XCTest

/// Physical camera acceptance only. Uses the existing local test script, never injected media.
/// Screenshots can contain real camera images: keep xcresults private and out of Git.
final class DeviceStudioTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile.dev.mission012")
  let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  override func setUpWithError() throws {
    #if targetEnvironment(simulator)
    throw XCTSkip("This suite requires a physical iPhone; simulator capture is not evidence.")
    #endif
    continueAfterFailure = false
    addUIInterruptionMonitor(withDescription: "Authorized local camera, microphone and network") { alert in
      let text = alert.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " ").lowercased()
      guard ["camera", "microphone", "network"].contains(where: text.contains) else { return false }
      let allow = alert.buttons["Allow"].firstMatch
      guard allow.exists else { return false }
      allow.tap(); return true
    }
  }
  func permissions() {
    for _ in 0..<3 {
      let alert = springboard.alerts.firstMatch
      if alert.waitForExistence(timeout: 1) {
        let text = alert.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " ").lowercased()
        let allow = alert.buttons["Allow"].firstMatch
        if ["camera", "microphone", "network"].contains(where: text.contains), allow.exists { allow.tap() }
      }
    }
  }
  func tap(_ label: String) {
    if ["Creator projects", "Format Library", "New script"].contains(label), !app.buttons[label].exists, app.buttons["Menu"].exists { app.buttons["Menu"].tap() }
    if label.hasPrefix("script-"), !app.buttons[label].exists, app.buttons["All videos"].exists { app.buttons["All videos"].tap() }
    let button = app.buttons[label].firstMatch
    XCTAssertTrue(button.waitForExistence(timeout: 20), label)
    for _ in 0..<10 where !button.isHittable {
      if button.frame.minY < 100 { app.swipeDown() } else { app.swipeUp() }
    }
    XCTAssertTrue(button.isHittable, label); button.tap()
  }
  func evidence(_ name: String) {
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = name; shot.lifetime = .keepAlways; add(shot)
  }
  func signIn(address: String = "ios-local@example.invalid") {
    app.launch(); permissions()
    if app.buttons["Account"].waitForExistence(timeout: 3) {
      tap("Account")
      if app.staticTexts[address].exists { tap("Back to library") }
      else { tap("Sign out"); XCTAssertTrue(app.buttons["Sign in"].waitForExistence(timeout: 15)) }
    }
    if !app.buttons["Account"].waitForExistence(timeout: 3) {
      let email = app.textFields["Email"]
      XCTAssertTrue(email.waitForExistence(timeout: 20)); email.tap()
      for character in address { email.typeText(String(character)) }
      XCTAssertEqual(email.value as? String, address, "Verify actual entry before assessing Auth")
      let password = app.secureTextFields["Password"]; password.tap()
      for character in "LynxrLocalOnly42!" { password.typeText(String(character)) }
      XCTAssertEqual((password.value as? String)?.count, 17, "Verify masked password length, never log its contents")
      let submit = app.buttons["Sign in"].firstMatch
      print("SIGNIN_BUTTON enabled=\(submit.isEnabled) hittable=\(submit.isHittable) frame=\(submit.frame)")
      // Exercise the shipping keyboard-submit path; retain the button AX observation separately.
      password.typeText("\n"); permissions()
    }
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 30))
    if app.buttons["Not Now"].waitForExistence(timeout: 1) { tap("Not Now") }
    tap("Account")
    XCTAssertTrue(app.staticTexts[address].waitForExistence(timeout: 10), "Verify the intended synthetic account")
    tap("Back to library")
  }
  func test01PhysicalAuthenticationAndColdRecovery() {
    signIn(); app.terminate(); app.launch()
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 30))
    evidence("Physical authenticated library after cold launch")
  }
  func recordTake(_ name: String) {
    tap("Record take")
    let recording = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· recording")).firstMatch
    XCTAssertTrue(recording.waitForExistence(timeout: 15))
    Thread.sleep(forTimeInterval: 4)
    evidence(name)
    tap("Stop recording")
    let saved = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· saved")).firstMatch
    XCTAssertTrue(saved.waitForExistence(timeout: 20))
  }
  func test02PhysicalThreeClipsRetakeAndExport() {
    signIn(); tap("Refresh library"); tap("All videos")
    let script = app.buttons["script-11000000-0000-4000-8000-000000000011"].firstMatch
    XCTAssertTrue(script.waitForExistence(timeout: 20)); script.tap()
    tap("Record with teleprompter"); tap("record-shot"); permissions()
    let ready = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· ready")).firstMatch
    XCTAssertTrue(ready.waitForExistence(timeout: 30))
    tap("Prompter settings"); tap("Text 27"); tap("Speed 24"); tap("Countdown on"); tap("Prompter settings") // Turn the countdown off.
    recordTake("PRIVATE physical front camera and prompter during recording")
    tap("Next beat"); tap("Use rear camera")
    XCTAssertTrue(ready.waitForExistence(timeout: 20))
    recordTake("PRIVATE physical rear camera during recording")
    recordTake("PRIVATE physical middle-beat retake")
    tap("Next beat"); recordTake("PRIVATE physical final beat")
    tap("Back to shots")
    app.terminate(); app.launch(); tap("Creator projects")
    tap("project-11000000-0000-4000-8000-000000000011")
    tap("Export"); tap("Export playable MP4")
    XCTAssertTrue(app.buttons["Play finished MP4"].waitForExistence(timeout: 120))
    evidence("Physical completed export; source script is synthetic, footage is camera capture")
    tap("Play finished MP4")
    XCTAssertTrue(app.otherElements["Video preview"].waitForExistence(timeout: 15))
  }
  func test03PhysicalSignOutAndProjectIsolation() {
    signIn(); tap("Refresh library"); tap("All videos")
    let title = "project-11000000-0000-4000-8000-000000000011"
    let script = app.buttons["script-11000000-0000-4000-8000-000000000011"].firstMatch
    XCTAssertTrue(script.waitForExistence(timeout: 20)); script.tap()
    // Reuses an existing project and its takes; never erase media to isolate accounts.
    tap("Record with teleprompter"); tap("Back to projects")
    XCTAssertTrue(app.buttons[title].waitForExistence(timeout: 15))
    tap("Back to library"); tap("Account"); tap("Sign out")
    XCTAssertTrue(app.buttons["Sign in"].waitForExistence(timeout: 15))
    signIn(address: "ios-local-b@example.invalid")
    XCTAssertTrue(app.staticTexts["Paste a video link below to get started."].waitForExistence(timeout: 20))
    XCTAssertFalse(app.buttons[title].exists)
    tap("Creator projects")
    XCTAssertTrue(app.staticTexts["Open a script to start recording."].waitForExistence(timeout: 15))
    XCTAssertFalse(app.buttons[title].exists)
    evidence("Physical account B cannot see account A projects")
    tap("Back to library"); tap("Account"); tap("Sign out")
    signIn(); tap("Creator projects")
    XCTAssertTrue(app.buttons[title].waitForExistence(timeout: 15))
    evidence("Physical account A projects retained after account switch")
  }
  func replaceNumber(_ field: XCUIElement, with text: String) {
    XCTAssertTrue(field.waitForExistence(timeout: 15))
    for _ in 0..<10 where !field.isHittable { app.swipeUp() }
    field.doubleTap()
    // Use native selection instead of a coordinate while keyboard avoidance moves the form.
    let menu = app.menuItems["Select All"].firstMatch
    let button = app.buttons["Select All"].firstMatch
    if menu.waitForExistence(timeout: 1) { menu.tap() }
    else if button.waitForExistence(timeout: 1) { button.tap() }
    for character in text { field.typeText(String(character)) }
    XCTAssertEqual(field.value as? String, text)
  }
  /// Continue after physical camera acceptance; retain every original and earlier export.
  func test04PhysicalEditingAndBackgroundRecovery() {
    signIn(); tap("Refresh library"); tap("All videos")
    let script = app.buttons["script-11000000-0000-4000-8000-000000000011"].firstMatch
    XCTAssertTrue(script.waitForExistence(timeout: 20)); script.tap(); tap("Record with teleprompter")
    tap("Edit clips")
    replaceNumber(app.textFields["Trim start seconds"], with: "0.5")
    replaceNumber(app.textFields["Trim end seconds"], with: "2.5")
    let captionText = app.textViews["Manual caption"]
    XCTAssertTrue(captionText.waitForExistence(timeout: 15))
    for _ in 0..<10 where !captionText.isHittable { app.swipeUp() }
    XCTAssertEqual(captionText.value as? String, "This is an artificial studio test.")
    // Correct the first word using native word selection, not an assumed Select All menu.
    captionText.doubleTap()
    for character in "DEVICE" { captionText.typeText(String(character)) }
    XCTAssertEqual(captionText.value as? String, "DEVICE is an artificial studio test.")
    app.swipeUp()
    let caption = app.switches["Include manual caption"]
    for _ in 0..<8 where !caption.isHittable { app.swipeUp() }
    XCTAssertTrue(caption.exists)
    if caption.value as? String != "1" { caption.tap() }
    tap("Save shot edits"); tap("Next beat"); tap("Move clip earlier")
    tap("Shots"); tap("record-shot"); permissions()
    let ready = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· ready")).firstMatch
    XCTAssertTrue(ready.waitForExistence(timeout: 20)); tap("Countdown on"); tap("Record take")
    let recording = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· recording")).firstMatch
    XCTAssertTrue(recording.waitForExistence(timeout: 15)); Thread.sleep(forTimeInterval: 3)
    XCUIDevice.shared.press(.home); Thread.sleep(forTimeInterval: 2); app.activate()
    let retained = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@ OR label CONTAINS %@", "Interrupted take retained.", "Camera interrupted.", "Recording stopped. Reopen the project")).firstMatch
    XCTAssertTrue(retained.waitForExistence(timeout: 20)); tap("Back to shots")
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "recovered/interrupted")).firstMatch.waitForExistence(timeout: 15))
    evidence("Physical backgrounded take retained for explicit review")
    app.terminate(); app.launch(); tap("Creator projects"); tap("project-11000000-0000-4000-8000-000000000011")
    tap("Export")
    let done = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Export done ·"))
    let before = done.count
    tap("Export playable MP4")
    let completed = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in done.count > before }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [completed], timeout: 120), .completed)
    evidence("Physical edited export completed after background recovery")
  }
  /// Continue from a saved edit/background attempt without recording again or resetting media.
  func test05PhysicalRecoverSavedEditsAndExport() {
    signIn(); tap("Creator projects"); tap("project-11000000-0000-4000-8000-000000000011")
    XCTAssertTrue(app.staticTexts["Beat 2"].waitForExistence(timeout: 15))
    let interrupted = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", "Take · ready", "recovered/interrupted")).firstMatch
    XCTAssertTrue(interrupted.waitForExistence(timeout: 15), "Interrupted take retained but not auto-selected")
    tap("Edit clips"); tap("Next beat")
    XCTAssertTrue(app.staticTexts["Beat 1"].waitForExistence(timeout: 15))
    let start = app.textFields["Trim start seconds"]
    XCTAssertTrue(start.waitForExistence(timeout: 15)); XCTAssertEqual(start.value as? String, "0.5")
    XCTAssertEqual(app.textFields["Trim end seconds"].value as? String, "2.5")
    XCTAssertEqual(app.textViews["Manual caption"].value as? String, "DEVICE is an artificial studio test.")
    XCTAssertEqual(app.switches["Include manual caption"].value as? String, "1")
    tap("Export")
    let done = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Export done ·"))
    let before = done.count
    tap("Export playable MP4")
    let completed = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in done.count > before }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [completed], timeout: 120), .completed)
    evidence("Physical saved trim caption order and interrupted-take recovery with a new export")
  }
}

/// Visual/layout verification on an isolated simulator; never camera acceptance.
final class InterfaceReviewTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile.dev.mission012")
  override func setUpWithError() throws {
    continueAfterFailure = false
    addUIInterruptionMonitor(withDescription: "Do not store disposable test passwords") { alert in
      guard alert.staticTexts["Save Password?"].exists, alert.buttons["Not Now"].exists else { return false }
      alert.buttons["Not Now"].tap(); return true
    }
    addUIInterruptionMonitor(withDescription: "Requested Studio camera and microphone access") { alert in
      let text = alert.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " ").lowercased()
      guard ["camera", "microphone"].contains(where: text.contains), alert.buttons["Allow"].exists else { return false }
      alert.buttons["Allow"].tap(); return true
    }
  }
  func dismissPasswordPrompt() {
    for surface in [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
      if surface.staticTexts["Save Password?"].exists, surface.buttons["Not Now"].exists { surface.buttons["Not Now"].tap() }
    }
  }
  func tap(_ id: String) {
    dismissPasswordPrompt()
    if ["Creator projects", "Format Library", "New script"].contains(id), !app.buttons[id].exists, app.buttons["Menu"].exists { tap("Menu") }
    let b = app.buttons[id].firstMatch
    XCTAssertTrue(b.waitForExistence(timeout: 20), id)
    // Password sheets and native modal dismissals finish after element existence.
    let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in b.isHittable }, object: nil)
    _ = XCTWaiter.wait(for: [ready], timeout: 3)
    for _ in 0..<12 {
      dismissPasswordPrompt()
      if b.isHittable { break }
      if b.frame.minY < 100 { app.swipeDown() } else { app.swipeUp() }
    }
    XCTAssertTrue(b.isHittable, id); b.tap()
  }
  func shot(_ name: String) {
    let a = XCTAttachment(screenshot: app.screenshot()); a.name = name
    a.lifetime = .keepAlways; add(a)
  }
  func testInterfaceAndExistingAccountFlow() {
    app.launch()
    if app.buttons["Account"].waitForExistence(timeout: 3) { tap("Account"); tap("Sign out") }
    XCTAssertTrue(app.textFields["Email"].waitForExistence(timeout: 20))
    XCTAssertFalse(app.staticTexts["Local test environment • No paid inference"].exists)
    shot("01 Sign in")
    let email = app.textFields["Email"]; email.tap()
    for c in "ios-local@example.invalid" { email.typeText(String(c)) }
    let password = app.secureTextFields["Password"]; password.tap()
    for c in "LynxrLocalOnly42!" { password.typeText(String(c)) }
    password.typeText("\n")
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 30))
    if app.buttons["Not Now"].waitForExistence(timeout: 2) { app.buttons["Not Now"].tap() }
    app.terminate(); app.launch()
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 20))
    tap("Account"); tap("App information")
    XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", "Version ", " · build ")).firstMatch.waitForExistence(timeout: 10))
    shot("12 App information"); tap("Back to library")
    shot("02 Brand library")
    tap("Menu"); shot("03 Native drawer"); tap("Close menu")
    tap("All videos"); shot("04 All videos")
    let search = app.textFields["Search library"]; search.tap(); search.typeText("no-matching-title-014\n")
    XCTAssertTrue(app.staticTexts["No matching scripts"].waitForExistence(timeout: 10))
    shot("05 Empty search")
    search.tap(); search.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 22)); search.typeText("\n")
    tap("Format Library")
    tap("Inspect Question → demonstration → invitation")
    XCTAssertFalse(app.buttons["Create labelled brand-script demo"].exists)
    XCTAssertTrue(app.staticTexts["Format-based generation isn’t connected yet. You can record and edit a saved script in Creator Studio."].waitForExistence(timeout: 10))
    shot("13 Format structure"); tap("Back to library")
    tap("New script"); XCTAssertTrue(app.textFields["Video URL"].waitForExistence(timeout: 15))
    shot("06 Create script"); tap("Back to library")
    let composer = app.textFields["Paste a video link"]; composer.tap(); for c in "https://example.com/reel/test/" { composer.typeText(String(c)) }
    shot("07 Focused composer"); composer.typeText("\n")
    XCTAssertTrue(app.staticTexts["Use an Instagram post/Reel or a TikTok video/share link. Profiles and other links aren’t supported."].waitForExistence(timeout: 5))
    shot("08 Invalid source")
    tap("Choose brand"); tap("Example brand"); shot("19 Brand scope")
    composer.tap(); let clear = composer.buttons.firstMatch; XCTAssertTrue(clear.waitForExistence(timeout: 5)); clear.tap()
    for c in "https://www.instagram.com/reel/StudioSynthetic/" { composer.typeText(String(c)) }
    XCTAssertEqual(composer.value as? String, "https://www.instagram.com/reel/StudioSynthetic/")
    composer.typeText("\n")
    XCTAssertTrue(app.textFields["Video URL"].waitForExistence(timeout: 15))
    XCTAssertEqual(app.textFields["Video URL"].value as? String, "https://www.instagram.com/reel/StudioSynthetic/")
    XCTAssertFalse(app.switches["Content rights and AI processing consent"].value as? String == "1")
    XCTAssertTrue(app.buttons["✓ Example brand"].exists)
    tap("Back to library"); tap("All videos")
    tap("script-11000000-0000-4000-8000-000000000011")
    XCTAssertTrue(app.staticTexts["Example script · not AI-generated"].waitForExistence(timeout: 15))
    shot("09 Script detail"); tap("Record with teleprompter")
    XCTAssertTrue(app.buttons["record-shot"].waitForExistence(timeout: 15))
    app.swipeDown(); app.swipeDown(); shot("10 Shot editor")
    tap("Edit clips"); shot("16 Clip editor")
    tap("Export"); shot("17 Export view")
    tap("Shots"); tap("record-shot")
    XCTAssertTrue(app.buttons["Back to shots"].waitForExistence(timeout: 20))
    shot("18 Recorder interface"); tap("Back to shots")
    tap("Back to projects"); shot("11 Projects")
    tap("Back to library"); XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 15))
  }
  func testIntegratedRecorderControlsWithoutCapture() {
    app.launch()
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 20))
    tap("All videos"); tap("script-11000000-0000-4000-8000-000000000011")
    tap("Record with teleprompter")
    let entry = app.buttons["record-shot"].firstMatch
    XCTAssertTrue(entry.waitForExistence(timeout: 15))
    XCTAssertTrue(entry.isHittable, "Camera entry is visible without scrolling past the editor")
    app.swipeUp(); app.swipeUp()
    XCTAssertTrue(entry.isHittable, "Camera entry stays visible below the scrolling editor")
    XCUIDevice.shared.orientation = .landscapeLeft
    defer { XCUIDevice.shared.orientation = .portrait }
    XCTAssertTrue(entry.isHittable, "Camera entry is reachable when the phone is sideways")
    tap("record-shot")
    XCTAssertTrue(app.buttons["Record take"].waitForExistence(timeout: 15))
    XCTAssertTrue(app.buttons["Hide prompter"].exists)
    XCTAssertFalse(app.buttons["Text 27"].exists, "Detailed settings start closed")
    tap("Prompter settings"); tap("Text 27"); tap("Speed 24")
    XCTAssertTrue(app.buttons["Text 33"].exists)
    XCTAssertTrue(app.buttons["Speed 36"].exists)
    tap("Countdown on"); XCTAssertTrue(app.buttons["Countdown off"].exists)
    tap("Prompter settings"); tap("Hide prompter")
    XCTAssertFalse(app.staticTexts["Teleprompter"].exists)
    tap("Show prompter"); tap("Play prompter")
    // Short scripts may finish immediately; assert the control remains usable.
    XCTAssertTrue(app.buttons["Hide prompter"].exists)
    let record = app.buttons["Record take"]
    XCTAssertGreaterThan(app.frame.height, app.frame.width, "Capture locks to portrait")
    XCTAssertTrue(record.isHittable)
    XCTAssertGreaterThanOrEqual(record.frame.width, 80)
    XCTAssertGreaterThanOrEqual(record.frame.height, 80)
    shot("20 Full-screen integrated recorder")
    tap("Back to shots")
    XCTAssertTrue(app.buttons["record-shot"].waitForExistence(timeout: 15))
  }
  func testPublishingSheetCancellationAndSave() throws {
    #if !targetEnvironment(simulator)
    throw XCTSkip("Requires disposable simulator publishing_fixture.py media, never physical recordings.")
    #endif
    app.launch()
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 20))
    tap("Creator projects"); tap("project-16000000-0000-4000-8000-000000000016")
    tap("Export"); tap("Export playable MP4")
    XCTAssertTrue(app.buttons["Share finished video"].firstMatch.waitForExistence(timeout: 60))
    tap("Share finished video")
    XCTAssertTrue(app.buttons["Share to Instagram"].waitForExistence(timeout: 15))
    XCTAssertTrue(app.buttons["Done"].isHittable)
    shot("21 Instagram publishing sheet")
    XCTAssertFalse(app.buttons["Copy caption"].isEnabled)
    let caption = app.descendants(matching: .any).matching(identifier: "post-caption").firstMatch; XCTAssertTrue(caption.exists)
    caption.tap(); caption.typeText("Artificial video for UI acceptance only.")
    app.swipeUp()
    tap("Copy caption"); XCTAssertTrue(app.buttons["Caption copied"].waitForExistence(timeout: 10))
    tap("Share to Instagram"); tap("Choose app")
    cancelNativeActivity("22 Native MP4 share sheet")
    XCTAssertTrue(app.staticTexts["Sharing cancelled. Your video is still in Lynxr."].waitForExistence(timeout: 10))
    tap("Save video to Photos")
    let photosPrompt = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
    if photosPrompt.waitForExistence(timeout: 3) {
      let allow = photosPrompt.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Allow")).firstMatch
      XCTAssertTrue(allow.exists); allow.tap()
    }
    XCTAssertTrue(app.buttons["Saved to Photos"].waitForExistence(timeout: 20))
    XCTAssertFalse(app.buttons["Saved to Photos"].isEnabled)
    shot("23 Saved outcome")
    tap("Done")
    XCTAssertTrue(app.buttons["Share finished video"].firstMatch.waitForExistence(timeout: 10))
  }
  func cancelNativeActivity(_ name: String) {
    let activity = app.otherElements["ActivityListView"].firstMatch
    XCTAssertTrue(activity.waitForExistence(timeout: 15))
    shot(name)
    let close = app.buttons["Close"].firstMatch
    if close.exists { close.tap() }
    else {
      let dismiss = app.otherElements["PopoverDismissRegion"].firstMatch
      XCTAssertTrue(dismiss.exists)
      // iOS 27 can present the native activity grid as a popover. Tap outside its actual frame.
      let popup = app.popovers.firstMatch
      let frame = popup.frame
      let outside = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 20, dy: max(110, frame.minY - 30)))
      outside.tap()
    }
  }
  func testTikTokHandoffWithoutSocialAccount() throws {
    #if !targetEnvironment(simulator)
    throw XCTSkip("Disposable simulator project only; no physical social accounts.")
    #endif
    app.launch(); XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 20))
    tap("Creator projects"); tap("project-16000000-0000-4000-8000-000000000016")
    tap("Export"); tap("Share finished video"); tap("TikTok")
    XCTAssertTrue(app.buttons["Share to TikTok"].waitForExistence(timeout: 10))
    XCTAssertTrue(app.buttons["Open TikTok"].exists)
    shot("24 TikTok publishing sheet")
    tap("Share to TikTok"); tap("Choose app")
    cancelNativeActivity("25 TikTok native activity fallback")
    XCTAssertTrue(app.staticTexts["Sharing cancelled. Your video is still in Lynxr."].waitForExistence(timeout: 10))
    tap("Done")
  }
  func testPhotosDeniedRetainsExport() throws {
    #if !targetEnvironment(simulator)
    throw XCTSkip("Simulator-only permission denial; never change phone permissions.")
    #endif
    app.launch(); XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 20))
    tap("Creator projects"); tap("project-16000000-0000-4000-8000-000000000016")
    tap("Export"); tap("Share finished video"); tap("Save video to Photos")
    let message = app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "Allow Photos additions in iOS Settings")).firstMatch
    XCTAssertTrue(message.waitForExistence(timeout: 15))
    XCTAssertTrue(app.buttons["Share to Instagram"].isEnabled)
    XCTAssertFalse(app.buttons["Saved to Photos"].exists)
    shot("26 Photos denial fallback")
    tap("Done"); XCTAssertTrue(app.buttons["Share finished video"].firstMatch.waitForExistence(timeout: 10))
  }
  func login(_ address: String) {
    let email = app.textFields["Email"]; XCTAssertTrue(email.waitForExistence(timeout: 20)); email.tap()
    for c in address { email.typeText(String(c)) }
    let pass = app.secureTextFields["Password"]; pass.tap()
    for c in "LynxrLocalOnly42!" { pass.typeText(String(c)) }
    pass.typeText("\n"); XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 30))
    if app.buttons["Not Now"].waitForExistence(timeout: 2) { app.buttons["Not Now"].tap() }
    dismissPasswordPrompt()
  }
  func testAnalyticsDisabledWithoutProject() {
    app.launch()
    if !app.buttons["Account"].waitForExistence(timeout: 5) { login("ios-local@example.invalid") }
    tap("Account")
    let toggle = app.switches["Share usage analytics"]
    XCTAssertTrue(toggle.waitForExistence(timeout: 15))
    for _ in 0..<8 where !toggle.isHittable { app.swipeUp() }
    XCTAssertFalse(toggle.isEnabled)
    XCTAssertEqual(toggle.value as? String, "0")
    XCTAssertTrue(app.staticTexts["Usage analytics isn’t available in this build yet."].exists)
    shot("27 Usage analytics disabled without project")
    tap("Back to library"); app.terminate(); app.launch()
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 20))
    tap("Account")
    XCTAssertTrue(toggle.waitForExistence(timeout: 15))
    XCTAssertFalse(toggle.isEnabled); XCTAssertEqual(toggle.value as? String, "0")
    tap("Back to library")
  }

  func testAccountIsolationWithoutMediaMutation() {
    app.launch()
    if app.buttons["Account"].waitForExistence(timeout: 3) { tap("Account"); tap("Sign out") }
    login("ios-local@example.invalid"); tap("All videos")
    XCTAssertTrue(app.buttons["script-11000000-0000-4000-8000-000000000011"].waitForExistence(timeout: 15))
    tap("script-11000000-0000-4000-8000-000000000011"); tap("Record with teleprompter"); tap("Back to projects")
    let project = "project-11000000-0000-4000-8000-000000000011"
    XCTAssertTrue(app.buttons[project].waitForExistence(timeout: 15))
    tap("Back to library"); tap("Account"); tap("Sign out")
    login("ios-local-b@example.invalid")
    XCTAssertTrue(app.staticTexts["No scripts yet"].waitForExistence(timeout: 15))
    tap("All videos"); XCTAssertFalse(app.buttons["script-11000000-0000-4000-8000-000000000011"].exists)
    tap("Creator projects"); XCTAssertFalse(app.buttons[project].exists)
    XCTAssertTrue(app.staticTexts["Open a script to start recording."].waitForExistence(timeout: 15))
    shot("14 Account B isolation")
    tap("Back to library"); tap("Account"); tap("Sign out")
    login("ios-local@example.invalid"); tap("Creator projects")
    XCTAssertTrue(app.buttons[project].waitForExistence(timeout: 15))
    shot("15 Account A projects retained"); tap("Back to library")
  }

}

/// Physical smoke checks for the black-preview watchdog and live speech engine.
/// Screenshots can contain camera images: keep xcresults private and out of Git.
final class CameraVoiceAcceptanceTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile.dev.mission012")
  let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  override func setUpWithError() throws {
    #if targetEnvironment(simulator)
    throw XCTSkip("This suite requires a physical iPhone; simulator capture is not evidence.")
    #endif
    continueAfterFailure = false
    addUIInterruptionMonitor(withDescription: "Allow camera, microphone and speech recognition") { alert in
      let text = alert.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " ").lowercased()
      guard ["camera", "microphone", "speech"].contains(where: text.contains) else { return false }
      let allow = alert.buttons["Allow"].firstMatch
      guard allow.exists else { return false }
      allow.tap(); return true
    }
  }

  func allowSystemPrompts() {
    for _ in 0..<12 {
      let alert = springboard.alerts.firstMatch
      if alert.waitForExistence(timeout: 1) {
        let allow = alert.buttons["Allow"].firstMatch
        let ok = alert.buttons["OK"].firstMatch
        if allow.exists { allow.tap() }
        else if ok.exists { ok.tap() }
      }
    }
  }

  func tap(_ label: String) {
    if ["Creator projects", "Format Library", "New script"].contains(label), !app.buttons[label].exists, app.buttons["Menu"].exists { app.buttons["Menu"].tap() }
    let button = app.buttons[label].firstMatch
    XCTAssertTrue(button.waitForExistence(timeout: 20), label)
    for _ in 0..<10 where !button.isHittable {
      if button.frame.minY < 100 { app.swipeDown() } else { app.swipeUp() }
    }
    XCTAssertTrue(button.isHittable, label); button.tap()
  }

  func openShot() {
    app.launch()
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.02)).tap()
    XCTAssertFalse(app.buttons["Sign in"].waitForExistence(timeout: 5), "Sign in on the phone before running this physical test.")
    tap("Creator projects")
    let project = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "project-")).firstMatch
    XCTAssertTrue(project.waitForExistence(timeout: 25), "No local Studio project is visible for the signed-in owner.")
    project.tap()
    tap("Record with prompter")
    allowSystemPrompts()
  }

  func assertNoPreviewError() {
    let error = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@ OR label CONTAINS[c] %@ OR label CONTAINS[c] %@", "black frames", "No camera image", "Screen mirroring")).firstMatch
    XCTAssertFalse(error.exists, error.exists ? error.label : "")
  }

  func testCameraPreviewIsLive() {
    openShot()
    let ready = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· ready")).firstMatch
    XCTAssertTrue(ready.waitForExistence(timeout: 30), "Camera never reached ready state.")
    Thread.sleep(forTimeInterval: 4)
    assertNoPreviewError()
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = "PRIVATE-physical-camera-preview"; shot.lifetime = .keepAlways; add(shot)
  }

  /// Adds one retained test take. Never restore over or delete existing user data.
  func testVoiceFollowStartsDuringRecording() {
    openShot()
    let ready = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· ready")).firstMatch
    XCTAssertTrue(ready.waitForExistence(timeout: 30), "Camera never reached ready state.")
    Thread.sleep(forTimeInterval: 2)
    assertNoPreviewError()
    tap("Record take")
    let recording = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· recording")).firstMatch
    XCTAssertTrue(recording.waitForExistence(timeout: 15), "Recording did not start.")
    XCTAssertTrue(app.staticTexts["Teleprompter"].waitForExistence(timeout: 5), "This shot has no spoken prompt; choose a shot with spoken words.")
    Thread.sleep(forTimeInterval: 8)
    let following = app.staticTexts["● Following"].firstMatch
    let listening = app.staticTexts["● Listening"].firstMatch
    let promptReady = app.staticTexts["● Ready"].firstMatch
    let voiceError = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@ OR label CONTAINS[c] %@", "recognition", "speech")).firstMatch
    XCTAssertTrue(following.exists || listening.exists || promptReady.exists, "Speech-follow status did not appear. \(voiceError.exists ? voiceError.label : "")")
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = "PRIVATE-physical-voice-follow"; shot.lifetime = .keepAlways; add(shot)
    tap("Stop recording")
    let saved = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "· saved")).firstMatch
    XCTAssertTrue(saved.waitForExistence(timeout: 30), "Recording did not save.")
  }
}
