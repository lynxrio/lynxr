import XCTest

/// Read-only navigation over the existing authenticated install.
/// Never signs out, clears storage, edits a project, records, deletes or publishes.
final class CloudParitySmokeTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile.dev.mission012")
  func button(_ name: String) {
    let button = app.buttons[name].firstMatch
    XCTAssertTrue(button.waitForExistence(timeout: 20), "Expected control: " + name)
    for _ in 0..<5 { if button.isHittable { break }; app.swipeUp() }
    if !button.isHittable { for _ in 0..<5 { if button.isHittable { break }; app.swipeDown() } }
    XCTAssertTrue(button.isHittable, "Control must be reachable: " + name)
    button.tap()
  }
  func testExistingSessionCloudControlsAndRetainedProjects() {
    continueAfterFailure = false
    app.launch()
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 30),
                  "Existing session must recover without resetting or signing into another account")
    button("Account")
    XCTAssertTrue(app.staticTexts["Account"].firstMatch.waitForExistence(timeout: 20))
    button("Brands")
    XCTAssertTrue(app.buttons["Add cloud brand"].waitForExistence(timeout: 20))
    XCTAssertFalse(app.staticTexts["Couldn’t load your cloud workspace. Check your connection and try again."].exists)
    button("Back to library")
    button("Account")
    button("Plan and usage")
    let plan = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Subscription status:")).firstMatch
    XCTAssertTrue(plan.waitForExistence(timeout: 25), "Real owner entitlement response must render")
    button("Back to library")
    button("Back to library")
    button("Menu")
    button("Creator projects")
    XCTAssertTrue(app.staticTexts["Your projects."].waitForExistence(timeout: 20))
    let projects = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "project-"))
    XCTAssertTrue(projects.firstMatch.waitForExistence(timeout: 20), "Existing local recording projects must remain visible")
    XCTAssertGreaterThanOrEqual(projects.count, 2)
    button("Back to library")
    app.terminate()
    app.launch()
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 25), "Session survives cold relaunch")
  }
}
