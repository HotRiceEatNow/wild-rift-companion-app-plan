import Accelerate
import UIKit

/// How often to look: at every frame while picks come in, and less often once there has been nothing to read for 40 looks.
struct Pace {
    var quiet = 0
    private var skipped = 0
    /// Frames come twice a second. That makes it every 2 seconds before a draft, so the first pick isn't late, and every 4 during a match.
    mutating func due(match: Bool) -> Bool {
        skipped += 1
        guard quiet < 40 || skipped >= (match ? 8 : 4) else { return false }
        skipped = 0; return true
    }
}

/// Finds champion portraits down the left and right edges of the screen, without knowing the exact layout.
/// 1. Slide a small window over both edges at ten sizes and keep places that look like some champion.
/// 2. Compare the fine detail of each place with every champion's icon.
/// 3. Keep the ones that line up in a column at the same size, then scan that column closely.
final class Reader {
    struct Hit { var id: String, score: Float, x: Double, y: Double, s: Double }    // positions in screen heights
    struct Look { var left: [Hit] = [], right: [Hit] = []; var count: Int { left.count + right.count } }
    private struct Guess { var score: Float, id: Int, x: Double, y: Double, s: Double }

    let ids: [String]
    private let n = 16, v = 32, edge = 0.30
    private let coarseRows: [(y: Int, x: Int, n: Int)], fineRows: [(y: Int, x: Int, n: Int)]
    private let coarseDim: Int, fineDim: Int
    private var coarseT: [Float] = [], fineT: [Float] = []
    private var turn = 0, misses = 0, looks = 0
    private var columns: (left: (x: Double, s: Double)?, right: (x: Double, s: Double)?) = (nil, nil)

    /// `icons` is the sheet of champion icons, 12 to a row, in the same order as `ids`.
    init(ids: [String], icons: Frame) {
        self.ids = ids
        func disc(_ n: Int, _ r: Double) -> [(y: Int, x: Int, n: Int)] {
            let c = Double(n - 1) / 2
            return (0..<n).compactMap { y in
                let xs = (0..<n).filter { pow(Double($0) - c, 2) + pow(Double(y) - c, 2) <= pow(Double(n) * r, 2) }
                return xs.isEmpty ? nil : (y, xs.first!, xs.count)
            }
        }
        coarseRows = disc(16, 0.42); fineRows = disc(32, 0.40)
        coarseDim = coarseRows.reduce(0) { $0 + $1.n } * 3; fineDim = fineRows.reduce(0) { $0 + $1.n } * 3
        let table = Table(icons), cell = Double(icons.width) / 12
        func sheet(_ zooms: [Double], _ dim: Int, _ make: (Double, Double, Double, UnsafeMutablePointer<Float>) -> Void) -> [Float] {
            var rows = [Float](repeating: 0, count: zooms.count * ids.count * dim), out = rows
            rows.withUnsafeMutableBufferPointer { p in
                for (z, cut) in zooms.enumerated() { for i in ids.indices {
                    make((Double(i % 12) + 0.5) * cell, (Double(i / 12) + 0.5) * cell, cell - 2 * cut, p.baseAddress! + (z * ids.count + i) * dim)
                } }
            }
            vDSP_mtrans(rows, 1, &out, 1, vDSP_Length(dim), vDSP_Length(zooms.count * ids.count))
            return out
        }
        var grid = [Float](repeating: 0, count: 16 * 16 * 3)
        let cr = coarseRows, cd = coarseDim
        coarseT = sheet([0, 10], cd) { x, y, s, to in
            table.cells(x - s / 2, y - s / 2, x + s / 2, y + s / 2, 16, 16, &grid)
            _ = Reader.pack(grid, 16, 0, 0, cr, cd, to)
        }
        fineT = sheet([0, 4, 8, 12], fineDim) { x, y, s, to in _ = self.fine(table, x, y, s, to) }
    }

    // MARK: Reading

    func look(_ frame: Frame) -> Look {
        looks += 1
        let upright = frame.width >= frame.height ? frame : frame.turned(1)
        // The reported orientation can be half a turn off. After a miss, try the other way up now and then, and keep whichever works.
        let other = misses % 5 == 4, way = other ? 1 - turn : turn, t = Table(way == 0 ? upright : upright.turned(2))
        // Once the columns are known only they are scanned, with a full search now and then.
        if !other, columns.left != nil || columns.right != nil, looks % 8 != 0 {
            let r = known(t); if r.count > 0 { misses = 0; return r }
        }
        let r = search(t, looks)
        if r.count > 0 { misses = 0; turn = way } else { misses += 1 }
        return r
    }

    private func known(_ t: Table) -> Look {
        let width = Double(t.w) / Double(t.h)
        // The two teams mirror each other, so one side tells where the other should be.
        let l = columns.left ?? columns.right.map { (width - $0.x, $0.s) }, r = columns.right ?? columns.left.map { (width - $0.x, $0.s) }
        func side(_ c: (x: Double, s: Double)?) -> [Hit] {
            guard let c else { return [] }
            return order(column(t, c.x, c.s).compactMap { check(t, $0, 0.60) }.filter { abs($0.x - c.x) < 0.22 * c.s })
        }
        return Look(left: side(l), right: side(r))
    }

    private func search(_ t: Table, _ phase: Int) -> Look {
        let width = Double(t.w) / Double(t.h), seen = apart(coarse(t, phase).compactMap { check(t, $0, 0.52) })
        func side(_ here: [Hit]) -> [Hit] {
            // Several of the same size in one row is the champion list, not a team.
            let mine = here.filter { a in here.filter { abs($0.y - a.y) < 0.3 * a.s && $0.x != a.x && abs($0.x - a.x) < 3.2 * a.s }.count < 2 }
            var best: [Hit] = []
            for a in mine where a.score >= 0.62 {
                let c = mine.filter { abs($0.x - a.x) < 0.22 * a.s && (0.82...1.22).contains($0.s / a.s) }
                if c.reduce(0, { $0 + $1.score }) > best.reduce(0, { $0 + $1.score }) { best = c }
            }
            if best.isEmpty || best.count == 1 && best[0].score < 0.7 { return [] }
            let x = middle(best.map(\.x)), s = middle(best.map(\.s))
            best += column(t, x, s).compactMap { check(t, $0, 0.60) }
            return order(best.filter { abs($0.x - x) < 0.22 * s && (0.82...1.22).contains($0.s / s) })
        }
        let r = Look(left: side(seen.filter { $0.x < width / 2 }), right: side(seen.filter { $0.x >= width / 2 }))
        if r.left.count > 1 { columns.left = (middle(r.left.map(\.x)), middle(r.left.map(\.s))) }
        if r.right.count > 1 { columns.right = (middle(r.right.map(\.x)), middle(r.right.map(\.s))) }
        return r
    }

    /// Top to bottom, five at most, nobody twice.
    private func order(_ a: [Hit]) -> [Hit] {
        var ids = Set<String>()
        return Array(apart(a).filter { ids.insert($0.id).inserted }.sorted { $0.y < $1.y }.prefix(5))
    }
    private func middle(_ a: [Double]) -> Double { let b = a.sorted(); return (b[b.count / 2] + b[(b.count - 1) / 2]) / 2 }
    private func apart(_ a: [Hit]) -> [Hit] {
        var u: [Hit] = []
        for t in a.sorted(by: { $0.score > $1.score }) where u.allSatisfy({ k in let d = 0.6 * max(t.s, k.s); return abs(t.x - k.x) > d || abs(t.y - k.y) > d }) { u.append(t) }
        return u
    }

    // MARK: Step 1, a coarse search

    private func coarse(_ t: Table, _ phase: Int) -> [Guess] {
        var all: [Guess] = []; let px = phase & 1, py = (phase >> 1) & 1
        for k in 0..<10 {
            let s = 0.075 * pow(1.09, Double(k)), h = Int((16 / s).rounded()), w = Int((Double(t.w) * Double(h) / Double(t.h)).rounded()), e = Int(Double(w) * edge)
            var small = [Float](repeating: 0, count: w * h * 3)
            t.cells(0, 0, Double(t.w), Double(t.h), w, h, &small)
            var at: [(Int, Int)] = []
            for (a, b) in [(0, e), (w - e, w)] { for y in stride(from: py, through: h - n, by: 2) { for x in stride(from: a + px, through: b - n, by: 2) { at.append((x, y)) } } }
            match(small, w, at, 0.70) { score, id, x, y in all.append(Guess(score: score, id: id, x: (Double(x) + 8) / Double(h), y: (Double(y) + 8) / Double(h), s: s)) }
        }
        var keep: [Guess] = []; let mid = Double(t.w) / Double(t.h) / 2; var l = 0, r = 0
        for g in all.sorted(by: { $0.score > $1.score }) {
            if l >= 40 && r >= 40 { break }
            if g.x < mid ? l >= 40 : r >= 40 { continue }
            if keep.filter({ k in let d = 0.45 * max(g.s, k.s); return abs(g.x - k.x) < d && abs(g.y - k.y) < d }).count < 2 { keep.append(g); if g.x < mid { l += 1 } else { r += 1 } }
        }
        return keep
    }

    private func column(_ t: Table, _ x: Double, _ size: Double) -> [Guess] {
        var all: [Guess] = []
        for s in [size * 0.96, size * 1.04] {
            let h = Int((16 / s).rounded()), w = Int((Double(t.w) * Double(h) / Double(t.h)).rounded()), c = Int((x * Double(h) - 8).rounded())
            guard h > n, w > n else { continue }
            var small = [Float](repeating: 0, count: w * h * 3)
            t.cells(0, 0, Double(t.w), Double(t.h), w, h, &small)
            var at: [(Int, Int)] = []
            for a in max(0, c - 1)...max(0, c - 1, min(w - n, c + 1)) where a + n <= w { for y in 0...(h - n) { at.append((a, y)) } }
            match(small, w, at, 0.60) { score, id, a, y in all.append(Guess(score: score, id: id, x: (Double(a) + 8) / Double(h), y: (Double(y) + 8) / Double(h), s: s)) }
        }
        var keep: [Guess] = []
        for g in all.sorted(by: { $0.score > $1.score }) where keep.count < 16 && keep.filter({ abs(g.y - $0.y) < 0.45 * size }).count < 2 { keep.append(g) }
        return keep
    }

    private func match(_ a: [Float], _ w: Int, _ at: [(Int, Int)], _ floor: Float, _ found: (Float, Int, Int, Int) -> Void) {
        let block = 1024, m = coarseT.count / coarseDim, scale = 1 / Float(coarseDim).squareRoot()
        var q = [Float](repeating: 0, count: block * coarseDim), out = [Float](repeating: 0, count: block * m), who: [(Int, Int)] = []
        func flush() {
            guard !who.isEmpty else { return }
            vDSP_mmul(q, 1, coarseT, 1, &out, 1, vDSP_Length(who.count), vDSP_Length(m), vDSP_Length(coarseDim))
            out.withUnsafeBufferPointer { o in
                for (i, p) in who.enumerated() {
                    var top: Float = 0, j: vDSP_Length = 0
                    vDSP_maxvi(o.baseAddress! + i * m, 1, &top, &j, vDSP_Length(m))
                    if top * scale > floor { found(top * scale, Int(j) % ids.count, p.0, p.1) }
                }
            }
            who.removeAll(keepingCapacity: true)
        }
        for (x, y) in at {
            let contrast = q.withUnsafeMutableBufferPointer { Reader.pack(a, w, x, y, coarseRows, coarseDim, $0.baseAddress! + who.count * coarseDim, unit: false) }
            if contrast > 14 { who.append((x, y)); if who.count == block { flush() } }      // plain areas can't be portraits
        }
        flush()
    }

    /// Copies a disc of pixels, takes away the average and scales it. Returns how much contrast there was.
    private static func pack(_ a: [Float], _ w: Int, _ x: Int, _ y: Int, _ rows: [(y: Int, x: Int, n: Int)], _ dim: Int, _ to: UnsafeMutablePointer<Float>, unit: Bool = true) -> Float {
        a.withUnsafeBufferPointer { p in
            var o = to
            for r in rows { memcpy(o, p.baseAddress! + ((y + r.y) * w + x + r.x) * 3, r.n * 12); o += r.n * 3 }
        }
        var mean: Float = 0, dev: Float = 0
        vDSP_normalize(to, 1, nil, 1, &mean, &dev, vDSP_Length(dim))
        var less = -mean, by = 1 / (max(dev, 1e-3) * (unit ? Float(dim).squareRoot() : 1))
        vDSP_vsadd(to, 1, &less, to, 1, vDSP_Length(dim)); vDSP_vsmul(to, 1, &by, to, 1, vDSP_Length(dim))
        return dev
    }

    // MARK: Step 2, fine detail

    private func check(_ t: Table, _ g: Guess, _ low: Float) -> Hit? {
        let H = Double(t.h), s = g.s * H, steps = [-0.09, -0.045, 0, 0.045, 0.09], few = [-0.06, 0, 0.06]
        let first = compare(t, few.flatMap { dx in few.map { (g.x * H + dx * s, g.y * H + $0 * s, s) } })
        guard first.score > 0.33 else { return nil }
        let r = compare(t, [0.94, 1, 1.06].flatMap { z in steps.flatMap { dx in steps.map { (g.x * H + dx * s, g.y * H + $0 * s, s * z) } } })
        guard r.contrast > 14, r.score >= low, r.margin >= 0.12 else { return nil }
        return Hit(id: ids[r.id], score: r.score, x: r.at.0 / H, y: r.at.1 / H, s: r.at.2 / H)
    }

    private func compare(_ t: Table, _ at: [(Double, Double, Double)]) -> (id: Int, score: Float, margin: Float, contrast: Float, at: (Double, Double, Double)) {
        let m = fineT.count / fineDim, c = ids.count
        var q = [Float](repeating: 0, count: at.count * fineDim), out = [Float](repeating: 0, count: at.count * m), contrast: Float = 0
        q.withUnsafeMutableBufferPointer { p in for (i, a) in at.enumerated() { contrast = max(contrast, fine(t, a.0, a.1, a.2, p.baseAddress! + i * fineDim)) } }
        vDSP_mmul(q, 1, fineT, 1, &out, 1, vDSP_Length(at.count), vDSP_Length(m), vDSP_Length(fineDim))
        var best = [Float](repeating: -1, count: c), top: Float = -1, place = 0
        for i in at.indices { for j in 0..<m { let v = out[i * m + j]; if v > best[j % c] { best[j % c] = v }; if v > top { top = v; place = i } } }
        var id = 0; for j in 0..<c where best[j] > best[id] { id = j }
        var second: Float = -1; for j in 0..<c where j != id && best[j] > second { second = best[j] }
        return (id, best[id], best[id] - second, contrast, at[place])
    }

    private var grid = [Float](repeating: 0, count: 32 * 32 * 3), side = [Float](repeating: 0, count: 32 * 32 * 3)
    /// What is left of a square patch after removing its blurred copy: outlines and detail, not overall colour.
    private func fine(_ t: Table, _ x: Double, _ y: Double, _ s: Double, _ to: UnsafeMutablePointer<Float>) -> Float {
        let v = 32
        t.cells(x - s / 2, y - s / 2, x + s / 2, y + s / 2, v, v, &grid)
        grid.withUnsafeBufferPointer { g in side.withUnsafeMutableBufferPointer { b in
            for r in 0..<v { for c in 0..<3 {                                  // blur across, nine wide, edges repeated
                var sum: Float = 0; for d in -4...4 { sum += g[(r * v + min(max(d, 0), v - 1)) * 3 + c] }
                for i in 0..<v { b[(r * v + i) * 3 + c] = sum / 9; sum += g[(r * v + min(i + 5, v - 1)) * 3 + c] - g[(r * v + max(i - 4, 0)) * 3 + c] }
            } }
            var o = to
            for r in fineRows { for i in 0..<(r.n * 3) {
                var sum: Float = 0; let k = r.x * 3 + i
                for d in -4...4 { sum += b[min(max(r.y + d, 0), v - 1) * v * 3 + k] }
                o[i] = g[r.y * v * 3 + k] - sum / 9
            }; o += r.n * 3 }
        } }
        var sq: Float = 0
        vDSP_svesq(to, 1, &sq, vDSP_Length(fineDim))
        let size = sq.squareRoot(); var by = 1 / (size + 1e-3)
        vDSP_vsmul(to, 1, &by, to, 1, vDSP_Length(fineDim))
        return size / Float(fineDim).squareRoot()
    }
}

/// Running totals of a picture, so the average colour of any rectangle takes the same small effort.
final class Table {
    let w: Int, h: Int
    private var t: [UInt32], a: [Double] = [], b: [Double] = []

    init(_ f: Frame) {
        w = f.width; h = f.height; let line = (w + 1) * 3
        t = [UInt32](repeating: 0, count: line * (h + 1))
        t.withUnsafeMutableBufferPointer { t in f.rgb.withUnsafeBufferPointer { p in
            for y in 0..<f.height {
                var r: UInt32 = 0, g: UInt32 = 0, b: UInt32 = 0, i = y * f.width * 3, o = (y + 1) * line + 3
                for _ in 0..<f.width { r += UInt32(p[i]); g += UInt32(p[i + 1]); b += UInt32(p[i + 2]); t[o] = t[o - line] + r; t[o + 1] = t[o + 1 - line] + g; t[o + 2] = t[o + 2 - line] + b; i += 3; o += 3 }
            }
        } }
    }

    /// Splits a rectangle into gw × gh cells and gives each cell's average colour. Anything outside the picture is black.
    func cells(_ x0: Double, _ y0: Double, _ x1: Double, _ y1: Double, _ gw: Int, _ gh: Int, _ out: inout [Float]) {
        let line = (w + 1) * 3, n = (gw + 1) * 3, sx = (x1 - x0) / Double(gw), sy = (y1 - y0) / Double(gh), per = 1 / (sx * sy)
        if a.count < n { a = [Double](repeating: 0, count: n); b = a }
        t.withUnsafeBufferPointer { t in out.withUnsafeMutableBufferPointer { o in
            func edge(_ j: Int, _ e: inout [Double]) {
                let y = min(max(y0 + Double(j) * sy, 0), Double(h)), yi = min(Int(y), h - 1), fy = y - Double(yi), r0 = yi * line, r1 = r0 + line
                e.withUnsafeMutableBufferPointer { e in
                    for i in 0...gw {
                        let x = min(max(x0 + Double(i) * sx, 0), Double(w)), xi = min(Int(x), w - 1), fx = x - Double(xi), k = xi * 3
                        for c in 0..<3 {
                            let p = Double(t[r0 + k + c]) * (1 - fx) + Double(t[r0 + k + 3 + c]) * fx, q = Double(t[r1 + k + c]) * (1 - fx) + Double(t[r1 + k + 3 + c]) * fx
                            e[i * 3 + c] = p * (1 - fy) + q * fy
                        }
                    }
                }
            }
            edge(0, &a)
            for j in 0..<gh {
                edge(j + 1, &b)
                for i in 0..<(gw * 3) { o[j * gw * 3 + i] = Float((b[i + 3] - b[i] - a[i + 3] + a[i]) * per) }
                swap(&a, &b)
            }
        } }
    }
}

extension Frame {
    /// Any picture as a frame: the icon sheet at full size, or a screenshot at the size the recorder would give.
    init?(_ image: CGImage, longSide: Int? = nil) {
        let k = longSide.map { min(1, Double($0) / Double(max(image.width, image.height))) } ?? 1, w = Int(Double(image.width) * k), h = Int(Double(image.height) * k)
        guard w > 16, h > 16, let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        c.interpolationQuality = .high; c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        guard let data = c.data?.assumingMemoryBound(to: UInt8.self) else { return nil }
        var rgb = [UInt8](repeating: 0, count: w * h * 3)
        for i in 0..<(w * h) { rgb[i * 3] = data[i * 4]; rgb[i * 3 + 1] = data[i * 4 + 1]; rgb[i * 3 + 2] = data[i * 4 + 2] }
        self.init(width: w, height: h, rgb: rgb)
    }
    var jpeg: Data? {
        guard let p = CGDataProvider(data: Data(rgb) as CFData), let i = CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 24, bytesPerRow: width * 3, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: 0), provider: p, decode: nil, shouldInterpolate: false, intent: .defaultIntent) else { return nil }
        return UIImage(cgImage: i).jpegData(compressionQuality: 0.8)
    }
}
