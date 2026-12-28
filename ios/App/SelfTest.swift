#if SELFTEST
import Foundation
import Network
import UIKit

/// Test builds only: plays saved draft screens through the same path the recording add-on uses.
final class SelfTest {
    static let shared: SelfTest? = ProcessInfo.processInfo.environment["SCENES"].map { SelfTest(URL(fileURLWithPath: $0)) }
    private let frames: [Data], queue = DispatchQueue(label: "selftest"); private var link: NWConnection?, tick = 0, timer: Timer?, left = false
    private init(_ dir: URL) { frames = (0..<6).compactMap { UIImage(contentsOfFile: dir.appendingPathComponent("step\($0).jpg").path)?.cgImage.flatMap { Frame($0, longSide: Frame.longSide) }.map(Wire.pack) } }
    func start() {
        let c = NWConnection(host: .ipv4(.loopback), port: NWEndpoint.Port(rawValue: Wire.port)!, using: .tcp); c.start(queue: queue); link = c; tick = 0
        // Only the first enemy pick shows until the app is in the background; the others arrive after that.
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in guard let self, !self.left else { return }; self.left = true; self.tick = 24 }
        let t = Timer(timeInterval: 0.5, repeats: true) { [weak self] _ in guard let self else { return }; let n = min(self.tick / 12, self.left ? 5 : 1); self.tick += 1; c.send(content: self.frames[n], completion: .contentProcessed { _ in }) }
        RunLoop.main.add(t, forMode: .common); timer = t
    }
}
#endif
