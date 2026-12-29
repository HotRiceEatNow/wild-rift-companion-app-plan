import Foundation
import JavaScriptCore

struct Card: Codable, Equatable {
    struct Item: Codable, Equatable { var img: Int, name: String, big: String, tag: String }
    var mode: String, title: String, note: String, items: [Item]
}

/// Runs the page's own scoring code, so the floating window and the page always agree.
final class Brain {
    struct Champion: Decodable { let id: String, name: String, img: Int }
    private struct Reply: Decodable { var changed: Bool?, over: Bool?, card: Card }
    private let js = JSContext()!
    let ids: [String]                                    // in the order of the icon sheet
    private let names: [String: String]
    private(set) var problem: String?

    init?(site: URL) {
        func text(_ f: String) -> String? { try? String(contentsOf: site.appendingPathComponent(f), encoding: .utf8) }
        guard let engine = text("engine.js"), let live = text("live.js"), let champs = text("champions.json"), let runes = text("runes.json"),
              let list = try? JSONDecoder().decode([Champion].self, from: Data(champs.utf8)) else { return nil }
        ids = list.sorted { $0.img < $1.img }.map(\.id)
        names = Dictionary(uniqueKeysWithValues: list.map { ($0.id, $0.name) })
        js.exceptionHandler = { [weak self] _, e in self?.problem = e?.toString() }
        js.evaluateScript(engine); js.evaluateScript(live)
        call("setup", [champs, runes, text("counters.json") ?? "[]"])
        guard problem == nil, ids.count == (list.map(\.img).max() ?? -1) + 1 else { return nil }
    }

    /// Calls a function in live.js with JSON arguments and returns its JSON answer.
    @discardableResult private func call(_ f: String, _ args: [String]) -> String? {
        for (i, a) in args.enumerated() { js.setObject(a, forKeyedSubscript: "arg\(i)" as NSString) }
        let v = js.evaluateScript("JSON.stringify(Live.\(f)(\(args.indices.map { "JSON.parse(arg\($0))" }.joined(separator: ","))) ?? null)")
        return v?.isString == true ? v?.toString() : nil
    }
    private func reply(_ s: String?) -> Reply? { s.flatMap { try? JSONDecoder().decode(Reply.self, from: Data($0.utf8)) } }
    private func side(_ h: [Reader.Hit]) -> [[String: Any]] { h.map { ["id": $0.id, "y": $0.y] } }

    func see(_ look: Reader.Look, now: Date = Date()) -> (changed: Bool, over: Bool, card: Card)? {
        guard let d = try? JSONSerialization.data(withJSONObject: ["left": side(look.left), "right": side(look.right)]),
              let r = reply(call("see", [String(decoding: d, as: UTF8.self), String(Int(now.timeIntervalSince1970 * 1000))])) else { return nil }
        return (r.changed ?? false, r.over ?? false, r.card)
    }
    func edit(_ page: String) -> Card? { reply(call("edit", [page]))?.card }
    func flip(_ on: Bool) { call("flip", [on ? "true" : "false"]) }
    func reset() { js.evaluateScript("Live.reset()") }
    var card: Card? { call("card", []).flatMap { try? JSONDecoder().decode(Card.self, from: Data($0.utf8)) } }
    var draft: String { call("draft", []) ?? "null" }
    func name(_ id: String) -> String { names[id] ?? id }
}
