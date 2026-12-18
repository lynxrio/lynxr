import XCTest

/// Disposable local-backend Simulator acceptance. Never runs against a physical device.
final class CreatorJourneyTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile")
  override func setUpWithError() throws {
    #if !targetEnvironment(simulator)
    throw XCTSkip("Local fixture acceptance requires Simulator.")
    #endif
    continueAfterFailure = false
    addUIInterruptionMonitor(withDescription: "Requested camera and microphone acceptance") { alert in
      let text = alert.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " ").lowercased()
      guard ["camera", "microphone"].contains(where: text.contains), alert.buttons["Allow"].firstMatch.exists else { return false }
      alert.buttons["Allow"].firstMatch.tap(); return true
    }
  }
  func tap(_ label: String) {
    dismissPasswordPrompt()
    let button = app.buttons[label].firstMatch
    XCTAssertTrue(button.waitForExistence(timeout: 20), label)
    for _ in 0..<10 {
      if app.frame.contains(button.frame) { break }
      if button.frame.minY < 100 { app.swipeDown() } else { app.swipeUp() }
    }
    button.tap()
  }
  func dismissPasswordPrompt() {
    for surface in [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
      if surface.staticTexts["Save Password?"].exists, surface.buttons["Not Now"].exists {
        surface.buttons["Not Now"].tap()
      }
    }
  }
  func permissions() {
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    for _ in 0..<3 {
      let alert = springboard.alerts.firstMatch
      if alert.waitForExistence(timeout: 1) {
        let text = alert.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " ").lowercased()
        if ["camera", "microphone"].contains(where: text.contains), alert.buttons["Allow"].firstMatch.exists { alert.buttons["Allow"].firstMatch.tap() }
      }
    }
  }
  func evidence(_ name: String) {
    let image = XCTAttachment(screenshot: app.screenshot())
    image.name = name; image.lifetime = .keepAlways; add(image)
  }
  func signIn() {
    app.launch(); permissions()
    if app.buttons["Account"].waitForExistence(timeout: 3) { return }
    let email = app.textFields["Email"]
    XCTAssertTrue(email.waitForExistence(timeout: 20)); email.tap()
    for c in "creator-p0-web-a@example.invalid" { email.typeText(String(c)) }
    XCTAssertEqual(email.value as? String, "creator-p0-web-a@example.invalid")
    let password = app.secureTextFields["Password"]; password.tap()
    for c in "LynxrQaLocalOnly42!" { password.typeText(String(c)) }
    XCTAssertEqual((password.value as? String)?.count, 19)
    password.typeText("\n")
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 30))
    dismissPasswordPrompt()
  }
  func test01LibraryDetailAndRecordingEntry() {
    signIn(); tap("All videos")
    XCTAssertTrue(app.buttons["Record QA fixture — not AI generated"].waitForExistence(timeout: 20))
    evidence("01 Native library with direct recording entry")
    tap("script-creator-p0-script-a")
    XCTAssertTrue(app.buttons["Record with teleprompter"].waitForExistence(timeout: 20))
    evidence("02 Native script detail with recording action")
    tap("Record with teleprompter")
    XCTAssertTrue(app.buttons["record-shot"].waitForExistence(timeout: 20))
    XCTAssertTrue(app.buttons["record-shot"].isHittable)
    evidence("03 Native Studio recording entry above safe area")
    tap("record-shot"); permissions()
    let unavailable = app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "Simulator capture is unavailable")).firstMatch
    XCTAssertTrue(unavailable.waitForExistence(timeout: 20), "Simulator must not fabricate camera capture")
    tap("Prompter settings"); tap("Text 27"); tap("Speed 24")
    XCTAssertTrue(app.buttons["Text 33"].exists)
    XCTAssertTrue(app.buttons["Speed 36"].exists)
    evidence("04 Native teleprompter controls with honest Simulator limitation")
    tap("Back to shots"); tap("Back to projects")
    evidence("05 Local project retained")
  }
  func test02SyntheticEditingAndExport() {
    signIn(); tap("Menu"); tap("Creator projects")
    tap("project-16000000-0000-4000-8000-000000000016")
    XCTAssertTrue(app.staticTexts["Example media · not recorded with your camera"].waitForExistence(timeout: 15))
    tap("Edit clips")
    XCTAssertTrue(app.textFields["Trim start seconds"].waitForExistence(timeout: 15))
    evidence("06 Native clip editor with artificial media")
    tap("Review export")
    evidence("07 Native export assembly")
    let completed = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Export done ·"))
    let before = completed.count
    tap("Export playable MP4")
    let exported = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
      completed.count > before && self.app.buttons["Share finished video"].firstMatch.isEnabled
    }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [exported], timeout: 120), .completed)
    evidence("08 Native completed playable MP4 with artificial media")
    tap("Share finished video")
    XCTAssertTrue(app.buttons["Share to Instagram"].waitForExistence(timeout: 20))
    tap("Direct publishing unavailable")
    XCTAssertTrue(app.buttons["Publish with Instagram API · unavailable"].exists)
    XCTAssertFalse(app.buttons["Publish with Instagram API · unavailable"].isEnabled)
    evidence("24 Native Instagram handoff keeps unavailable official publishing explicit")
    tap("TikTok")
    XCTAssertTrue(app.buttons["Share to TikTok"].exists)
    XCTAssertFalse(app.buttons["Upload to TikTok inbox · unavailable"].isEnabled)
    XCTAssertFalse(app.buttons["Publish directly to TikTok · unavailable"].isEnabled)
    evidence("25 Native TikTok handoff does not claim API inbox upload or publication")
    tap("Done"); tap("Back to projects")
    app.terminate(); app.launch()
    tap("Menu"); tap("Creator projects")
    tap("project-16000000-0000-4000-8000-000000000016"); tap("Export")
    XCTAssertTrue(app.buttons["Play finished MP4"].firstMatch.waitForExistence(timeout: 20))
  }
  func test03DirectLibraryRecordingAndOriginalSource() {
    signIn(); tap("All videos")
    let record = app.buttons["Record QA fixture — not AI generated"].firstMatch
    XCTAssertTrue(record.waitForExistence(timeout: 20))
    XCTAssertGreaterThanOrEqual(record.frame.height, 44)
    tap("Record QA fixture — not AI generated")
    XCTAssertTrue(app.buttons["record-shot"].waitForExistence(timeout: 20))
    tap("Back to projects"); tap("Back to library")
    tap("Original scripts"); tap("script-creator-p0-script-a")
    XCTAssertTrue(app.staticTexts["Authored original fixture words."].firstMatch.waitForExistence(timeout: 15))
    tap("Record with teleprompter")
    let words = app.textViews["Spoken words"]
    XCTAssertTrue(words.waitForExistence(timeout: 20))
    XCTAssertEqual(words.value as? String, "Authored original fixture words.")
    evidence("10 Original source recording keeps source words distinct from brand rewrite")
    tap("Back to projects")
  }
  func test04UnsavedCloudDraftCannotStartRecording() {
    signIn(); tap("All videos"); tap("script-creator-p0-script-a"); tap("Edit cloud script")
    let hook = app.textViews["Cloud script hook"]
    XCTAssertTrue(hook.waitForExistence(timeout: 20)); hook.tap(); hook.typeText(" Draft fixture edit")
    XCTAssertTrue(app.buttons["Save cloud script"].firstMatch.waitForExistence(timeout: 15))
    let record = app.buttons["Record QA fixture — not AI generated"].firstMatch
    XCTAssertTrue(record.exists); XCTAssertFalse(record.isEnabled)
    XCTAssertFalse(app.buttons["Record with teleprompter"].exists, "No footer bypass around the unsaved draft guard")
    evidence("11 Unsaved cloud draft disables recording without overwriting saved project")
    app.terminate() // Only this disposable, unsaved UI draft is discarded.
  }
  func test05SharedGenerationReviewAndDurableQueue() {
    signIn(); tap("All videos")
    XCTAssertTrue(app.buttons["script-creator-p0-script-a"].waitForExistence(timeout: 20), "Requires the isolated fixture owner")
    tap("Menu"); tap("New script")
    let field = app.textFields["Video URL"]
    XCTAssertTrue(field.waitForExistence(timeout: 20)); field.tap()
    let source = "https://www.tiktok.com/@lynxr_qa/video/9000000000000000003"
    for c in source { field.typeText(String(c)) }
    XCTAssertEqual(field.value as? String, source)
    field.typeText("\n")
    tap("Review source and brand")
    let generate = app.buttons["Generate script"].firstMatch
    XCTAssertTrue(generate.waitForExistence(timeout: 20)); XCTAssertFalse(generate.isEnabled)
    let consent = app.switches["Content rights and AI processing consent"]
    XCTAssertTrue(consent.waitForExistence(timeout: 20))
    for _ in 0..<10 {
      if app.frame.contains(consent.frame) { break }
      if consent.frame.minY < 100 { app.swipeDown() } else { app.swipeUp() }
    }
    consent.tap(); XCTAssertTrue(generate.isEnabled)
    evidence("12 Native shared generation consent review")
    tap("Generate script")
    XCTAssertTrue(app.staticTexts["queued"].firstMatch.waitForExistence(timeout: 30))
    XCTAssertTrue(app.staticTexts["Waiting for the worker. Check your library later."].exists)
    evidence("13 Native queued request is not a generated result")
    app.terminate(); app.launch(); tap("All videos")
    let queuedRows = app.buttons.matching(NSPredicate(format: "label == %@", "Original script, Queued"))
    XCTAssertTrue(queuedRows.firstMatch.waitForExistence(timeout: 20))
    XCTAssertEqual(queuedRows.count, 1, "A repeated accepted source must not create a duplicate")
    evidence("14 Queued original survives native relaunch")
  }

  func revealEditor(_ element: XCUIElement) {
    for _ in 0..<14 {
      if element.exists && element.frame.minY>80 && element.frame.maxY<app.frame.maxY-160 {return}
      if element.exists && element.frame.minY<80 {app.swipeDown()} else {app.swipeUp()}
    }
    XCTAssertTrue(element.exists)
  }
  func test06EditorDraftRecoveryTrimOverlayAndExport() {
    signIn();tap("Menu");tap("Creator projects");tap("project-16000000-0000-4000-8000-000000000016");tap("Edit clips")
    let overlay=app.textViews["manual-overlay"]
    tap("Captions & text"); revealEditor(overlay)
    overlay.tap();overlay.typeText(String(repeating:XCUIKeyboardKey.delete.rawValue,count:(overlay.value as? String)?.count ?? 0));overlay.typeText("AUTHORED RECOVERED OVERLAY")
    XCTAssertEqual(overlay.value as? String,"AUTHORED RECOVERED OVERLAY")
    let saved=app.staticTexts.matching(NSPredicate(format:"label CONTAINS[c] %@","Local draft saved on this iPhone")).firstMatch
    revealEditor(saved);XCTAssertTrue(saved.waitForExistence(timeout:20));evidence("15 Local editor draft before process restart")
    app.terminate();app.launch();tap("Menu");tap("Creator projects");tap("project-16000000-0000-4000-8000-000000000016")
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format:"label CONTAINS[c] %@","Recovered unsaved local edits")).firstMatch.waitForExistence(timeout:20))
    tap("Captions & text"); revealEditor(app.textViews["manual-overlay"])
    XCTAssertEqual(app.textViews["manual-overlay"].value as? String,"AUTHORED RECOVERED OVERLAY")
    evidence("16 Native editor restores unsaved text without replacing recordings")
    revealEditor(app.buttons["Use full selected take"]);tap("Use full selected take")
    revealEditor(app.buttons["Start later +0.25s"]);tap("Start later +0.25s");tap("End earlier −0.25s")
    XCTAssertEqual(app.textFields["Trim start seconds"].value as? String,"0.25")
    XCTAssertEqual(app.textFields["Trim end seconds"].value as? String,"2.75")
    revealEditor(app.buttons["Save shot edits"]);tap("Save shot edits")
    revealEditor(app.buttons["Preview take"].firstMatch);tap("Preview take")
    revealEditor(app.buttons["9:16 center crop"]);tap("9:16 center crop")
    revealEditor(app.otherElements["9:16 center crop framing preview"])
    XCTAssertTrue(app.otherElements["9:16 center crop framing preview"].waitForExistence(timeout:20))
    evidence("17 Native center crop framing preview")
    tap("Review export")
    let completed=app.staticTexts.matching(NSPredicate(format:"label BEGINSWITH %@","Export done ·"));let before=completed.count
    tap("Export playable MP4")
    let exported=XCTNSPredicateExpectation(predicate:NSPredicate {_,_ in completed.count>before&&self.app.buttons["Share finished video"].firstMatch.isEnabled},object:nil)
    XCTAssertEqual(XCTWaiter.wait(for:[exported],timeout:120),.completed)
    evidence("18 Native playable export after recovered edits")
  }

  func test07WebCampaignToNativeTemplateAndStudio() {
    signIn();tap("Menu");tap("Campaigns & ideas")
    tap("Gmail import"); XCTAssertTrue(app.buttons["Connect Gmail · unavailable"].waitForExistence(timeout:20));XCTAssertFalse(app.buttons["Connect Gmail · unavailable"].isEnabled)
    evidence("19 Native campaign intake with honest integration availability")
    let reload=app.buttons["Reload cloud workspace"];revealEditor(reload);tap("Reload cloud workspace")
    let campaign=app.buttons["Example Brand · A reusable cup"]
    revealEditor(campaign);tap("Example Brand · A reusable cup")
    let create=app.buttons["Create One honest question template"]
    revealEditor(create);evidence("20 Native concepts read the same web-reviewed campaign")
    tap("Create One honest question template")
    XCTAssertTrue(app.buttons["Record with teleprompter"].waitForExistence(timeout:30))
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format:"label CONTAINS[c] %@","Authored campaign template · not AI generated")).firstMatch.exists)
    evidence("21 Shared campaign template is explicitly authored and ready for native recording")
    tap("Record with teleprompter")
    let spoken=app.textViews["Spoken words"];XCTAssertTrue(spoken.waitForExistence(timeout:20))
    XCTAssertEqual(spoken.value as? String,"Here’s A reusable cup from Example Brand.")
    XCTAssertFalse(app.buttons["Open original video"].exists)
    evidence("22 Campaign template opens the existing native Studio without fabricating source media")
    tap("Back to projects")
    XCTAssertTrue(app.buttons["project-16000000-0000-4000-8000-000000000016"].waitForExistence(timeout:20))
  }

  func test08NativeLocalBriefExtractionUsesTheSharedEvidenceContract() {
    signIn();tap("Menu");tap("Campaigns & ideas")
    let brief=app.textViews["campaign-brief-text"];revealEditor(brief);brief.tap()
    let source="Brand: QA Test Brand\nProduct: Cup\n"
    for c in source {brief.typeText(String(c))}
    XCTAssertEqual(brief.value as? String,source)
    revealEditor(app.buttons["Analyze brief locally"]);tap("Analyze brief locally")
    let brand=app.textViews["campaign-field-brand"]
    XCTAssertTrue(brand.waitForExistence(timeout:20));XCTAssertEqual(brand.value as? String,"QA Test Brand")
    XCTAssertEqual(app.textViews["campaign-field-product"].value as? String,"Cup")
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format:"label CONTAINS %@","bffac92eec5135fe11c7e786b00376bf50876d38f04d69951719e996ea926891")).firstMatch.exists)
    revealEditor(brand);evidence("23 Native local extraction retains source quotes and missing fields")
    XCTAssertFalse(app.buttons["Save reviewed campaign"].isEnabled,"No storage or field review consent was given")
  }

}
