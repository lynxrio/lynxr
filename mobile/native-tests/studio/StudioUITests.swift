import XCTest
final class StudioUITests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile")
  func tap(_ label: String) {
    if ["Creator projects", "Format Library"].contains(label), !app.buttons[label].exists, app.buttons["Menu"].exists { app.buttons["Menu"].tap() }
    let b = app.buttons[label].firstMatch
    XCTAssertTrue(b.waitForExistence(timeout: 15), label)
    for _ in 0..<10 where !b.isHittable { if b.frame.minY < 100 { app.swipeDown() } else { app.swipeUp() } }
    XCTAssertTrue(b.isHittable, label); b.tap()
  }
  func testStudioSyntheticEditRecoverAndExport() {
    continueAfterFailure = false; app.launch()
    if app.buttons["Sign in"].waitForExistence(timeout: 3) {
      let email=app.textFields["Email"]; email.tap(); for c in "ios-local@example.invalid" { email.typeText(String(c)) }
      let pass=app.secureTextFields["Password"]; pass.tap(); for c in "LynxrLocalOnly42!" { pass.typeText(String(c)) }
      tap("Sign in")
    }
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 20))
    if app.buttons["Not Now"].waitForExistence(timeout: 2) { app.buttons["Not Now"].tap() }
    tap("Refresh library"); tap("All videos")
    let row=app.buttons["script-11000000-0000-4000-8000-000000000011"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 15)); row.tap(); tap("Record with teleprompter")
    XCTAssertTrue(app.staticTexts["Creator Studio"].waitForExistence(timeout: 15))
    tap("Use synthetic test clip"); Thread.sleep(forTimeInterval: 2)
    tap("Next beat"); tap("Use synthetic test clip"); Thread.sleep(forTimeInterval: 2)
    tap("Use synthetic test clip"); Thread.sleep(forTimeInterval: 2) // Retake, preserving the first file.
    tap("Next beat"); tap("Use synthetic test clip"); Thread.sleep(forTimeInterval: 2)
    tap("Edit clips")
    let start=app.textFields["Trim start seconds"]; for _ in 0..<6 where !start.isHittable { app.swipeUp() }; start.tap(); start.press(forDuration: 1)
    if app.menuItems["Select All"].exists { app.menuItems["Select All"].tap() }
    start.typeText(XCUIKeyboardKey.delete.rawValue + "0.5")
    let end=app.textFields["Trim end seconds"]; end.tap(); end.press(forDuration: 1)
    if app.menuItems["Select All"].exists { app.menuItems["Select All"].tap() }
    end.typeText(XCUIKeyboardKey.delete.rawValue + "2.5"); app.swipeUp(); tap("Save shot edits")
    tap("Move clip earlier")
    app.terminate(); app.launch(); tap("Creator projects")
    let project=app.buttons["project-11000000-0000-4000-8000-000000000011"].firstMatch
    let found=project.waitForExistence(timeout: 15); if !found { print(app.debugDescription) }; XCTAssertTrue(found); project.tap()
    tap("Export"); tap("Export playable MP4")
    XCTAssertTrue(app.buttons["Play finished MP4"].firstMatch.waitForExistence(timeout: 120))
    let shot=XCTAttachment(screenshot:app.screenshot()); shot.name="Actual studio synthetic MP4 export"; shot.lifetime = .keepAlways; add(shot)
    tap("Play finished MP4")
    XCTAssertTrue(app.otherElements["Video preview"].firstMatch.waitForExistence(timeout: 10))
    app.swipeUp()
    let preview=XCTAttachment(screenshot:app.screenshot()); preview.name="Studio finished MP4 and native playback"; preview.lifetime = .keepAlways; add(preview)
  }
}
