import XCTest

final class UITests: XCTestCase {
    /// How much of the screen is pure black. The card's own background is a very dark purple, so only an empty window counts.
    func black(_ s: XCUIScreenshot) -> Double {
        let i = s.image.cgImage!, w = 300, h = 300; var d = [UInt8](repeating: 0, count: w * h * 4)
        CGContext(data: &d, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h))
        return Double(stride(from: 0, to: d.count, by: 4).filter { d[$0] < 5 && d[$0 + 1] < 5 && d[$0 + 2] < 5 }.count) / Double(w * h)
    }
    func shot(_ name: String) { let s = XCUIScreen.main.screenshot(); print("RESULT picture \(name): \(Int(black(s) * 1000) / 10)% black"); let a = XCTAttachment(screenshot: s); a.name = name; a.lifetime = .keepAlways; add(a) }
    func waitFor(_ e: XCUIElement, _ words: String, _ s: TimeInterval) -> Bool { XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", words), object: e)], timeout: s) == .completed }

    /// The same floating window with an ordinary video. If this is black too, the simulator is to blame.
    func testPlainVideo() {
        let app = XCUIApplication(); app.launchEnvironment["SCENES"] = ProcessInfo.processInfo.environment["SCENES"]!; app.launchEnvironment["PLAIN"] = "1"; app.launch()
        XCTAssertTrue(app.buttons["start"].waitForExistence(timeout: 20)); app.buttons["start"].tap(); sleep(6); shot("8 plain video"); XCUIDevice.shared.press(.home); sleep(4); shot("9 plain video floating")
    }

    /// A whole draft: start, watch the picks fill in, leave the app, and see the window float over other apps.
    func testDraft() {
        let app = XCUIApplication(); app.launchEnvironment["SCENES"] = ProcessInfo.processInfo.environment["SCENES"]!; app.launch()
        let card = app.descendants(matching: .any)["card"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 20)); XCTAssertTrue(waitFor(card, "Good bans", 5)); XCTAssertTrue(app.webViews.staticTexts["Suggested bans"].waitForExistence(timeout: 20)); shot("1 open")
        app.buttons["start"].tap()
        XCTAssertTrue(waitFor(card, "Counters to Aatrox", 30)); XCTAssertTrue(app.webViews.staticTexts["Counters to Aatrox"].waitForExistence(timeout: 5)); sleep(1); shot("2 first enemy")
        XCUIDevice.shared.press(.home); sleep(2); shot("3 floating over the home screen")
        XCUIDevice.shared.orientation = .landscapeLeft; sleep(28); shot("4 later still in the background")
        XCUIDevice.shared.orientation = .portrait; app.activate()
        XCTAssertTrue(waitFor(card, "Runes for Singed", 25)); sleep(1); print("RESULT window \(card.value ?? "")"); shot("5 all picks known")
        XCUIDevice.shared.orientation = .landscapeLeft; sleep(2); shot("6 landscape"); app.buttons["More"].tap(); sleep(1); shot("7 menu"); XCUIDevice.shared.orientation = .portrait
    }
}
