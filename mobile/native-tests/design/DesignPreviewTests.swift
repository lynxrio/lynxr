import XCTest

/// Exercises the isolated, simulated storyboard. This is not evidence of live services.
final class DesignPreviewUITests: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "io.lynxr.mobile")

    private var counter: XCUIElement {
        app.buttons.matching(NSPredicate(
            format: "label BEGINSWITH[c] %@ AND label CONTAINS %@", "preview", "/44"
        )).firstMatch
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launch()
    }

    private func choose(_ number: Int, _ title: String) {
        XCTAssertTrue(counter.waitForExistence(timeout: 45))
        counter.tap()
        let picker = app.scrollViews.containing(.button, identifier: "44 · Limit").firstMatch
        let item = picker.buttons["\(number) · \(title)"]
        for _ in 0..<28 {
            if item.exists && item.isHittable { break }
            let above = item.exists && item.frame.maxY < picker.frame.minY + 25
            let start = picker.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: above ? 0.35 : 0.72))
            let end = picker.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: above ? 0.65 : 0.45))
            start.press(forDuration: 0.05, thenDragTo: end)
        }
        if !item.exists || !item.isHittable { print(app.debugDescription) }
        XCTAssertTrue(item.exists && item.isHittable, "Frame \(number) picker unreachable")
        item.tap()
        XCTAssertTrue(counter.waitForExistence(timeout: 10))
        XCTAssertTrue(counter.label.contains("\(number)/44"))

        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = "SYNTHETIC design frame \(number) - \(title)"
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    func testAllStoryboardFrames() {
        let titles = [
            "Ready", "Creating", "Content", "Replaced", "By", "Scrolling", "Blank pages",
            "Remember", "Spark", "Less scroll", "Less guess", "Email", "Code", "Name", "Hello",
            "Niche", "Goal", "Brand", "Drag", "Dropped", "Beats", "Practice", "Day one",
            "New video", "Reference", "Watching", "Hook", "Writing", "Script", "Three", "Two",
            "One", "Record hook", "Choose take", "Next scene", "Record scene", "All filmed",
            "Edit", "Destinations", "Posted", "Notifications", "Videos", "Profile", "Limit"
        ]
        for (index, title) in titles.enumerated() { choose(index + 1, title) }
    }

    func testReferencePickerAfterNewVideo() {
        choose(24, "New video")
        choose(25, "Reference")
    }

    func testThemeToggle() {
        choose(29, "Script")
        counter.tap()
        app.buttons["dark mode"].tap()
        XCTAssertTrue(app.buttons["light mode"].waitForExistence(timeout: 5))
        app.buttons["resume"].tap()
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = "SYNTHETIC dark design frame 29 - Script"
        attachment.lifetime = .keepAlways
        add(attachment)
        counter.tap()
        app.buttons["light mode"].tap()
        XCTAssertTrue(app.buttons["dark mode"].waitForExistence(timeout: 5))
    }

    func testRepresentativeFramesAndExit() {
        for (number, title) in [
            (1, "Ready"), (12, "Email"), (29, "Script"), (33, "Record hook"),
            (38, "Edit"), (44, "Limit")
        ] { choose(number, title) }
        counter.tap()
        app.buttons["exit preview · open lynxr"].tap()
        XCTAssertTrue(app.buttons["Sign in"].waitForExistence(timeout: 30))
        XCTAssertFalse(counter.exists)
    }
}
