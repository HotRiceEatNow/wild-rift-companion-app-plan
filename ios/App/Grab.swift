import ImageIO
import UIKit
#if canImport(ScreenCaptureKit)            // missing from the simulator
import ScreenCaptureKit
#endif

/// Reads the screen from inside the app. Needs iOS 27; before that the recording add-on does it.
class Grab: NSObject {
    var onFrame: ((Frame) -> Void)?
    var onEnd: ((String?) -> Void)?            // called when reading stops, with a reason if it wasn't on purpose
    func start(from: UIViewController) {}
    func stop() {}
    static func make() -> Grab? {
        #if canImport(ScreenCaptureKit)
        if #available(iOS 27.0, *) { return ScreenGrab() }
        #endif
        return nil
    }
}

#if canImport(ScreenCaptureKit)
@available(iOS 27.0, *)
final class ScreenGrab: Grab, SCContentSharingPickerObserver, SCStreamOutput, SCStreamDelegate {
    private var stream: SCStream?, next = CFAbsoluteTimeGetCurrent(), unread = 0
    private let queue = DispatchQueue(label: "grab")

    override func start(from: UIViewController) {
        let p = SCContentSharingPicker.shared
        p.remove(self); p.add(self); p.isActive = true
        p.present(using: .display)
    }
    override func stop() {
        let s = stream; stream = nil
        s?.stopCapture { [weak self] _ in self?.onEnd?(nil) }
        if s == nil { onEnd?(nil) }
    }

    func contentSharingPicker(_ picker: SCContentSharingPicker, didCancelFor stream: SCStream?) { onEnd?(nil) }
    func contentSharingPickerStartDidFailWithError(_ error: Error) { onEnd?(error.localizedDescription) }
    func contentSharingPicker(_ picker: SCContentSharingPicker, didUpdateWith filter: SCContentFilter, for old: SCStream?) {
        DispatchQueue.main.async { [self] in
            let c = SCStreamConfiguration(), size = UIScreen.main.nativeBounds.size
            c.width = Int(size.width); c.height = Int(size.height); c.capturesAudio = false; c.captureDynamicRange = .SDR
            stream?.stopCapture { _ in }
            let s = SCStream(filter: filter, configuration: c, delegate: self)
            do { try s.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue) } catch { onEnd?(error.localizedDescription); return }
            stream = s; unread = 0
            s.startCapture { [weak self] e in if let e { self?.stream = nil; self?.onEnd?(e.localizedDescription) } }
        }
    }
    func stream(_ s: SCStream, didStopWithError error: Error) {
        guard s === stream else { return }
        stream = nil; onEnd?((error as NSError).code == SCStreamError.userStopped.rawValue ? nil : error.localizedDescription)
    }

    func stream(_ s: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen, CFAbsoluteTimeGetCurrent() >= next, let image = sample.imageBuffer else { return }
        next = CFAbsoluteTimeGetCurrent() + 0.5
        let info = (CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first ?? [:]
        let turn = (info[.videoOrientation] as? NSNumber).flatMap { CGImagePropertyOrientation(rawValue: $0.uint32Value) } ?? .up
        let scale = (info[.scaleFactor] as? NSNumber)?.doubleValue ?? 1
        let part = (info[.contentRect] as? NSDictionary).flatMap { CGRect(dictionaryRepresentation: $0 as CFDictionary) }?.applying(CGAffineTransform(scaleX: scale, y: scale))
        if let f = Frame(image, turn, content: part) { unread = 0; onFrame?(f); return }
        unread += 1
        if unread == 20 { NSLog("Unreadable screen format %u", CVPixelBufferGetPixelFormatType(image)) }
    }
}
#endif
