import Foundation
import Network

/// Receives frames from the recording add-on. Listens on the loopback address only, so other devices can't reach it.
final class Inbox {
    private let queue = DispatchQueue(label: "inbox")
    private var listener: NWListener?
    private var link: NWConnection?
    var onFrame: ((Frame) -> Void)?
    var onLink: ((Bool) -> Void)?

    func start() {
        let p = NWParameters.tcp
        p.allowLocalEndpointReuse = true
        p.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: NWEndpoint.Port(rawValue: Wire.port)!)
        guard let l = try? NWListener(using: p) else { retry(); return }
        l.newConnectionHandler = { [weak self] c in self?.take(c) }
        l.stateUpdateHandler = { [weak self] s in if case .failed = s { self?.listener?.cancel(); self?.listener = nil; self?.retry() } }
        listener = l; l.start(queue: queue)
    }
    private func retry() { queue.asyncAfter(deadline: .now() + 2) { [weak self] in if self?.listener == nil { self?.start() } } }

    private func take(_ c: NWConnection) {
        link?.cancel(); link = c
        c.stateUpdateHandler = { [weak self, weak c] s in
            guard let self, let c, c === self.link else { return }
            switch s { case .ready: self.onLink?(true); case .failed, .cancelled: self.link = nil; self.onLink?(false); default: break }
        }
        c.start(queue: queue); header(c)
    }
    private func drop(_ c: NWConnection) { if c === link { link = nil; onLink?(false) }; c.cancel() }
    private func header(_ c: NWConnection) {
        c.receive(minimumIncompleteLength: Wire.head, maximumLength: Wire.head) { [weak self] d, _, _, e in
            guard let self else { return }
            guard e == nil, let d, let (w, h) = Wire.size(d) else { self.drop(c); return }
            c.receive(minimumIncompleteLength: w * h * 3, maximumLength: w * h * 3) { d, _, _, e in
                guard e == nil, let d, d.count == w * h * 3 else { self.drop(c); return }
                self.onFrame?(Frame(width: w, height: h, rgb: [UInt8](d))); self.header(c)
            }
        }
    }
}
