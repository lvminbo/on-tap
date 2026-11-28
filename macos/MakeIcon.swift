import AppKit

let size = 512
let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
let base = NSBezierPath(roundedRect: NSRect(x: 38, y: 38, width: 436, height: 436), xRadius: 111, yRadius: 111)
NSColor(white: 0.23, alpha: 1).setFill()
base.fill()
NSColor(white: 0.95, alpha: 1).setStroke()
for rect in [NSRect(x: 136, y: 183, width: 240, height: 146), NSRect(x: 125, y: 319, width: 262, height: 43)] {
    let outline = NSBezierPath(roundedRect: rect, xRadius: 13, yRadius: 13)
    outline.lineWidth = 18
    outline.stroke()
}
let handle = NSBezierPath()
handle.move(to: NSPoint(x: 231, y: 270))
handle.line(to: NSPoint(x: 281, y: 270))
handle.lineCapStyle = .round
handle.lineWidth = 18
handle.stroke()
NSGraphicsContext.restoreGraphicsState()
try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
