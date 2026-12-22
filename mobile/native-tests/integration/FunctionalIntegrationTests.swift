import XCTest

/// Dedicated simulator and named disposable local Auth account only.
final class FunctionalIntegrationUITests: XCTestCase {
 let app=XCUIApplication(bundleIdentifier:"io.lynxr.mobile")
 override func setUpWithError() throws {
  continueAfterFailure=false
  addUIInterruptionMonitor(withDescription:"Optional iOS password saving"){alert in
   if alert.buttons["Not Now"].exists{alert.buttons["Not Now"].tap();return true};return false
  }
 }
 override func tearDownWithError() throws {capture("Final observed state")}
 func tap(_ label:String){
  let b=app.buttons[label].firstMatch
  XCTAssertTrue(b.waitForExistence(timeout:20),label)
  for _ in 0..<5 where !b.isHittable {app.scrollViews.firstMatch.swipeUp()}
  if !b.isHittable {for _ in 0..<5 where !b.isHittable {app.scrollViews.firstMatch.swipeDown()}}
  XCTAssertTrue(b.isHittable,label);b.tap()
 }
 func capture(_ name:String){let a=XCTAttachment(screenshot:app.screenshot());a.name=name;a.lifetime = .keepAlways;add(a)}
 func type(_ field:XCUIElement,_ value:String){XCTAssertTrue(field.waitForExistence(timeout:20));XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"hittable == true"),object:field)],timeout:15),.completed);field.tap();for c in value {field.typeText(String(c))}}
 func testPreviewDesignIsFunctionalOnboarding(){
  app.launch()
  if app.buttons["Continue with Google"].waitForExistence(timeout:6){
  capture("01 Real Google entry")
  // The same control changes its label when the timed introduction finishes.
  // Match both labels so an animation tick cannot invalidate a pending tap.
  for _ in 0..<10 {
   if app.buttons["See next introduction"].exists {break}
   let intro=app.buttons.matching(NSPredicate(format:"label == %@ OR label == %@","Continue introduction","See next introduction")).firstMatch
   XCTAssertTrue(intro.waitForExistence(timeout:5));intro.tap()
  }
  capture("02 Less scroll more post — production landing")
  tap("Use email");XCTAssertTrue(app.buttons["Continue with Google"].exists);capture("03 Actual email and password")
  type(app.textFields["Email"],"release26-onboarding@example.invalid")
  type(app.secureTextFields["Password"],"LynxrLocalOnly42!");tap("Sign in")
  // Reject the optional iOS credential-saving prompt on this disposable account.
  let springboard=XCUIApplication(bundleIdentifier:"com.apple.springboard")
  if springboard.buttons["Not Now"].waitForExistence(timeout:3){springboard.buttons["Not Now"].tap()}
  else if app.buttons["Not Now"].exists{app.buttons["Not Now"].tap()}
  else{app.tap()} // Activate the standard system-alert interruption monitor.
  }
  XCTAssertTrue(app.staticTexts["what should we call you?"].waitForExistence(timeout:40));capture("04 Name — persistent onboarding")
  type(app.textFields["Your name"],"Preview Creator")
  app.switches["I am 18 or older"].tap();tap("Save and continue")
  XCTAssertTrue(app.staticTexts["hola Preview Creator 🖖"].waitForExistence(timeout:20));capture("05 Hello")
  tap("Save and continue");XCTAssertTrue(app.staticTexts["what do you make?"].waitForExistence(timeout:15))
  app.terminate();app.launch()
  XCTAssertTrue(app.staticTexts["what do you make?"].waitForExistence(timeout:30));capture("06 Niches — resumed after relaunch")
  let niche=app.descendants(matching:.any).matching(NSPredicate(format:"label == %@","tech")).firstMatch;XCTAssertTrue(niche.exists);niche.tap();tap("Save and continue")
  XCTAssertTrue(app.staticTexts["how many posts a week?"].waitForExistence(timeout:20));tap("Increase weekly goal");capture("07 Weekly goal");tap("Save and continue")
  XCTAssertTrue(app.staticTexts["working with a brand rn?"].waitForExistence(timeout:20));type(app.textFields["Brand name"],"Preview Brand");capture("08 Real brand save");tap("Save and continue")
  XCTAssertTrue(app.staticTexts["start from a video\nthat inspires you"].waitForExistence(timeout:20));capture("09 Reference tutorial");tap("See reference example");capture("10 Selected reference illustration");tap("Save and continue")
  XCTAssertTrue(app.staticTexts["we break it into beats,\nwritten for you"].waitForExistence(timeout:15));capture("11 Beat tutorial");tap("Save and continue")
  XCTAssertTrue(app.buttons["Try the native camera"].waitForExistence(timeout:15));capture("12 Native camera entry — no simulated capture");tap("Skip practice and continue")
  XCTAssertTrue(app.staticTexts["DAY 1"].waitForExistence(timeout:15));capture("13 Day one — no invented posting count");tap("Open my workspace")
  XCTAssertTrue(app.staticTexts["Hey, Preview Creator."].waitForExistence(timeout:25));capture("14 Functional home")
  tap("Brands");XCTAssertTrue(app.buttons["Edit brand Preview Brand"].waitForExistence(timeout:20));capture("15 Brand persisted to actual local backend")
 }
 func testCreatorEngineDirectCaptureAnalyzeReviewUndoAndRenderedExport(){
  app.launch()
  XCTAssertTrue(app.staticTexts["Hey, Preview Creator."].waitForExistence(timeout:35));capture("Build27 functional personalized home")
  tap("Film or import · skip script")
  XCTAssertTrue(app.staticTexts["Unscripted video"].waitForExistence(timeout:20));capture("Build27 unscripted native Studio")
  XCTAssertTrue(app.buttons["Record with prompter"].exists)
  tap("Back to projects")
  tap("project-build27-synthetic-review-r6")
  tap("Edit clips")
  tap("Analyze footage and suggest edits")
  XCTAssertTrue(app.buttons["Refresh editing suggestions"].waitForExistence(timeout:40));capture("Build27 measured local edit suggestions")
  tap("Accept: Enable synchronized captions")
  tap("Accept: Try a subtle punch-in")
  tap("Undo: Try a subtle punch-in")
  tap("Accept: Try a subtle punch-in")
  capture("Build27 per-instruction acceptance and undo")
  tap("Render editable MP4 preview")
  XCTAssertTrue(app.buttons["Save or share video"].waitForExistence(timeout:60));capture("Build27 rendered native MP4 preview")
  app.terminate();app.launch()
  XCTAssertTrue(app.staticTexts["Hey, Preview Creator."].waitForExistence(timeout:30));tap("Studio projects");tap("project-build27-synthetic-review-r6")
  XCTAssertTrue(app.buttons["Save or share video"].waitForExistence(timeout:30));capture("Build27 resumed export after relaunch")
 }

}
