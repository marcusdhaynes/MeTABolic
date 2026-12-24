import XCTest

final class FactoryLaunchTests: XCTestCase {
    private func verifyDashboard(_ app: XCUIApplication, phase: String) {
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 45), "\(phase): webview absent")
        // Re-query the actual accessibility tree. Do not retain a query or
        // element tied to the terminated WebContent/application process.
        let home = web.descendants(matching: .any).matching(NSPredicate(format:"label CONTAINS[c] %@", "TDEE")).firstMatch
        let ready = home.waitForExistence(timeout: 60)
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
        XCTAssertTrue(ready, "\(phase): bundled page never reached rendered MeTABolic dashboard")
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
