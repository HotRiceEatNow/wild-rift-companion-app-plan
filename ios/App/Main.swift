import PhotosUI
import ReplayKit
import UIKit
import WebKit

@main final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ a: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: nil, sessionRole: s.role); c.delegateClass = SceneDelegate.self; return c
    }
}
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let s = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: s); w.rootViewController = MainController(); w.makeKeyAndVisible(); window = w
    }
}

/// The app's one screen: the card that will float over the game, a start button, and the draft page below.
final class MainController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, PHPickerViewControllerDelegate {
    private let saved = UserDefaults.standard, work = DispatchQueue(label: "read", qos: .userInitiated), inbox = Inbox()
    private var brain: Brain!, reader: Reader!, icons: Frame!, floater: Floater!, web: WKWebView!
    private let start = UIButton(type: .system), more = UIButton(type: .system), status = UILabel()
    private var busy = false, frames = 0, quiet = 0, last = Date.distantPast, lastSave = Date.distantPast, watch: Timer?
    private lazy var grab: Grab? = Grab.make()                // iOS 27 and later read the screen without the add-on

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        func sheet(_ f: String) -> CGImage? { UIImage(contentsOfFile: Site.folder.appendingPathComponent(f).path)?.cgImage }
        guard let b = Brain(site: Site.folder), let c = sheet("champions.webp"), let r = sheet("runes.webp"), let f = Frame(c) else {
            let l = UILabel(frame: view.bounds.insetBy(dx: 24, dy: 0)); l.autoresizingMask = [.flexibleWidth, .flexibleHeight]; l.numberOfLines = 0; l.textAlignment = .center
            l.text = "The champion data is missing from this copy of the app. Install it again."; view.addSubview(l); return
        }
        brain = b; icons = f; reader = Reader(ids: b.ids, icons: f); floater = Floater(champs: c, runes: r)
        brain.flip(saved.bool(forKey: "flip"))
        build()
        if let card = brain.card { floater.show(card) }
        floater.onChange = { [weak self] _ in self?.refresh() }
        inbox.onFrame = { [weak self] f in self?.take(f) }
        inbox.start()
        grab?.onFrame = { [weak self] f in self?.take(f) }
        grab?.onEnd = { [weak self] why in DispatchQueue.main.async { self?.floater.land(); self?.last = .distantPast; self?.refresh(); if let why { self?.say("Couldn’t read the screen", why) } } }
        watch = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.refresh() }
        refresh()
    }

    private func build() {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(Site(), forURLScheme: Site.scheme)
        c.userContentController.add(self, name: "draft")
        if let docs = saved.string(forKey: "docs") { c.userContentController.addUserScript(WKUserScript(source: "window.appSaved = \(docs)", injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        web = WKWebView(frame: .zero, configuration: c); web.navigationDelegate = self; web.isOpaque = false; web.backgroundColor = .systemBackground
        web.load(URLRequest(url: Site.start))

        var s = UIButton.Configuration.filled(); s.title = "Start reading"; s.buttonSize = .large; s.baseBackgroundColor = UIColor(red: 0.11, green: 0.29, blue: 0.80, alpha: 1); s.baseForegroundColor = .white
        start.configuration = s; start.accessibilityIdentifier = "start"
        start.addAction(UIAction { [weak self] _ in self?.toggle() }, for: .touchUpInside)
        var m = UIButton.Configuration.gray(); m.image = UIImage(systemName: "ellipsis"); m.buttonSize = .large
        more.configuration = m; more.showsMenuAsPrimaryAction = true; more.accessibilityLabel = "More"; more.menu = UIMenu(children: [UIDeferredMenuElement.uncached { [weak self] done in done(self?.options() ?? []) }])
        status.font = .preferredFont(forTextStyle: .footnote); status.adjustsFontForContentSizeCategory = true; status.numberOfLines = 0; status.textColor = .secondaryLabel; status.accessibilityIdentifier = "status"

        let buttons = UIStackView(arrangedSubviews: [start, more]); buttons.spacing = 8
        more.setContentHuggingPriority(.required, for: .horizontal); more.setContentCompressionResistancePriority(.required, for: .horizontal)
        let side = UIStackView(arrangedSubviews: [buttons, status]); side.axis = .vertical; side.spacing = 8
        let line = UIView(); line.backgroundColor = .separator
        for v in [side, floater!, line, web!] as [UIView] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
        let g = view.safeAreaLayoutGuide, wide = floater.widthAnchor.constraint(equalToConstant: 300), share = floater.widthAnchor.constraint(lessThanOrEqualTo: g.widthAnchor, multiplier: 0.46)
        wide.priority = .defaultHigh
        // The floating window opens at the top right, so the card sits there and the buttons stay clear of it.
        NSLayoutConstraint.activate([
            floater.topAnchor.constraint(equalTo: g.topAnchor, constant: 8), floater.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -12), wide, share,
            floater.heightAnchor.constraint(equalTo: floater.widthAnchor, multiplier: 9.0 / 16),
            side.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 12), side.trailingAnchor.constraint(equalTo: floater.leadingAnchor, constant: -12), side.topAnchor.constraint(equalTo: floater.topAnchor),
            line.topAnchor.constraint(greaterThanOrEqualTo: floater.bottomAnchor, constant: 8), line.topAnchor.constraint(greaterThanOrEqualTo: side.bottomAnchor, constant: 8),
            line.heightAnchor.constraint(equalToConstant: 0.5), line.leadingAnchor.constraint(equalTo: view.leadingAnchor), line.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.topAnchor.constraint(equalTo: line.bottomAnchor), web.leadingAnchor.constraint(equalTo: g.leadingAnchor), web.trailingAnchor.constraint(equalTo: g.trailingAnchor), web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        let snug = line.topAnchor.constraint(equalTo: floater.bottomAnchor, constant: 8); snug.priority = .defaultLow; snug.isActive = true
    }

    // MARK: Start and stop

    private var reading: Bool { Date().timeIntervalSince(last) < 5 }
    private var action = "" { didSet { if action != oldValue { start.configuration?.title = action } } }
    private func refresh() {
        action = reading ? "Stop" : "Start reading"
        let n = (try? JSONSerialization.jsonObject(with: Data(brain.draft.utf8)) as? [String: Any]).map { d in ((d["enemy"] as? [Any])?.count ?? 0) + ((d["ally"] as? [Any])?.count ?? 0) + (d["me"] is String ? 1 : 0) } ?? 0
        if !floater.supported { status.text = "This device can’t show a floating window, so keep this app open to see suggestions." }
        else if !reading { status.text = "Choose your lane below, tap Start, then open Wild Rift." }
        else { status.text = (n > 0 ? "Reading: \(n) of 10 picks." : "Reading. No picks on screen yet.") + (floater.floating ? "" : " The floating window is closed.") }
    }
    private func toggle() {
        #if SELFTEST
        if let f = SelfTest.shared { floater.float(awake: ProcessInfo.processInfo.environment["SOUND"] != nil); f.start(floater); return }
        #endif
        let stop = reading, direct = grab != nil && !saved.bool(forKey: "addon")
        if stop { floater.land() } else { floater.float(awake: !direct) }
        if direct, let grab { stop ? grab.stop() : grab.start(from: self) } else { broadcast() }
    }
    /// Opens the system's screen recording sheet with this app's add-on already chosen.
    private func broadcast() {
        let picker = RPSystemBroadcastPickerView(frame: CGRect(x: 0, y: 0, width: 44, height: 44)); picker.showsMicrophoneButton = false
        if let dir = Bundle.main.builtInPlugInsURL, let add = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil).first(where: { $0.pathExtension == "appex" }) { picker.preferredExtension = Bundle(url: add)?.bundleIdentifier }
        for case let b as UIButton in picker.subviews { b.sendActions(for: .touchUpInside) }
    }

    // MARK: Reading

    private let gate = NSLock(); private var waiting = false
    /// Called for every frame, from any thread. Frames that arrive while one is being read are skipped.
    private func take(_ f: Frame) {
        // A frame is about 2 MB, so never let them queue up while the app is held up.
        gate.lock(); let full = waiting; waiting = true; gate.unlock()
        if full { return }
        DispatchQueue.main.async { [self] in
            gate.lock(); waiting = false; gate.unlock()
            last = Date(); frames += 1
            if saved.bool(forKey: "keep"), last.timeIntervalSince(lastSave) > 4 { lastSave = last; save(f) }
            // With nothing to read, such as during a match, look every four seconds instead of twice a second.
            guard !busy, quiet < 40 || frames % 8 == 0 else { return }
            busy = true
            let r = reader!
            work.async { let look = r.look(f); DispatchQueue.main.async { self.busy = false; self.quiet = look.count > 0 ? 0 : self.quiet + 1; self.use(look) } }
        }
    }
    private func use(_ look: Reader.Look) {
        guard let r = brain.see(look) else { return }
        floater.show(r.card)
        if r.changed { web.evaluateJavaScript("liveDraft(\(brain.draft))"); refresh() }
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let s = m.body as? String, let d = try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? [String: Any] else { return }
        if let docs = d["docs"], let x = try? JSONSerialization.data(withJSONObject: docs) { saved.set(String(decoding: x, as: UTF8.self), forKey: "docs") }
        if let card = brain.edit(s) { floater.show(card) }
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        // The page may still be loading its data, so hand the draft over again shortly after.
        for t in [0.5, 2.0] { DispatchQueue.main.asyncAfter(deadline: .now() + t) { [weak self] in guard let self, self.reading else { return }; self.web.evaluateJavaScript("liveDraft(\(self.brain.draft))") } }
    }

    // MARK: More menu

    private var folder: URL { FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Screens") }
    private var pictures: [URL] { ((try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []).sorted { $0.lastPathComponent < $1.lastPathComponent } }
    private func options() -> [UIMenuElement] {
        let flip = UIAction(title: "Enemy team is on the left", state: saved.bool(forKey: "flip") ? .on : .off) { [weak self] _ in guard let self else { return }; let v = !self.saved.bool(forKey: "flip"); self.saved.set(v, forKey: "flip"); self.brain.flip(v) }
        let shot = UIAction(title: "Read a screenshot", image: UIImage(systemName: "photo")) { [weak self] _ in
            var c = PHPickerConfiguration(); c.filter = .images; let p = PHPickerViewController(configuration: c); p.delegate = self; self?.present(p, animated: true)
        }
        let keep = UIAction(title: "Save screens while reading", subtitle: "Kept on this device, to fix wrong picks", state: saved.bool(forKey: "keep") ? .on : .off) { [weak self] _ in guard let self else { return }; self.saved.set(!self.saved.bool(forKey: "keep"), forKey: "keep") }
        let all = pictures
        let send = UIAction(title: "Share \(all.count) saved screens", image: UIImage(systemName: "square.and.arrow.up"), attributes: all.isEmpty ? .hidden : []) { [weak self] _ in
            guard let self else { return }; let v = UIActivityViewController(activityItems: all, applicationActivities: nil); v.popoverPresentationController?.sourceView = self.more; self.present(v, animated: true)
        }
        let clear = UIAction(title: "Delete saved screens", image: UIImage(systemName: "trash"), attributes: all.isEmpty ? .hidden : .destructive) { [weak self] _ in guard let self else { return }; try? FileManager.default.removeItem(at: self.folder) }
        // A way out if reading inside the app doesn't work on this version of iOS.
        let addon = UIAction(title: "Use the older recording method", subtitle: "Try this if Start does nothing", attributes: grab == nil ? .hidden : [], state: saved.bool(forKey: "addon") ? .on : .off) { [weak self] _ in guard let self else { return }; self.saved.set(!self.saved.bool(forKey: "addon"), forKey: "addon") }
        return [shot, flip, addon, UIMenu(options: .displayInline, children: [keep, send, clear])]
    }
    private func save(_ f: Frame) {
        let dir = folder, old = pictures.dropLast(59)
        work.async { try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true); for u in old { try? FileManager.default.removeItem(at: u) }; try? f.jpeg?.write(to: dir.appendingPathComponent("\(Int(Date().timeIntervalSince1970)).jpg")) }
    }

    func picker(_ p: PHPickerViewController, didFinishPicking r: [PHPickerResult]) {
        p.dismiss(animated: true)
        guard let item = r.first?.itemProvider, item.canLoadObject(ofClass: UIImage.self) else { return }
        item.loadObject(ofClass: UIImage.self) { [self] o, _ in
            guard let i = (o as? UIImage)?.cgImage, let f = Frame(i, longSide: Frame.longSide) else { DispatchQueue.main.async { self.say("Couldn’t open that picture", "Choose another screenshot.") }; return }
            work.async { let look = self.study(f); DispatchQueue.main.async { self.report(look) } }
        }
    }
    /// A still picture gets several looks, each at slightly different positions.
    func study(_ f: Frame) -> Reader.Look {
        let r = Reader(ids: brain.ids, icons: icons); var best = Reader.Look()
        for _ in 0..<7 { let l = r.look(f); if l.count > best.count { best = l } }
        return best
    }
    private func report(_ look: Reader.Look) {
        brain.reset(); use(look); use(look)
        let l = look.left.map { brain.name($0.id) }.joined(separator: ", "), r = look.right.map { brain.name($0.id) }.joined(separator: ", ")
        say(look.count == 0 ? "No champions found" : "Found \(look.count) champions", look.count == 0 ? "Use a full screenshot of champion select. If it was one, send it to Claude so the reader can be fixed." : "Left: \(l.isEmpty ? "none" : l)\nRight: \(r.isEmpty ? "none" : r)")
    }
    private func say(_ t: String, _ m: String) { let a = UIAlertController(title: t, message: m, preferredStyle: .alert); a.addAction(UIAlertAction(title: "OK", style: .default)); present(a, animated: true) }
}
