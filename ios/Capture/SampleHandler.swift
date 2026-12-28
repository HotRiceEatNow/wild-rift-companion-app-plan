import CoreMedia
import ImageIO
import Network
import ReplayKit

/// Screen recording add-on, used before iOS 27. It shrinks two frames a second and passes them to the app.
/// iOS stops add-ons that use more than about 50 MB, so all the reading happens in the app.
final class SampleHandler: RPBroadcastSampleHandler {
    private let queue = DispatchQueue(label: "send")
    private var link: NWConnection?
    private var ready = false, busy = false, next = CFAbsoluteTimeGetCurrent()

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) { queue.async { self.connect() } }
    override func broadcastFinished() { queue.async { self.link?.cancel(); self.link = nil } }

    private func connect() {
        ready = false; busy = false
        let c = NWConnection(host: .ipv4(.loopback), port: NWEndpoint.Port(rawValue: Wire.port)!, using: .tcp)
        c.stateUpdateHandler = { [weak self, weak c] state in
            guard let self, let c, c === self.link else { return }
            switch state {
            case .ready: self.ready = true
            case .failed, .waiting: self.link = nil; c.cancel(); self.queue.asyncAfter(deadline: .now() + 2) { if self.link == nil { self.connect() } }
            default: break
            }
        }
        link = c; c.start(queue: queue)
    }

    override func processSampleBuffer(_ sample: CMSampleBuffer, with type: RPSampleBufferType) {
        guard type == .video, CFAbsoluteTimeGetCurrent() >= next, let image = CMSampleBufferGetImageBuffer(sample) else { return }
        next = CFAbsoluteTimeGetCurrent() + 0.5
        guard queue.sync(execute: { ready && !busy }) else { return }
        let raw = (CMGetAttachment(sample, key: RPVideoSampleOrientationKey as CFString, attachmentModeOut: nil) as? NSNumber)?.uint32Value ?? 1
        guard let f = Frame(image, CGImagePropertyOrientation(rawValue: raw) ?? .up) else { return }
        let data = Wire.pack(f)
        queue.async {
            guard self.ready, let c = self.link else { return }
            self.busy = true
            c.send(content: data, completion: .contentProcessed { [weak self] error in
                guard let self else { return }
                self.busy = false
                if error != nil { self.link = nil; c.cancel(); self.connect() }
            })
        }
    }
}
