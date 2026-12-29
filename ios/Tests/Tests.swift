import CoreVideo
import ImageIO
import Network
import WebKit
import XCTest
@testable import DraftHelper

final class Tests: XCTestCase {
    struct Scene: Decodable { let file: String, left: [String], right: [String] }
    static let dir = Bundle(for: Tests.self).bundleURL.appendingPathComponent("scenes")
    static let scenes = try! JSONDecoder().decode([Scene].self, from: Data(contentsOf: dir.appendingPathComponent("expected.json")))
    static let brain = Brain(site: Site.folder)!
    static let icons = Frame(UIImage(contentsOfFile: Site.folder.appendingPathComponent("champions.webp").path)!.cgImage!)!
    func frame(_ f: String) -> Frame { Frame(UIImage(contentsOfFile: Self.dir.appendingPathComponent(f).path)!.cgImage!, longSide: 1280)! }

    func testReadsEveryScreen() {
        var wrong = 0, missed = 0, all = 0, first = 0, time = 0.0, quick = 0.0, looks = 0
        for s in Self.scenes {
            let r = Reader(ids: Self.brain.ids, icons: Self.icons), f = frame(s.file); var l = Set<String>(), g = Set<String>()
            for k in 0..<4 {
                let t = CFAbsoluteTimeGetCurrent(), look = r.look(f), d = CFAbsoluteTimeGetCurrent() - t
                if k == 0 { time += d; first += look.count } else { quick += d }; looks += 1
                l.formUnion(look.left.map(\.id)); g.formUnion(look.right.map(\.id))
                if look.left.map(\.id) == s.left { XCTAssertEqual(look.left.map(\.y), look.left.map(\.y).sorted()) }
            }
            let bad = l.subtracting(s.left).union(g.subtracting(s.right)), gone = Set(s.left).subtracting(l).union(Set(s.right).subtracting(g))
            if !bad.isEmpty || !gone.isEmpty { print("SCREEN \(s.file) wrong \(bad) missed \(gone)") }
            wrong += bad.count; missed += gone.count; all += s.left.count + s.right.count
        }
        print("RESULT \(all) champions: \(first) on the first look, \(missed) missed after four, \(wrong) wrong. Full search \(Int(time / Double(Self.scenes.count) * 1000)) ms, later looks \(Int(quick / Double(looks - Self.scenes.count) * 1000)) ms")
        XCTAssertEqual(wrong, 0); XCTAssertLessThanOrEqual(missed, 1)
    }

    /// The first pick must show up soon after a long ban phase, however many empty looks came before it.
    func testFirstPickIsNotLate() {
        let empty = frame("step0.jpg"), pick = frame("step1.jpg"), b = Self.brain; var waits: [Double] = []
        for before in 0..<10 {
            let r = Reader(ids: b.ids, icons: Self.icons); for _ in 0..<before { XCTAssertEqual(r.look(empty).count, 0) }
            var p = Pace(), n = 0; p.quiet = 40; b.reset()
            while n < 60 { n += 1; if p.due(match: false) { let l = r.look(pick); p.quiet = l.count > 0 ? 0 : p.quiet + 1; if b.see(l)?.card.mode == "picks" { break } } }
            waits.append(Double(n) / 2)
        }
        b.reset(); print("RESULT first pick after a long ban phase shows after \(waits) s"); XCTAssertLessThanOrEqual(waits.max()!, 5)
    }

    /// Every buffer type and orientation that recording may deliver must give the same upright picture.
    func testEveryScreenFormat() {
        let f = frame("step5.jpg"), want = Self.scenes.last!
        let kinds: [(OSType, String)] = [(kCVPixelFormatType_32BGRA, "BGRA"), (kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, "420f"), (kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, "420v"), (kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange, "x420")]
        for (kind, name) in kinds { for (o, q) in [(CGImagePropertyOrientation.up, 0), (.right, 3), (.down, 2), (.left, 1)] { for bar in [0, 160] {
            let b = Self.buffer(f.turned(q), kind, bar: bar)
            guard let g = Frame(b, o) else { XCTFail("\(name) \(q) \(bar)"); continue }
            XCTAssertEqual(Double(g.width) / Double(g.height), Double(f.width) / Double(f.height), accuracy: 0.03, "\(name) \(q) \(bar)")
            let r = Reader(ids: Self.brain.ids, icons: Self.icons); var look = r.look(g); if look.count < 10 { look = r.look(g) }
            XCTAssertEqual(look.left.map(\.id), want.left, "\(name) \(q) \(bar)"); XCTAssertEqual(look.right.map(\.id), want.right, "\(name) \(q) \(bar)")
        } } }
        // Reported orientation wrong by half a turn: it recovers by itself.
        let r = Reader(ids: Self.brain.ids, icons: Self.icons), down = f.turned(2); var n = 0
        while r.look(down).count < 10, n < 12 { n += 1 }
        XCTAssertLessThan(n, 12)
    }
    static func buffer(_ f: Frame, _ kind: OSType, bar: Int) -> CVPixelBuffer {
        let w = (f.width & ~1) + 2 * bar, h = f.height & ~1; var o: CVPixelBuffer?; CVPixelBufferCreate(nil, w, h, kind, nil, &o); let b = o!
        CVPixelBufferLockBaseAddress(b, []); defer { CVPixelBufferUnlockBaseAddress(b, []) }
        func px(_ x: Int, _ y: Int) -> (Float, Float, Float) { let u = x - bar; guard u >= 0, u < f.width else { return (0, 0, 0) }; let i = (y * f.width + u) * 3; return (Float(f.rgb[i]), Float(f.rgb[i + 1]), Float(f.rgb[i + 2])) }
        if kind == kCVPixelFormatType_32BGRA {
            let p = CVPixelBufferGetBaseAddress(b)!.assumingMemoryBound(to: UInt8.self), r = CVPixelBufferGetBytesPerRow(b)
            for y in 0..<h { for x in 0..<w { let c = px(x, y); p[y * r + x * 4] = UInt8(c.2); p[y * r + x * 4 + 1] = UInt8(c.1); p[y * r + x * 4 + 2] = UInt8(c.0); p[y * r + x * 4 + 3] = 255 } }
            return b
        }
        let full = kind == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, deep = kind == kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange, k: Float = full ? 1 : 219 / 255, base: Float = full ? 0 : 16, kc: Float = full ? 1 : 224 / 255
        for plane in 0..<2 {
            let p = CVPixelBufferGetBaseAddressOfPlane(b, plane)!, r = CVPixelBufferGetBytesPerRowOfPlane(b, plane)
            func put(_ i: Int, _ y: Int, _ v: Float) { if deep { p.advanced(by: y * r).assumingMemoryBound(to: UInt16.self)[i] = UInt16(max(0, min(255, v)) * 4) << 6 } else { p.advanced(by: y * r).assumingMemoryBound(to: UInt8.self)[i] = UInt8(max(0, min(255, v))) } }
            for y in 0..<(plane == 0 ? h : h / 2) { for x in 0..<(plane == 0 ? w : w / 2) {
                let c = plane == 0 ? px(x, y) : px(x * 2, y * 2), l = 0.2126 * c.0 + 0.7152 * c.1 + 0.0722 * c.2
                if plane == 0 { put(x, y, base + l * k) } else { put(x * 2, y, 128 + (c.2 - l) / 1.8556 * kc); put(x * 2 + 1, y, 128 + (c.0 - l) / 1.5748 * kc) }
            } }
        }
        return b
    }

    func testFramesArriveFromTheAddOn() {
        // The running app already listens on this port, so this checks the header here and the full path in the UI test.
        let f = frame("step1.jpg"), d = Wire.pack(f), s = Wire.size(d.prefix(Wire.head))
        XCTAssertEqual(s?.0, f.width); XCTAssertEqual(s?.1, f.height); XCTAssertEqual(d.count, Wire.head + f.rgb.count)
        XCTAssertNil(Wire.size(Data(repeating: 0, count: 12)))
    }

    func testPageLoads() {
        let c = WKWebViewConfiguration(); c.setURLSchemeHandler(Site(), forURLScheme: Site.scheme)
        c.userContentController.addUserScript(WKUserScript(source: "window.errs=[];addEventListener('error',e=>errs.push(String(e.message||(e.target&&(e.target.src||e.target.href)))),true);addEventListener('unhandledrejection',e=>errs.push(String(e.reason)))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let w = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 700), configuration: c); w.load(URLRequest(url: Site.start)); let t = Date(); var ok = false, last = ""
        while !ok, Date().timeIntervalSince(t) < 60 {
            let e = expectation(description: "state")
            w.evaluateJavaScript("JSON.stringify([location.href,document.readyState,document.styleSheets.length,(document.querySelector('#tips')||{}).innerText?.slice(0,60),window.errs])") { v, x in last = (v as? String) ?? "\(String(describing: x))"; ok = last.contains("Suggested bans"); e.fulfill() }
            wait(for: [e], timeout: 30); if !ok { RunLoop.main.run(until: Date() + 0.5) }
        }
        print("RESULT page \(ok ? "ready" : "NOT ready") after \(Int(Date().timeIntervalSince(t) * 1000)) ms \(last)"); XCTAssertTrue(ok)
    }

    func testCards() {
        let b = Self.brain, now = Date(); func col(_ a: [String]) -> [Reader.Hit] { a.enumerated().map { Reader.Hit(id: $1, score: 0.9, x: 0, y: Double($0), s: 0.1) } }
        b.reset(); XCTAssertEqual(b.card?.mode, "wait")
        let look = Reader.Look(left: col(["jinx", "thresh", "singed", "vi", "ahri"]), right: col(["aatrox", "zed", "lee-sin", "caitlyn", "leona"]))
        _ = b.see(Reader.Look(right: col(["aatrox"])), now: now); let one = b.see(Reader.Look(right: col(["aatrox"])), now: now)
        XCTAssertEqual(one?.card.title, "Counters to Aatrox"); XCTAssertEqual(one?.card.items.count, 5)
        _ = b.see(look, now: now); let t = CFAbsoluteTimeGetCurrent(), r = b.see(look, now: now); print("RESULT card in \(Int((CFAbsoluteTimeGetCurrent() - t) * 1000)) ms: \(r?.card.title ?? "") / \(r?.card.note ?? "")")
        XCTAssertEqual(r?.card.mode, "runes"); XCTAssertEqual(r?.card.title, "Runes for Singed"); XCTAssertNil(b.problem); b.reset()
    }
}
