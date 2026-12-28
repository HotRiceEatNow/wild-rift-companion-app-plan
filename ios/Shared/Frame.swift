import CoreMedia
import CoreVideo
import Foundation
import ImageIO

/// One small, upright picture of the screen. Three bytes per pixel, no padding.
struct Frame {
    var width: Int
    var height: Int
    var rgb: [UInt8]

    static let longSide = 1280

    init(width: Int, height: Int, rgb: [UInt8]) { self.width = width; self.height = height; self.rgb = rgb }

    /// Shrinks a screen buffer and turns it upright. Handles the video formats screen recording uses, and BGRA.
    /// `content` is the part of the buffer that holds the screen, if the system says so.
    init?(_ buffer: CVPixelBuffer, _ orientation: CGImagePropertyOrientation, content: CGRect? = nil) {
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        var bw = CVPixelBufferGetWidth(buffer), bh = CVPixelBufferGetHeight(buffer), left = 0, top = 0; let format = CVPixelBufferGetPixelFormatType(buffer)
        guard bw > 16, bh > 16 else { return nil }
        let deep = [kCVPixelFormatType_420YpCbCr10BiPlanarFullRange, kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange].contains(format)
        let video = deep || [kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange].contains(format)
        guard video || format == kCVPixelFormatType_32BGRA else { return nil }
        let full = ![kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange].contains(format)
        guard let p0 = (video ? CVPixelBufferGetBaseAddressOfPlane(buffer, 0) : CVPixelBufferGetBaseAddress(buffer))?.assumingMemoryBound(to: UInt8.self) else { return nil }
        let r0 = video ? CVPixelBufferGetBytesPerRowOfPlane(buffer, 0) : CVPixelBufferGetBytesPerRow(buffer)
        let p1 = video ? CVPixelBufferGetBaseAddressOfPlane(buffer, 1)?.assumingMemoryBound(to: UInt8.self) : nil
        let r1 = video ? CVPixelBufferGetBytesPerRowOfPlane(buffer, 1) : 0
        if video && p1 == nil { return nil }
        let wide = deep ? 2 : 1, high = deep ? 1 : 0           // ten-bit video keeps its top eight bits in the second byte

        if let c = content?.integral, c.width > 64, c.height > 64, c.minX >= 0, c.minY >= 0, Int(c.maxX) <= bw, Int(c.maxY) <= bh {
            left = Int(c.minX) & ~1; top = Int(c.minY) & ~1; bw = Int(c.width); bh = Int(c.height)
        }
        // Drop black bars that sit on two opposite sides.
        func dark(_ x: Int, _ y: Int) -> Bool { p0[(y + top) * r0 + (x + left) * (video ? wide : 4) + (video ? high : 1)] < 28 }
        func bars(_ size: Int, _ line: (Int) -> Bool) -> Int {
            var a = 0, b = 0
            while a < size / 3, line(a) { a += 2 }; while b < size / 3, line(size - 1 - b) { b += 2 }
            return min(a, b) > size / 16 && abs(a - b) < size / 40 ? min(a, b) & ~1 : 0
        }
        let bx = bars(bw) { x in !stride(from: 0, to: bh, by: 16).contains { !dark(x, $0) } }, by = bars(bh) { y in !stride(from: 0, to: bw, by: 16).contains { !dark($0, y) } }
        if bx > 0 && by > 0 { return nil }                     // black all round: nothing to read
        left += bx; bw -= 2 * bx; top += by; bh -= 2 * by

        let turned = orientation == .left || orientation == .right || orientation == .leftMirrored || orientation == .rightMirrored
        let fw = turned ? bh : bw, fh = turned ? bw : bh, scale = max(1, Double(max(fw, fh)) / Double(Frame.longSide))
        let w = Int(Double(fw) / scale), h = Int(Double(fh) / scale)

        let sub = max(1, Int(scale.rounded()))            // average sub × sub source pixels
        var out = [UInt8](repeating: 0, count: w * h * 3)
        out.withUnsafeMutableBufferPointer { o in
            var i = 0
            for v in 0..<h {
                let fy = Int(Double(v) * scale)
                for u in 0..<w {
                    let fx = Int(Double(u) * scale)
                    var a = 0, b = 0, c = 0
                    for dy in 0..<sub { for dx in 0..<sub {
                        let ux = min(fx + dx, fw - 1), uy = min(fy + dy, fh - 1); var x: Int, y: Int
                        switch orientation {
                        case .right, .rightMirrored: x = uy; y = bh - 1 - ux
                        case .left, .leftMirrored: x = bw - 1 - uy; y = ux
                        case .down, .downMirrored: x = bw - 1 - ux; y = bh - 1 - uy
                        default: x = ux; y = uy
                        }
                        x += left; y += top
                        if video {
                            a += Int(p0[y * r0 + x * wide + high])
                            let q = (y >> 1) * r1 + (x >> 1) * 2 * wide + high
                            b += Int(p1![q]); c += Int(p1![q + wide])
                        } else {
                            let q = y * r0 + x * 4
                            a += Int(p0[q + 2]); b += Int(p0[q + 1]); c += Int(p0[q])
                        }
                    } }
                    let n = sub * sub
                    if video {
                        let l = full ? Float(a) / Float(n) : (Float(a) / Float(n) - 16) * 1.164
                        let cb = (Float(b) / Float(n) - 128) * (full ? 1 : 1.138), cr = (Float(c) / Float(n) - 128) * (full ? 1 : 1.138)
                        o[i] = UInt8(max(0, min(255, l + 1.5748 * cr)))
                        o[i + 1] = UInt8(max(0, min(255, l - 0.1873 * cb - 0.4681 * cr)))
                        o[i + 2] = UInt8(max(0, min(255, l + 1.8556 * cb)))
                    } else { o[i] = UInt8(a / n); o[i + 1] = UInt8(b / n); o[i + 2] = UInt8(c / n) }
                    i += 3
                }
            }
        }
        self.init(width: w, height: h, rgb: out)
    }

    /// The same picture turned clockwise by quarter turns, in case the reported orientation is wrong.
    func turned(_ quarters: Int) -> Frame {
        let q = ((quarters % 4) + 4) % 4
        if q == 0 { return self }
        let w = q == 2 ? width : height, h = q == 2 ? height : width
        var out = [UInt8](repeating: 0, count: rgb.count)
        for v in 0..<h { for u in 0..<w {
            let (x, y) = q == 1 ? (v, height - 1 - u) : q == 2 ? (width - 1 - u, height - 1 - v) : (width - 1 - v, u)
            let s = (y * width + x) * 3, d = (v * w + u) * 3
            out[d] = rgb[s]; out[d + 1] = rgb[s + 1]; out[d + 2] = rgb[s + 2]
        } }
        return Frame(width: w, height: h, rgb: out)
    }
}

/// How the recording add-on hands frames to the app: over the phone's own loopback address, so nothing leaves the device.
enum Wire {
    static let port: UInt16 = 47813
    static let head = 12
    private static let magic: [UInt8] = [0x57, 0x52, 0x44, 0x31]        // "WRD1"

    static func pack(_ f: Frame) -> Data {
        var d = Data(magic)
        for v in [UInt16(f.width), UInt16(f.height)] { d.append(UInt8(v >> 8)); d.append(UInt8(v & 255)) }
        d.append(contentsOf: [0, 0, 0, 0]); d.append(contentsOf: f.rgb)
        return d
    }
    /// The picture size a header announces, or nil if it isn't one of ours.
    static func size(_ d: Data) -> (Int, Int)? {
        let b = [UInt8](d)
        guard b.count == head, Array(b[0..<4]) == magic else { return nil }
        let w = Int(b[4]) << 8 | Int(b[5]), h = Int(b[6]) << 8 | Int(b[7])
        return (16...2048).contains(w) && (16...2048).contains(h) ? (w, h) : nil
    }
}
