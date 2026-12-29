import XCTest

final class UITests: XCTestCase {
    /// How much of the screen is pure black. The card's own background is a very dark purple, so only an empty window counts.
    func share(_ s: XCUIScreenshot, orange: Bool = false) -> Int {
        let i = s.image.cgImage!, w = 300, h = 300; var d = [UInt8](repeating: 0, count: w * h * 4)
        CGContext(data: &d, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h))
        var n = 0
        for i in stride(from: 0, to: d.count, by: 4) {
            let r = Int(d[i]), g = Int(d[i + 1]), b = Int(d[i + 2])
            if orange { if r > 235, g > 145, g < 185, b < 60 { n += 1 } } else if r < 5, g < 5, b < 5 { n += 1 }
        }
        return n * 1000 / (w * h)
    }
    func shot(_ name: String) { let s = XCUIScreen.main.screenshot(); print("RESULT picture \(name): black \(share(s)) orange \(share(s, orange: true)) per 1000"); let a = XCTAttachment(screenshot: s); a.name = name; a.lifetime = .keepAlways; add(a) }
    func waitFor(_ e: XCUIElement, _ words: String, _ s: TimeInterval) -> Bool { XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", words), object: e)], timeout: s) == .completed }

    /// Plain orange floated in four ways. The ordinary player is the control: the simulator is known to show it.
    func plain(_ kind: String) {
        let app = XCUIApplication(); app.launchEnvironment["SCENES"] = ProcessInfo.processInfo.environment["SCENES"]!; app.launchEnvironment["PLAIN"] = kind; app.launch()
        XCTAssertTrue(app.buttons["start"].waitForExistence(timeout: 60)); app.buttons["start"].tap(); sleep(6); shot("8 \(kind)"); XCUIDevice.shared.press(.home); sleep(4); shot("9 \(kind) floating"); app.terminate()
    }
    func testPlainBuffer() { plain("buffer") }
    func testPlainCall() { plain("call") }
    func testPlainPlayer() { plain("player") }
    func testPlainTimebase() { plain("timebase") }

    /// A whole draft: start, watch the picks fill in, leave the app, and see the window float over other apps.
    func testDraft() {
        let app = XCUIApplication(); app.launchEnvironment["SCENES"] = ProcessInfo.processInfo.environment["SCENES"]!; app.launch()
        let card = app.descendants(matching: .any)["card"].firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 20)); XCTAssertTrue(waitFor(card, "Good bans", 5)); XCTAssertTrue(app.webViews.staticTexts["Suggested bans"].waitForExistence(timeout: 60)); shot("1 open")
        app.buttons["start"].tap()
        XCTAssertTrue(waitFor(card, "Counters to Aatrox", 30)); XCTAssertTrue(app.webViews.staticTexts["Counters to Aatrox"].waitForExistence(timeout: 5)); sleep(1); shot("2 first enemy")
        XCUIDevice.shared.press(.home); sleep(2); shot("3 floating over the home screen")
        XCUIDevice.shared.orientation = .landscapeLeft; sleep(28); shot("4 later still in the background")
        XCUIDevice.shared.orientation = .portrait; app.activate()
        XCTAssertTrue(waitFor(card, "Runes for Singed", 25)); sleep(1); print("RESULT window \(card.value ?? "")"); shot("5 all picks known")
        XCUIDevice.shared.orientation = .landscapeLeft; sleep(2); shot("6 landscape"); app.buttons["More"].tap(); sleep(1); shot("7 menu"); XCUIDevice.shared.orientation = .portrait
    }
}
