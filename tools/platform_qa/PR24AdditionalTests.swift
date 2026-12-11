// Append to the generated DeviceStudioTests.swift after add_device_ui_tests.js.
// Disposable simulator publishing project ONLY; never phone recordings.
import XCTest

extension InterfaceReviewTests {
  func testPR24SyntheticClipEditingAndRecovery() throws {
    #if !targetEnvironment(simulator)
    throw XCTSkip("Disposable simulator publishing project only")
    #endif
    app.launch()
    XCTAssertTrue(app.buttons["Account"].waitForExistence(timeout: 20))
    tap("Creator projects"); tap("project-16000000-0000-4000-8000-000000000016")
    tap("Edit clips")
    let start = app.textFields["Trim start seconds"]
    XCTAssertTrue(start.waitForExistence(timeout: 15))
    for _ in 0..<8 where !start.isHittable { app.swipeUp() }
    start.tap(); start.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 20)); start.typeText("0.25")
    XCTAssertEqual(start.value as? String, "0.25")
    let end = app.textFields["Trim end seconds"]
    end.tap(); end.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 20)); end.typeText("1.5")
    XCTAssertEqual(end.value as? String, "1.5")
    let caption = app.switches["Include manual caption"]
    for _ in 0..<8 where !caption.isHittable { app.swipeUp() }
    let wasOn = caption.value as? String == "1"
    caption.tap(); XCTAssertEqual(caption.value as? String, wasOn ? "0" : "1")
    tap("Save shot edits")
    app.swipeDown(); app.swipeDown(); tap("Next beat")
    app.swipeUp(); app.swipeUp(); tap("Move clip earlier"); tap("Move clip later")
    app.swipeDown(); app.swipeDown(); tap("Previous beat")
    XCTAssertEqual(start.value as? String, "0.25")
    XCTAssertEqual(end.value as? String, "1.5")
    shot("28 Disposable trim and ordering")
    app.terminate(); app.launch()
    tap("Creator projects"); tap("project-16000000-0000-4000-8000-000000000016"); tap("Edit clips")
    XCTAssertEqual(start.value as? String, "0.25")
    XCTAssertEqual(end.value as? String, "1.5")
    XCTAssertEqual(caption.value as? String, wasOn ? "0" : "1")
    app.swipeUp(); app.swipeUp(); tap("Review export"); tap("Export playable MP4")
    XCTAssertTrue(app.buttons["Play finished MP4"].firstMatch.waitForExistence(timeout: 60))
    tap("Play finished MP4")
    XCTAssertTrue(app.otherElements["Video preview"].waitForExistence(timeout: 15))
    shot("29 Disposable edited MP4 preview")
  }
}
