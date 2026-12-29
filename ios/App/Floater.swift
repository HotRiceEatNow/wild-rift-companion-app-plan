import AVKit
import UIKit

/// The small window that stays on top of the game. iOS lets apps float a video call, so the card is shown as one.
/// Floating it as video frames works too, but on the iOS 26 simulator that window stays black.
final class Floater: UIView, AVPictureInPictureControllerDelegate {
    private static let size = CGSize(width: 960, height: 540)
    private let here = UIImageView(), there = UIImageView(), page = AVPictureInPictureVideoCallViewController(), champs: CGImage, runes: CGImage
    private var pip: AVPictureInPictureController?, watch: NSKeyValueObservation?, wants = false
    private let sound = DispatchQueue(label: "sound"); private var silence: AVAudioPlayer?, beat: DispatchSourceTimer?      // only used on that queue
    private(set) var card: Card?
    var onChange: ((Bool) -> Void)?
    var floating: Bool { pip?.isPictureInPictureActive ?? false }

    init(champs: CGImage, runes: CGImage) {
        self.champs = champs; self.runes = runes
        super.init(frame: .zero)
        backgroundColor = .black; layer.cornerRadius = 12; layer.masksToBounds = true
        page.preferredContentSize = Self.size; page.view.backgroundColor = UIColor(red: 0.082, green: 0.075, blue: 0.098, alpha: 1)
        for (v, into) in [(here, self), (there, page.view!)] as [(UIImageView, UIView)] { v.contentMode = .scaleAspectFit; v.frame = into.bounds; v.autoresizingMask = [.flexibleWidth, .flexibleHeight]; into.addSubview(v) }
        isAccessibilityElement = true; accessibilityIdentifier = "card"
        guard AVPictureInPictureController.isPictureInPictureSupported() else { return }
        let p = AVPictureInPictureController(contentSource: .init(activeVideoCallSourceView: self, contentViewController: page))
        p.delegate = self; p.canStartPictureInPictureAutomaticallyFromInline = false
        watch = p.observe(\.isPictureInPicturePossible, options: [.new]) { [weak self] p, _ in
            DispatchQueue.main.async { if self?.wants == true, p.isPictureInPicturePossible, !p.isPictureInPictureActive { p.startPictureInPicture() } }
        }
        pip = p
    }
    required init?(coder: NSCoder) { fatalError() }

    var supported: Bool { pip != nil }
    /// `awake`: also play silence so that iOS doesn't pause the app. Reading the screen directly has its own background mode and doesn't need it.
    func float(awake: Bool) {
        wants = true; if awake { keepAwake(true) }; pip?.canStartPictureInPictureAutomaticallyFromInline = true
        if let p = pip, p.isPictureInPicturePossible, !p.isPictureInPictureActive { p.startPictureInPicture() }
    }
    func land() { wants = false; keepAwake(false); pip?.canStartPictureInPictureAutomaticallyFromInline = false; pip?.stopPictureInPicture() }

    func show(_ c: Card) {
        guard c != card else { return }
        card = c; accessibilityLabel = ([c.title, c.note] + c.items.map { "\($0.name) \($0.big) \($0.tag)" }).joined(separator: ", ")
        let i = draw(c); here.image = i; there.image = i
    }

    /// iOS pauses apps you leave unless they play sound, so this plays silence, mixed with the game's own sound.
    /// The sound system can take a while to answer, so it is never asked from the main thread.
    private func keepAwake(_ on: Bool) {
        sound.async { [self] in
            beat?.cancel(); beat = nil
            guard on else { silence?.stop(); try? AVAudioSession.sharedInstance().setActive(false); return }
            // A phone call or an alarm stops it, so check now and then.
            let t = DispatchSource.makeTimerSource(queue: sound); t.schedule(deadline: .now(), repeating: 2); t.setEventHandler { [weak self] in self?.play() }; t.resume(); beat = t
        }
    }
    private func play() {
        if silence?.isPlaying == true { return }
        let t = CFAbsoluteTimeGetCurrent(), s = AVAudioSession.sharedInstance()
        if silence == nil { silence = try? AVAudioPlayer(data: Self.quiet); silence?.numberOfLoops = -1 }
        try? s.setCategory(.playback, mode: .default, options: [.mixWithOthers]); try? s.setActive(true); silence?.play()
        slowest = max(slowest, CFAbsoluteTimeGetCurrent() - t)
    }
    /// The longest the sound system took to answer, for the tests.
    private(set) var slowest = 0.0
    /// One second of silence as a WAV file.
    private static let quiet: Data = {
        let n = 16000; var d = Data("RIFF".utf8)
        func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
        put(UInt32(36 + n)); d.append(Data("WAVEfmt ".utf8)); put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(8000)); put(UInt32(16000)); put(UInt16(2)); put(UInt16(16)); d.append(Data("data".utf8)); put(UInt32(n)); d.append(Data(count: n))
        return d
    }()

    // MARK: The picture

    private func draw(_ c: Card) -> UIImage {
        let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
        return UIGraphicsImageRenderer(size: Self.size, format: f).image { self.paint(c, $0.cgContext) }
    }
    private func paint(_ c: Card, _ g: CGContext) {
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
}
