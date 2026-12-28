import XCTest

final class UITests: XCTestCase {
    func shot(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    func waitFor(_ e: XCUIElement, _ words: String, _ s: TimeInterval) -> Bool { XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", words), object: e)], timeout: s) == .completed }

    /// A whole draft: start, watch the picks fill in, leave the app, and see the window float over other apps.
    func testDraft() {
        let app = XCUIApplication(); app.launchEnvironment["SCENES"] = ProcessInfo.processInfo.environment["SCENES"]!; app.launch()
        let card = app.descendants(matching: .any)["card"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 20)); XCTAssertTrue(waitFor(card, "Good bans", 5)); XCTAssertTrue(app.webViews.staticTexts["Suggested bans"].waitForExistence(timeout: 20)); shot("1 open")
        app.buttons["start"].tap()
        XCTAssertTrue(waitFor(card, "Counters to Aatrox", 30)); XCTAssertTrue(app.webViews.staticTexts["Counters to Aatrox"].waitForExistence(timeout: 5)); sleep(1); shot("2 first enemy")
        XCUIDevice.shared.press(.home); sleep(4); shot("3 floating over the home screen")
        XCUIDevice.shared.orientation = .landscapeLeft; sleep(22); shot("4 later still in the background")
        XCUIDevice.shared.orientation = .portrait; app.activate()
        XCTAssertTrue(waitFor(card, "Runes for Singed", 25)); sleep(1); shot("5 all picks known")
    }
    func testLandscape() {
        XCUIDevice.shared.orientation = .landscapeLeft
        let app = XCUIApplication(); app.launchEnvironment["SCENES"] = ProcessInfo.processInfo.environment["SCENES"]!; app.launch()
        XCTAssertTrue(app.webViews.staticTexts["Suggested bans"].waitForExistence(timeout: 20)); shot("6 landscape"); app.buttons["More"].tap(); sleep(1); shot("7 menu"); XCUIDevice.shared.orientation = .portrait
    }
}
