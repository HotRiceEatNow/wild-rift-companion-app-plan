import AVKit
import UIKit

/// The small window that stays on top of the game. iOS lets apps float video, so the card is drawn as video frames.
final class Floater: UIView, AVPictureInPictureControllerDelegate, AVPictureInPictureSampleBufferPlaybackDelegate {
    private static let size = CGSize(width: 960, height: 540)
    private let screen = AVSampleBufferDisplayLayer(), champs: CGImage, runes: CGImage
    private var pip: AVPictureInPictureController?, watch: NSKeyValueObservation?, timer: Timer?, picture: CVPixelBuffer?, wants = false
    private(set) var card: Card?
    var onChange: ((Bool) -> Void)?
    var floating: Bool { pip?.isPictureInPictureActive ?? false }

    init(champs: CGImage, runes: CGImage) {
        self.champs = champs; self.runes = runes
        super.init(frame: .zero)
        backgroundColor = .black; layer.cornerRadius = 12; layer.masksToBounds = true
        screen.videoGravity = .resizeAspect; layer.addSublayer(screen)
        isAccessibilityElement = true; accessibilityIdentifier = "card"
        // The game keeps its own sound: this app plays none and mixes with whatever is playing.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        guard AVPictureInPictureController.isPictureInPictureSupported() else { return }
        let p = AVPictureInPictureController(contentSource: .init(sampleBufferDisplayLayer: screen, playbackDelegate: self))
        p.delegate = self; p.requiresLinearPlayback = true; p.canStartPictureInPictureAutomaticallyFromInline = false
        watch = p.observe(\.isPictureInPicturePossible, options: [.new]) { [weak self] p, _ in
            DispatchQueue.main.async { if self?.wants == true, p.isPictureInPicturePossible, !p.isPictureInPictureActive { p.startPictureInPicture() } }
        }
        pip = p
        let t = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.push() }
        RunLoop.main.add(t, forMode: .common); timer = t
    }
    required init?(coder: NSCoder) { fatalError() }
    override func layoutSubviews() { super.layoutSubviews(); CATransaction.begin(); CATransaction.setDisableActions(true); screen.frame = bounds; CATransaction.commit() }

    var supported: Bool { pip != nil }
    func float() {
        wants = true; pip?.canStartPictureInPictureAutomaticallyFromInline = true; push()
        if let p = pip, p.isPictureInPicturePossible, !p.isPictureInPictureActive { p.startPictureInPicture() }
    }
    func land() { wants = false; pip?.canStartPictureInPictureAutomaticallyFromInline = false; pip?.stopPictureInPicture() }

    func show(_ c: Card) {
        guard c != card else { return }
        card = c; accessibilityLabel = ([c.title, c.note] + c.items.map { "\($0.name) \($0.big) \($0.tag)" }).joined(separator: ", ")
        picture = draw(c); push()
    }

    // MARK: Video frames

    private func push() {
        guard let picture else { return }
        var format: CMVideoFormatDescription?, sample: CMSampleBuffer?
        CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: picture, formatDescriptionOut: &format)
        var time = CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()), decodeTimeStamp: .invalid)
        guard let format, CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: picture, formatDescription: format, sampleTiming: &time, sampleBufferOut: &sample) == noErr, let sample else { return }
        if let a = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: true) as? [NSMutableDictionary] { a.first?[kCMSampleAttachmentKey_DisplayImmediately as NSString] = true }
        if #available(iOS 17.0, *) {
            let r = screen.sampleBufferRenderer
            if r.status == .failed || r.requiresFlushToResumeDecoding { r.flush() }
            r.enqueue(sample)
            #if SELFTEST
            accessibilityValue = "status \(r.status.rawValue) flush \(r.requiresFlushToResumeDecoding) ready \(r.isReadyForMoreMediaData) error \(String(describing: r.error)) floating \(floating)"
            #endif
        } else {
            if screen.status == .failed || screen.requiresFlushToResumeDecoding { screen.flush() }
            screen.enqueue(sample)
        }
    }

    private func draw(_ c: Card) -> CVPixelBuffer? {
        let w = Int(Self.size.width), h = Int(Self.size.height)
        var made: CVPixelBuffer?
        CVPixelBufferCreate(nil, w, h, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any](), kCVPixelBufferCGBitmapContextCompatibilityKey as String: true] as [String: Any] as CFDictionary, &made)
        guard let b = made else { return nil }
        CVPixelBufferLockBaseAddress(b, []); defer { CVPixelBufferUnlockBaseAddress(b, []) }
        guard let g = CGContext(data: CVPixelBufferGetBaseAddress(b), width: w, height: h, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(b), space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
        g.translateBy(x: 0, y: CGFloat(h)); g.scaleBy(x: 1, y: -1)
        UIGraphicsPushContext(g); defer { UIGraphicsPopContext() }
        UIColor(red: 0.082, green: 0.075, blue: 0.098, alpha: 1).setFill(); g.fill(CGRect(origin: .zero, size: Self.size))
        text(c.title, CGRect(x: 30, y: 18, width: 900, height: 66), 52, .bold, .white, .left)
        let runeCard = c.mode == "runes", sheet = runeCard ? runes : champs, across = runeCard ? 8 : 12, cell = CGFloat(sheet.width) / CGFloat(across), col: CGFloat = 180, icon: CGFloat = 156
        for (i, x) in c.items.prefix(5).enumerated() {
            let left = 30 + CGFloat(i) * col, box = CGRect(x: left + (col - icon) / 2, y: 98, width: icon, height: icon)
            if let part = sheet.cropping(to: CGRect(x: CGFloat(x.img % across) * cell, y: CGFloat(x.img / across) * cell, width: cell, height: cell)) {
                g.saveGState(); UIBezierPath(roundedRect: box, cornerRadius: 20).addClip(); UIImage(cgImage: part).draw(in: box); g.restoreGState()
            }
            text(x.name, CGRect(x: left + 4, y: 262, width: col - 8, height: runeCard ? 96 : 46), 36, .semibold, .white, .center, lines: runeCard ? 2 : 1)
            text(x.big, CGRect(x: left, y: 306, width: col, height: 64), 54, .bold, UIColor(red: 0.56, green: 0.70, blue: 1, alpha: 1), .center)
            text(x.tag, CGRect(x: left + 4, y: 372, width: col - 8, height: 42), 32, .medium, UIColor(red: 0.45, green: 0.85, blue: 0.60, alpha: 1), .center)
        }
        text(c.note, CGRect(x: 30, y: 440, width: 900, height: 80), 42, .medium, UIColor(white: 0.80, alpha: 1), .left)
        return b
    }
    /// Draws text, smaller if it doesn't fit.
    private func text(_ s: String, _ r: CGRect, _ size: CGFloat, _ weight: UIFont.Weight, _ color: UIColor, _ align: NSTextAlignment, lines: Int = 1) {
        guard !s.isEmpty else { return }
        let p = NSMutableParagraphStyle(); p.alignment = align; p.lineBreakMode = lines > 1 ? .byWordWrapping : .byTruncatingTail
        var k = size
        while k > 18 {
            let a: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: k, weight: weight), .paragraphStyle: p, .foregroundColor: color], t = s as NSString
            let need = lines > 1 ? t.boundingRect(with: CGSize(width: r.width, height: 999), options: .usesLineFragmentOrigin, attributes: a, context: nil).size : t.size(withAttributes: a)
            let word = s.split(separator: " ").map { ($0 as NSString).size(withAttributes: a).width }.max() ?? 0
            if (lines > 1 ? need.height <= r.height && word <= r.width : need.width <= r.width) || k <= 20 { t.draw(with: r, options: .usesLineFragmentOrigin, attributes: a, context: nil); return }
            k -= 2
        }
    }

    // MARK: Floating window

    func pictureInPictureControllerDidStartPictureInPicture(_ c: AVPictureInPictureController) { onChange?(true) }
    func pictureInPictureControllerDidStopPictureInPicture(_ c: AVPictureInPictureController) { onChange?(false) }
    func pictureInPictureController(_ c: AVPictureInPictureController, failedToStartPictureInPictureWithError error: Error) { NSLog("PIP failed: %@", "\(error)"); onChange?(false) }
    func pictureInPictureController(_ c: AVPictureInPictureController, restoreUserInterfaceForPictureInPictureStopWithCompletionHandler done: @escaping (Bool) -> Void) { done(true) }
    func pictureInPictureController(_ c: AVPictureInPictureController, setPlaying playing: Bool) {}
    func pictureInPictureControllerTimeRangeForPlayback(_ c: AVPictureInPictureController) -> CMTimeRange { CMTimeRange(start: .negativeInfinity, duration: .positiveInfinity) }
    func pictureInPictureControllerIsPlaybackPaused(_ c: AVPictureInPictureController) -> Bool { false }
    func pictureInPictureController(_ c: AVPictureInPictureController, didTransitionToRenderSize size: CMVideoDimensions) { push() }
    func pictureInPictureController(_ c: AVPictureInPictureController, skipByInterval by: CMTime, completion done: @escaping () -> Void) { done() }
}
