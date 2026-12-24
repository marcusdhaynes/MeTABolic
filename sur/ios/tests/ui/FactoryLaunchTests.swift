import XCTest

final class FactoryLaunchTests: XCTestCase {
    func testFactoryWebViewSurvivesReopen() {
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 45))
        let home = web.descendants(matching: .any).matching(NSPredicate(format:"label CONTAINS[c] %@", "TDEE")).firstMatch
        XCTAssertTrue(home.waitForExistence(timeout: 60), "Bundled page never reached rendered MeTABolic dashboard")
        app.terminate()
        app.launch()
        XCTAssertTrue(web.waitForExistence(timeout: 45))
        XCTAssertTrue(home.waitForExistence(timeout: 60))
    }
}
