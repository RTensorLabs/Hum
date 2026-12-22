import AppKit
import ImageIO
import UniformTypeIdentifiers

// Geometry and colors from Android's ic_launcher_foreground and background vectors.
/// `fullBleed` is for the iPhone, which cuts the corners itself and accepts no transparency.
func drawIcon(size: Int, to url: URL, fullBleed: Bool = false) throws {
    let canvas = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
                           bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                           bitmapInfo: (fullBleed ? CGImageAlphaInfo.noneSkipLast : .premultipliedLast).rawValue)!
    let scale = CGFloat(size) / 108
    canvas.translateBy(x: 0, y: CGFloat(size))
    canvas.scaleBy(x: scale, y: -scale)

    let pink = CGColor(red: 1, green: 77.0 / 255, blue: 157.0 / 255, alpha: 1)
    canvas.setFillColor(CGColor(red: 36.0 / 255, green: 19.0 / 255, blue: 34.0 / 255, alpha: 1))
    if fullBleed {
        canvas.fill(CGRect(x: 0, y: 0, width: 108, height: 108))
    } else {
        canvas.addPath(CGPath(roundedRect: CGRect(x: 7, y: 7, width: 94, height: 94),
                              cornerWidth: 22, cornerHeight: 22, transform: nil))
        canvas.fillPath()
    }

    canvas.translateBy(x: 54, y: 54)
    canvas.scaleBy(x: 0.82, y: 0.82)
    canvas.translateBy(x: -54, y: -54)
    canvas.setLineCap(.round)
    canvas.setStrokeColor(pink)
    canvas.setLineWidth(9)
    canvas.move(to: CGPoint(x: 24, y: 66))
    canvas.addLine(to: CGPoint(x: 24, y: 56))
    canvas.addArc(center: CGPoint(x: 54, y: 56), radius: 30, startAngle: .pi, endAngle: 2 * .pi, clockwise: false)
    canvas.addLine(to: CGPoint(x: 84, y: 66))
    canvas.strokePath()

    canvas.setFillColor(pink)
    for x in [17, 74] {
        canvas.addPath(CGPath(roundedRect: CGRect(x: x, y: 62, width: 17, height: 28),
                              cornerWidth: 8, cornerHeight: 8, transform: nil))
        canvas.fillPath()
    }

    canvas.setStrokeColor(CGColor(red: 251.0 / 255, green: 241.0 / 255, blue: 247.0 / 255, alpha: 1))
    canvas.setLineWidth(5)
    canvas.move(to: CGPoint(x: 40, y: 76))
    canvas.addCurve(to: CGPoint(x: 54, y: 76), control1: CGPoint(x: 45, y: 67), control2: CGPoint(x: 49, y: 67))
    canvas.addCurve(to: CGPoint(x: 68, y: 76), control1: CGPoint(x: 59, y: 85), control2: CGPoint(x: 63, y: 85))
    canvas.strokePath()

    guard let image = canvas.makeImage(),
          let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)
    else { throw CocoaError(.fileWriteUnknown) }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
}

// AppIcon.swift <folder>.iconset draws the Mac's set; AppIcon.swift <file>.png draws the iPhone's one 1024-point icon.
if CommandLine.arguments[1].hasSuffix(".png") {
    try drawIcon(size: 1024, to: URL(fileURLWithPath: CommandLine.arguments[1]), fullBleed: true)
    exit(0)
}
let iconset = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: iconset, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
    try drawIcon(size: size, to: iconset.appendingPathComponent("icon_\(size)x\(size).png"))
    try drawIcon(size: 2 * size, to: iconset.appendingPathComponent("icon_\(size)x\(size)@2x.png"))
}
