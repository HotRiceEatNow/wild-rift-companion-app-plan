#if SELFTEST
import AVKit
import Foundation
import Network
import UIKit

/// Test builds only: plays saved draft screens through the same path the recording add-on uses.
final class SelfTest {
    static let shared: SelfTest? = ProcessInfo.processInfo.environment["SCENES"].map { SelfTest(URL(fileURLWithPath: $0)) }
    private let frames: [Data], queue = DispatchQueue(label: "selftest"); private var link: NWConnection?, tick = 0, timer: Timer?, left = false
    private init(_ dir: URL) { frames = (0..<6).compactMap { UIImage(contentsOfFile: dir.appendingPathComponent("step\($0).jpg").path)?.cgImage.flatMap { Frame($0, longSide: Frame.longSide) }.map(Wire.pack) } }
    /// Plain orange in a floating window, made in different ways, to tell this app's faults from the simulator's.
    static let plain = ProcessInfo.processInfo.environment["PLAIN"] != nil
    private var player: AVPlayer?, pip: AVPictureInPictureController?, watch: NSKeyValueObservation?, idle = Idle(), paint: Timer?
    func startPlain(in view: UIView) {
        let kind = ProcessInfo.processInfo.environment["PLAIN"]!, box = CGRect(x: 12, y: 200, width: 240, height: 135)
        if kind == "player" {
            let p = AVPlayer(url: URL(fileURLWithPath: ProcessInfo.processInfo.environment["SCENES"]!).appendingPathComponent("plain.mp4")), l = AVPlayerLayer(player: p)
            l.frame = box; view.layer.addSublayer(l); p.play(); player = p; pip = AVPictureInPictureController(playerLayer: l)
        } else if kind == "call" {
            let from = UIView(frame: box), c = AVPictureInPictureVideoCallViewController(); from.backgroundColor = .gray; view.addSubview(from)
            c.preferredContentSize = CGSize(width: 640, height: 360); c.view.backgroundColor = UIColor(red: 1, green: 0.65, blue: 0, alpha: 1)
            pip = AVPictureInPictureController(contentSource: .init(activeVideoCallSourceView: from, contentViewController: c))
        } else {
            let l = AVSampleBufferDisplayLayer(), clock = CMClockGetHostTimeClock(); l.frame = box; view.layer.addSublayer(l)
            if kind == "timebase" { var t: CMTimebase?; CMTimebaseCreateWithSourceClock(allocator: nil, sourceClock: clock, timebaseOut: &t); CMTimebaseSetTime(t!, time: CMClockGetTime(clock)); CMTimebaseSetRate(t!, rate: 1); l.controlTimebase = t }
            let t = Timer(timeInterval: 0.1, repeats: true) { _ in
                var b: CVPixelBuffer?; CVPixelBufferCreate(nil, 640, 360, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()] as CFDictionary, &b); let q = b!
                CVPixelBufferLockBaseAddress(q, []); var orange: UInt32 = 0xFFFF_A500; memset_pattern4(CVPixelBufferGetBaseAddress(q)!, &orange, CVPixelBufferGetDataSize(q)); CVPixelBufferUnlockBaseAddress(q, [])
                var f: CMVideoFormatDescription?, m: CMSampleBuffer?; CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: q, formatDescriptionOut: &f)
                var time = CMSampleTimingInfo(duration: CMTime(value: 1, timescale: 10), presentationTimeStamp: CMClockGetTime(clock), decodeTimeStamp: .invalid)
                CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: q, formatDescription: f!, sampleTiming: &time, sampleBufferOut: &m)
                if kind == "buffer", let a = CMSampleBufferGetSampleAttachmentsArray(m!, createIfNecessary: true) as? [NSMutableDictionary] { a.first?[kCMSampleAttachmentKey_DisplayImmediately as NSString] = true }
                if l.status == .failed { l.flush() }; l.enqueue(m!)
            }
            RunLoop.main.add(t, forMode: .common); paint = t; pip = AVPictureInPictureController(contentSource: .init(sampleBufferDisplayLayer: l, playbackDelegate: idle))
        }
        watch = pip?.observe(\.isPictureInPicturePossible, options: [.initial, .new]) { c, _ in DispatchQueue.main.async { if c.isPictureInPicturePossible, !c.isPictureInPictureActive { c.startPictureInPicture() } } }
    }
    final class Idle: NSObject, AVPictureInPictureSampleBufferPlaybackDelegate {
        func pictureInPictureController(_ c: AVPictureInPictureController, setPlaying playing: Bool) {}
        func pictureInPictureControllerTimeRangeForPlayback(_ c: AVPictureInPictureController) -> CMTimeRange { CMTimeRange(start: .negativeInfinity, duration: .positiveInfinity) }
        func pictureInPictureControllerIsPlaybackPaused(_ c: AVPictureInPictureController) -> Bool { false }
        func pictureInPictureController(_ c: AVPictureInPictureController, didTransitionToRenderSize size: CMVideoDimensions) {}
        func pictureInPictureController(_ c: AVPictureInPictureController, skipByInterval by: CMTime, completion done: @escaping () -> Void) { done() }
    }
    func start() {
        let c = NWConnection(host: .ipv4(.loopback), port: NWEndpoint.Port(rawValue: Wire.port)!, using: .tcp); c.start(queue: queue); link = c; tick = 0
        // Only the first enemy pick shows until the app is in the background; the others arrive after that.
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in guard let self, !self.left else { return }; self.left = true; self.tick = 24 }
        let t = Timer(timeInterval: 0.5, repeats: true) { [weak self] _ in guard let self else { return }; let n = min(self.tick / 12, self.left ? 5 : 1); self.tick += 1; c.send(content: self.frames[n], completion: .contentProcessed { _ in }) }
        RunLoop.main.add(t, forMode: .common); timer = t
    }
}
#endif
