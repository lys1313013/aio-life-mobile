import SwiftUI
import WidgetKit

enum WidgetInk {
    private static func rgb(_ value: String?) -> [Double]? {
        guard let value, value.count == 7, value.first == "#",
              let hex = Int(value.dropFirst(), radix: 16), hex >= 0 else { return nil }
        return [16, 8, 0].map { Double(hex >> $0 & 255) / 255 }
    }

    private static func color(_ c: [Double]) -> Color {
        Color(red: c[0], green: c[1], blue: c[2])
    }

    static func pair(_ light: String, _ dark: String) -> Color {
        let a = UIColor(color(rgb(light)!)), b = UIColor(color(rgb(dark)!))
        return Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? b : a })
    }

    static func raw(_ value: String?, fallback: Color = TimeStyle.secondaryTextColor) -> Color {
        rgb(value).map(color) ?? fallback
    }

    // 保留图形原色，只调整记录文字，最低对比度与 Android 的 recordInk 一致。
    static func readable(_ value: String?, dark: Bool) -> Color {
        guard let original = rgb(value) else { return TimeStyle.secondaryTextColor }
        func level(_ c: [Double]) -> Double {
            let linear = c.map { $0 <= 0.04045 ? $0 / 12.92 : pow(($0 + 0.055) / 1.055, 2.4) }
            return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722 + 0.05
        }
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0
        let traits = UITraitCollection(userInterfaceStyle: dark ? .dark : .light)
        UIColor(TimeStyle.surfaceColor).resolvedColor(with: traits).getRed(&r, green: &g, blue: &b, alpha: nil)
        let base = level([Double(r), Double(g), Double(b)])
        let target = dark ? 1.0 : 0.0
        for step in 0...20 {
            let c = original.map { $0 + (target - $0) * Double(step) / 20 }
            let ink = level(c)
            if max(base, ink) / min(base, ink) >= 4.5 { return color(c) }
        }
        return TimeStyle.navigationColor
    }
}

struct TimeGlyph: View {
    let name: String?
    let fallback: String
    let color: Color
    let side: CGFloat

    var body: some View {
        let image = name?.replacingOccurrences(of: ":", with: "_")
        let key = image.flatMap { UIImage(named: $0) != nil ? $0 : nil } ?? fallback
        Image(key).renderingMode(.template).resizable().scaledToFit()
            .frame(width: side, height: side).foregroundColor(color).accessibilityHidden(true)
    }
}

struct TimeChart: View {
    let data: TimeDay?
    @Environment(\.widgetFamily) private var family
    private var wide: Bool { family == .systemExtraLarge }

    var body: some View {
        HStack(spacing: TimeStyle.micro) {
            VStack(spacing: 0) {
                Text("0")
                GeometryReader { proxy in
                    ZStack(alignment: .top) {
                        Capsule().fill(TimeStyle.skeletonColor)
                        ForEach(data?.rows ?? []) { row in
                            Rectangle().fill(WidgetInk.raw(row.color))
                                .frame(height: max(1, proxy.size.height * CGFloat(row.minutes) / 1440))
                                .offset(y: proxy.size.height * CGFloat(row.start) / 1440)
                        }
                    }.clipShape(Capsule())
                }.frame(width: TimeStyle.inline)
                Text("24")
            }.font(TimeStyle.axis).foregroundColor(TimeStyle.secondaryTextColor)
                .frame(width: TimeStyle.axisHeight)
            GeometryReader { proxy in
                ring(proxy.size)
            }
        }
    }

    private struct Arc: Identifiable {
        let id: Int
        let group: TimeDay.Group
        let start: CGFloat
        let end: CGFloat
        var angle: CGFloat { (start + end) * .pi }
    }

    private func arcs() -> [Arc] {
        guard let data, data.total > 0 else { return [] }
        var start: CGFloat = 0
        return data.groups.enumerated().map { index, group in
            let end = start + CGFloat(group.minutes) / CGFloat(data.total)
            defer { start = end }
            return Arc(id: index, group: group, start: start, end: end)
        }
    }

    private func ring(_ size: CGSize) -> some View {
        let cx = size.width / 2, cy = size.height / 2
        let radius = max(1, min(cy - TimeStyle.detail, cx * (wide ? 0.64 : 0.57)))
        let line = radius * 19 / 54
        let parts = arcs()
        let labels = parts.prefix(6).filter { $0.group.minutes >= 30 }
        let rotation = bestRotation(labels)
        return ZStack {
            Circle().stroke(TimeStyle.skeletonColor, lineWidth: line)
            ForEach(parts) { arc in
                Circle().trim(from: arc.start, to: arc.end)
                    .stroke(WidgetInk.raw(arc.group.color), lineWidth: line)
                    .rotationEffect(.radians(Double(rotation - .pi / 2)))
            }
            if let data, data.total > 0 {
                Text(TimeDay.duration(data.total)).font(wide ? TimeStyle.metric : TimeStyle.total).monospacedDigit()
                    .foregroundColor(TimeStyle.navigationColor).lineLimit(1).minimumScaleFactor(0.65)
                    .frame(width: max(1, 2 * (radius - line) - TimeStyle.detail))
            }
        }
        .frame(width: 2 * radius - line, height: 2 * radius - line)
        .position(x: cx, y: cy)
        .overlay {
            ForEach([-1, 1], id: \.self) { sign in
                let side = labels.filter { (sin($0.angle + rotation) >= 0) == (sign > 0) }
                    .sorted { cos($0.angle + rotation) > cos($1.angle + rotation) }
                annotations(Array(side.prefix(3)), size, radius, rotation, CGFloat(sign))
            }
        }
    }

    // 每侧最多三个标注，选择能让同侧标注尽量分开的旋转角度。
    private func bestRotation(_ labels: [Arc]) -> CGFloat {
        guard labels.count > 1 else { return 0 }
        func score(_ angle: CGFloat) -> CGFloat {
            var cost: CGFloat = 0
            for right in [true, false] {
                let side = labels.map { $0.angle + angle }.filter { (sin($0) >= 0) == right }
                let ys = side.map { cos($0) }.sorted()
                if ys.count > 3 { cost += 10 }
                for (a, b) in zip(ys, ys.dropFirst()) { cost += max(0, 0.65 - (b - a)) }
                for y in ys { cost += max(0, 0.3 - abs(y)) * 0.2 }
            }
            return cost
        }
        return (0..<24).map { CGFloat($0) * .pi / 12 }.min { score($0) < score($1) } ?? 0
    }

    private func annotations(_ side: [Arc], _ size: CGSize, _ radius: CGFloat,
                             _ rotation: CGFloat, _ sign: CGFloat) -> some View {
        let cx = size.width / 2, cy = size.height / 2
        let width = max(1, cx - radius - TimeStyle.detail)
        let height = 2 * (wide ? TimeStyle.captionHeight : TimeStyle.annotationHeight) + TimeStyle.micro
        var previous = -height / 2
        let positions = side.enumerated().map { index, arc in
            let low = previous + height, high = size.height - height * (CGFloat(side.count - index) - 0.5)
            let ideal = cy - cos(arc.angle + rotation) * radius * 1.2
            previous = min(high, max(low, ideal))
            return previous
        }
        return ForEach(side.indices, id: \.self) { index in
            let arc = side[index], y = positions[index]
            let end = cx + sign * (radius + TimeStyle.detail)
            Path { path in
                let angle = arc.angle + rotation
                path.move(to: CGPoint(x: cx + sin(angle) * radius, y: cy - cos(angle) * radius))
                path.addLine(to: CGPoint(x: end - sign * TimeStyle.micro, y: y))
                path.addLine(to: CGPoint(x: end, y: y))
            }.stroke(WidgetInk.raw(arc.group.color), lineWidth: TimeStyle.hairline)
            VStack(spacing: 0) {
                Text(arc.group.name)
                Text(TimeDay.duration(arc.group.minutes)).minimumScaleFactor(0.75)
            }.font(wide ? TimeStyle.caption : TimeStyle.annotation).lineLimit(1).foregroundColor(TimeStyle.secondaryTextColor)
                .frame(width: width).position(x: end + sign * width / 2, y: y)
        }
    }
}
