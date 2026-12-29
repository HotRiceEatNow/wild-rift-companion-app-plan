#if SELFTEST
import Foundation
import Network
import UIKit

/// Test builds only: plays saved draft screens through the same path the recording add-on uses.
final class SelfTest {
    static let shared: SelfTest? = ProcessInfo.processInfo.environment["SCENES"].map { SelfTest(URL(fileURLWithPath: $0)) }
    private let frames: [Data], queue = DispatchQueue(label: "selftest"); private var link: NWConnection?, tick = 0, timer: Timer?, left = false, sending = false
    private init(_ dir: URL) { frames = (0..<6).compactMap { UIImage(contentsOfFile: dir.appendingPathComponent("step\($0).jpg").path)?.cgImage.flatMap { Frame($0, longSide: Frame.longSide) }.map(Wire.pack) } }
    /// Also measures the longest time the app was stuck, split into while open and while in the background.
    private var beat: Timer?, last = CFAbsoluteTimeGetCurrent(), stuck = [0.0, 0.0], sent = 0.0, shown = 0.0
    func start(_ f: Floater) {
        last = CFAbsoluteTimeGetCurrent()
        let b = Timer(timeInterval: 0.2, repeats: true) { [weak self, weak f] _ in
            guard let self, let f else { return }
            let now = CFAbsoluteTimeGetCurrent(), k = UIApplication.shared.applicationState == .background ? 1 : 0; self.stuck[k] = max(self.stuck[k], now - self.last - 0.2); self.last = now
            if self.sent > 0, self.shown == 0, f.card?.mode == "picks" { self.shown = now - self.sent }
            f.accessibilityValue = String(format: "first pick shown after %.1f s, longest freeze %.1f s open, %.1f s in the background, sound took %.1f s", self.shown, self.stuck[0], self.stuck[1], f.slowest)
        }
        RunLoop.main.add(b, forMode: .common); beat = b
        let c = NWConnection(host: .ipv4(.loopback), port: NWEndpoint.Port(rawValue: Wire.port)!, using: .tcp); c.start(queue: queue); link = c; tick = 0
        // Only the first enemy pick shows until the app is in the background; the others arrive after that.
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in guard let self, !self.left else { return }; self.left = true; self.tick = 24 }
        let t = Timer(timeInterval: 0.5, repeats: true) { [weak self] _ in guard let self else { return }; let n = min(self.tick / 12, self.left ? 5 : 1); self.tick += 1; if self.sending { return }; self.sending = true; if n == 1, self.sent == 0 { self.sent = CFAbsoluteTimeGetCurrent() }; c.send(content: self.frames[n], completion: .contentProcessed { _ in DispatchQueue.main.async { self.sending = false } }) }
        RunLoop.main.add(t, forMode: .common); timer = t
    }
}
#endif
