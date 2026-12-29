import XCTest

final class UITests: XCTestCase {
    /// How much of the screen, per 1000, is the card's dark purple. An empty floating window is pure black instead.
    func card(_ s: XCUIScreenshot) -> Int {
        let image = s.image.cgImage!, w = 300, h = 300; var d = [UInt8](repeating: 0, count: w * h * 4), n = 0
        CGContext(data: &d, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        for i in stride(from: 0, to: d.count, by: 4) {
            let r = Int(d[i]), g = Int(d[i + 1]), b = Int(d[i + 2])
            if abs(r - 21) < 5, abs(g - 19) < 5, abs(b - 25) < 5 { n += 1 }
        }
        return n * 1000 / (w * h)
    }
    @discardableResult func shot(_ name: String) -> Int { let s = XCUIScreen.main.screenshot(), n = card(s); print("RESULT picture \(name): card covers \(n) per 1000"); let a = XCTAttachment(screenshot: s); a.name = name; a.lifetime = .keepAlways; add(a); return n }
    func waitFor(_ e: XCUIElement, _ words: String, _ s: TimeInterval) -> Bool { XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", words), object: e)], timeout: s) == .completed }

    /// Fails with the name of the step, and prints how long each one took.
    func step(_ name: String, _ ok: () -> Bool) { let t = Date(), done = ok(); print("RESULT \(done ? "ok" : "LATE") \(name), \(String(format: "%.1f", -t.timeIntervalSinceNow)) s"); XCTAssertTrue(done, "Too late: \(name)") }

    /// A whole draft: start, watch the picks fill in, leave the app, and see the window float over other apps.
    /// Run with and without the silent sound that keeps the app awake when the recording add-on does the reading.
    func testDraft() { draft(sound: false) }
    func testDraftWithSound() { draft(sound: true) }
    func draft(sound: Bool) {
        let app = XCUIApplication(), end = sound ? " with sound" : ""; if sound { app.launchEnvironment["SOUND"] = "1" }; app.launchEnvironment["SCENES"] = ProcessInfo.processInfo.environment["SCENES"]!; app.launch()
        let card = app.descendants(matching: .any)["card"].firstMatch
        step("card appears") { card.waitForExistence(timeout: 20) }; step("card shows bans") { waitFor(card, "Good bans", 5) }; step("page shows bans") { app.webViews.staticTexts["Suggested bans"].waitForExistence(timeout: 60) }; shot("1 open" + end)
        let floats = !app.staticTexts["status"].label.contains("can’t show"); print("RESULT floating window supported: \(floats)")
        app.buttons["start"].tap()
        step("card shows counters") { waitFor(card, "Counters to Aatrox", 30) }; step("page shows counters") { app.webViews.staticTexts["Counters to Aatrox"].waitForExistence(timeout: 30) }; sleep(1); shot("2 first enemy" + end)
        XCUIDevice.shared.press(.home); sleep(2); let first = shot("3 floating over the home screen" + end)
        XCUIDevice.shared.orientation = .landscapeLeft; sleep(28); let later = shot("4 later still in the background" + end)
        if floats { XCTAssertGreaterThan(first, 10, "The floating window is missing or empty"); XCTAssertGreaterThan(later, 10, "The floating window is missing or empty later on") }
        XCUIDevice.shared.orientation = .portrait; app.activate()
        step("card shows runes") { waitFor(card, "Runes for Singed", 25) }; sleep(1); print("RESULT sound \(sound): \(card.value ?? "")"); shot("5 all picks known" + end)
        XCUIDevice.shared.orientation = .landscapeLeft; sleep(2); shot("6 landscape" + end); app.buttons["More"].tap(); sleep(1); shot("7 menu" + end); XCUIDevice.shared.orientation = .portrait
    }
}
