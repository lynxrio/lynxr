import XCTest

/// Runs only against the disposable local stack on a dedicated simulator.
/// No camera success, provider authorization, purchases or publication are simulated.
final class FunctionalIntegrationUITests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile")
  override func setUpWithError() throws { continueAfterFailure = false }
  func tap(_ label: String) {
    let button = app.buttons[label].firstMatch
    let e = button.waitForExistence(timeout: 2) ? button : app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
    XCTAssertTrue(e.waitForExistence(timeout: 15), label)
    for _ in 0..<6 where !e.isHittable { app.scrollViews.firstMatch.swipeUp() }
    if !e.isHittable { for _ in 0..<6 where !e.isHittable { app.scrollViews.firstMatch.swipeDown() } }
    if !e.isHittable { print(app.debugDescription) }; XCTAssertTrue(e.isHittable, label); e.tap()
  }
  func testPersistentSetupAndFunctionalHome() {
    app.launch()
    if app.textFields["Email"].waitForExistence(timeout: 12) {
      app.textFields["Email"].tap(); for c in "integration-ui@example.invalid" { app.textFields["Email"].typeText(String(c)) }; XCTAssertEqual(app.textFields["Email"].value as? String, "integration-ui@example.invalid")
      app.secureTextFields["Password"].tap(); for c in "LynxrLocalOnly42!" { app.secureTextFields["Password"].typeText(String(c)) }
      tap("Sign in")
    }
    XCTAssertTrue(app.buttons["Create a video"].waitForExistence(timeout: 45))
    if app.buttons["Set up your creator profile"].exists { tap("Set up your creator profile") }
    else { tap("Profile"); tap("Creator setup and goals") }
    let name = app.textFields["Your name"]
    XCTAssertTrue(name.waitForExistence(timeout: 15)); name.tap()
    if let old = name.value as? String { name.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count)) }
    for c in "Integration Creator" { name.typeText(String(c)) }
    let adult = app.switches["I am 18 or older"]
    if adult.value as? String != "1" { adult.tap() }
    tap("Save and continue")
    XCTAssertTrue(app.staticTexts["Your kind of content."].waitForExistence(timeout: 15))
    app.terminate(); app.launch()
    XCTAssertTrue(app.buttons["Resume creator setup"].waitForExistence(timeout: 30)); tap("Resume creator setup")
    XCTAssertTrue(app.staticTexts["Your kind of content."].waitForExistence(timeout: 15))
    tap("tech"); tap("Save and continue")
    XCTAssertTrue(app.staticTexts["Find your rhythm."].waitForExistence(timeout: 15)); tap("Save and continue")
    XCTAssertTrue(app.staticTexts["Your accounts."].waitForExistence(timeout: 15)); tap("Save and continue")
    XCTAssertTrue(app.staticTexts["Make it your own."].waitForExistence(timeout: 15)); tap("Save and continue")
    XCTAssertTrue(app.staticTexts["Your voice."].waitForExistence(timeout: 15))
    XCTAssertTrue(app.switches["Allow local microphone recording"].waitForExistence(timeout: 10))
    XCTAssertEqual(app.switches["Allow local microphone recording"].value as? String, "0")
    // Exercise the actual optional native data-removal bridge without claiming
    // microphone/recognizer acceptance or creating a fake recording.
    tap("Delete all local calibration data")
    XCTAssertTrue(app.staticTexts["Local recordings and timing estimate deleted. A synced profile summary must be removed separately below."].waitForExistence(timeout: 10))
    tap("Finish setup")
    XCTAssertTrue(app.staticTexts["Hey, Integration Creator."].waitForExistence(timeout: 20))
    XCTAssertFalse(app.staticTexts["Posted"].exists)
    tap("Library"); XCTAssertTrue(app.textFields["Search library"].waitForExistence(timeout: 15))
    tap("Menu"); tap("Home")
    XCTAssertTrue(app.buttons["Create a video"].waitForExistence(timeout: 15))
    tap("Share inbox"); XCTAssertTrue(app.staticTexts["Saved for later."].waitForExistence(timeout: 15))
    XCTAssertTrue(app.buttons["Paste a video link"].exists)
    tap("Back to home")
    let shot = XCTAttachment(screenshot: app.screenshot()); shot.name = "Functional home — local empty account, no fabricated metrics"; shot.lifetime = .keepAlways; add(shot)
  }
}
