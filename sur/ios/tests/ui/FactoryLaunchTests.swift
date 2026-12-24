import XCTest

final class FactoryLaunchTests: XCTestCase {
    private func verifyDashboard(_ app: XCUIApplication, phase: String) {
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 45), "\(phase): webview absent")
        let home = web.buttons["Home"].firstMatch
        let tracker = web.buttons["Choose tracker shape"].firstMatch
        let profile = web.buttons["Open profile and preferences"].firstMatch
        XCTAssertTrue(home.waitForExistence(timeout: 60), "\(phase): navigation absent")
        XCTAssertTrue(tracker.waitForExistence(timeout: 20), "\(phase): tracker absent")
        XCTAssertTrue(profile.waitForExistence(timeout: 20), "\(phase): profile control absent")
        // A real app module click handler, not only static factory HTML.
        tracker.tap()
        let panel = web.staticTexts["Choose Your Shape"].firstMatch
        for _ in 0..<4 {
            if panel.exists { break }
            web.swipeUp()
        }
        let ready = panel.waitForExistence(timeout: 20)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "MeTABolic-\(phase)"
        shot.lifetime = .keepAlways
        add(shot)
        if !ready {
            print("ME TABOLIC \(phase) hierarchy: \(app.debugDescription)")
            let hierarchy = XCTAttachment(string: app.debugDescription)
            hierarchy.name = "MeTABolic-\(phase)-accessibility"
            hierarchy.lifetime = .keepAlways
            add(hierarchy)
        }
        XCTAssertTrue(ready, "\(phase): actual tracker interaction failed")
    }
    func testFactoryWebViewSurvivesReopen() {
        let first = XCUIApplication()
        first.launch()
        verifyDashboard(first, phase:"first")
        first.terminate()
        XCTAssertTrue(first.wait(for: .notRunning, timeout: 15))
        let reopened = XCUIApplication()
        reopened.launch()
        verifyDashboard(reopened, phase:"reopen")
    }
}
