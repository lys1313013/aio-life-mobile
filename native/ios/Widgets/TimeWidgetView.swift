import SwiftUI
import WidgetKit

struct TimeWidgetView: View {
    let state: WidgetState
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetFamily) private var family

    private var wide: Bool { family == .systemExtraLarge }
    // iPad mini 桌面可能会把逻辑点击区缩小。保留原来的标题行高度。
    private var touch: CGFloat { TimeStyle.controlMin + TimeStyle.detail * 2 }
    private var rowHeight: CGFloat { wide ? touch : TimeStyle.controlMin }

    private func url(_ action: String, id: String? = nil) -> URL {
        TimeLink.url(action, scheme: WidgetStore.scheme, generation: state.generation, id: id)
    }

    var body: some View {
        GeometryReader { area in
            let lines = max(1, Int((area.size.height - TimeStyle.controlMin) / rowHeight))
            let capacity = lines * (wide ? 2 : 1)
            VStack(spacing: 0) {
                header(capacity)
                if let data = state.snapshot {
                    content(data, lines).privacySensitive()
                } else if state.status == .loading {
                    skeleton(lines)
                } else {
                    message
                }
            }
        }
        .lineLimit(1)
        .padding(.horizontal, TimeStyle.card)
        .padding(.vertical, TimeStyle.detail)
        .widgetURL(url("day"))
        .foregroundColor(TimeStyle.navigationColor)
    }

    private func header(_ capacity: Int) -> some View {
        HStack(spacing: TimeStyle.detail) {
            Link(destination: url("day")) {
                HStack(spacing: TimeStyle.inline) {
                    let visual = state.snapshot?.visual
                    TimeGlyph(name: visual?.icon, fallback: "mdi_history",
                              color: WidgetInk.raw(visual?.iconColor, fallback: TimeStyle.accentColor),
                              side: TimeStyle.labelHeight)
                    Text("时迹").font(TimeStyle.heading)
                }.frame(minWidth: TimeStyle.controlMin, minHeight: TimeStyle.controlMin)
            }.layoutPriority(1).accessibilityLabel("查看今日时迹")
            if let data = state.snapshot {
                if data.rows.count > capacity {
                    Link(destination: url("list")) {
                        HStack(spacing: TimeStyle.micro) {
                            Text("全部")
                            Image(systemName: "chevron.right").imageScale(.small)
                        }
                        .font(TimeStyle.caption).foregroundColor(TimeStyle.secondaryTextColor)
                        .frame(minWidth: touch, minHeight: touch)
                        .contentShape(Rectangle())
                    }.accessibilityLabel("查看全部 \(data.rows.count) 条时迹")
                }
                refresh(state.status == .error ? "点击重试" : "")
                createLink(data)
            } else {
                Spacer(minLength: 0)
                if state.status == .loading {
                    Circle().fill(TimeStyle.skeletonColor)
                        .frame(width: TimeStyle.headingHeight, height: TimeStyle.headingHeight)
                }
            }
        }
        .frame(height: TimeStyle.controlMin)
    }

    private func createLink(_ data: TimeDay) -> some View {
        let gap = data.rows.isEmpty ? "" : TimeDay.duration(data.gap)
        let label = HStack(spacing: TimeStyle.inline) {
            if !gap.isEmpty {
                Text(gap).font(TimeStyle.total).monospacedDigit()
                    .foregroundColor(TimeStyle.secondaryTextColor).minimumScaleFactor(0.8)
            }
            Image(systemName: "plus.circle.fill").resizable().scaledToFit()
                .symbolRenderingMode(.palette)
                .foregroundStyle(TimeStyle.surfaceColor, TimeStyle.accentColor)
                .frame(width: TimeStyle.headingHeight, height: TimeStyle.headingHeight)
                .accessibilityHidden(true)
        }
        .frame(minWidth: touch, minHeight: touch, alignment: .trailing)
        .background(Color.clear)
        .contentShape(Rectangle())
        return Link(destination: url("create")) { label }
            .layoutPriority(1)
            .accessibilityLabel(gap.isEmpty ? "新增时迹" : "待记录 \(gap)，新增时迹")
            .privacySensitive()
    }

    @ViewBuilder private func refresh(_ title: String) -> some View {
        let label = Color.clear
            .frame(minWidth: TimeStyle.controlMin, maxWidth: .infinity)
            .frame(height: touch)
            .overlay {
                if !title.isEmpty {
                    Text(title).font(TimeStyle.caption).minimumScaleFactor(0.8)
                        .foregroundColor(TimeStyle.secondaryTextColor)
                }
            }
            .contentShape(Rectangle())
        if #available(iOS 17.0, *), let owner = state.generation {
            Button(intent: RefreshTime(owner)) { label }
                .buttonStyle(.plain).accessibilityLabel(title.isEmpty ? "刷新时迹" : "\(title)，刷新时迹")
        } else if title.isEmpty {
            Spacer(minLength: 0)
        } else {
            Link(destination: url("day")) { label }.accessibilityLabel("\(title)，打开今日时迹")
        }
    }

    private func content(_ data: TimeDay, _ lines: Int) -> some View {
        GeometryReader { area in
            HStack(spacing: TimeStyle.inline) {
                Link(destination: url("day")) {
                    TimeChart(data: data).background(Color.clear).contentShape(Rectangle())
                }.accessibilityLabel("已记录 \(TimeDay.duration(data.total))，查看今日时迹")
                records(data.rows, lines)
                    .frame(width: area.size.width * (wide ? 0.54 : 0.38))
            }.frame(width: area.size.width, height: area.size.height)
        }
    }

    @ViewBuilder private func records(_ rows: [TimeDay.Row], _ lines: Int) -> some View {
        if rows.isEmpty {
            Text("今日暂无记录").font(TimeStyle.caption).foregroundColor(TimeStyle.secondaryTextColor)
        } else {
            let columns = wide && rows.count > lines ? 2 : 1
            let count = min(lines, (rows.count + columns - 1) / columns)
            VStack(spacing: 0) {
                ForEach(0..<count, id: \.self) { i in
                    HStack(spacing: TimeStyle.card) {
                        ForEach(0..<columns, id: \.self) { j in
                            let index = i * columns + j
                            if index < rows.count {
                                record(rows[index], compact: columns > 1)
                            } else {
                                Color.clear.frame(maxWidth: .infinity).frame(height: rowHeight)
                            }
                        }
                    }
                }
            }
        }
    }

    private func record(_ row: TimeDay.Row, compact: Bool) -> some View {
        let clock = TimeDay.clock(row.start), duration = TimeDay.duration(row.minutes)
        let range = clock + "–" + TimeDay.clock(row.start + row.minutes - 1)
        let glyph = TimeGlyph(name: row.icon, fallback: "lucide_tag", color: WidgetInk.raw(row.color),
                              side: wide ? TimeStyle.labelHeight : TimeStyle.axisHeight)
        return Link(destination: url("edit", id: row.id)) {
            HStack(spacing: wide ? TimeStyle.inline : TimeStyle.detail) {
                if wide {
                    glyph
                    VStack(alignment: .leading, spacing: TimeStyle.micro) {
                        Text(row.path).font(TimeStyle.label).truncationMode(.middle)
                        if compact {
                            Text(range).font(TimeStyle.caption).foregroundColor(TimeStyle.secondaryTextColor)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    if !compact { Text(range).font(TimeStyle.caption).foregroundColor(TimeStyle.secondaryTextColor) }
                } else {
                    Text(clock)
                    Spacer(minLength: 0)
                }
                Text(duration).layoutPriority(1)
                if !wide { glyph }
            }.font(TimeStyle.label).monospacedDigit().minimumScaleFactor(0.75)
                .foregroundColor(WidgetInk.readable(row.color, dark: scheme == .dark))
                .frame(maxWidth: .infinity).frame(height: rowHeight)
                .contentShape(Rectangle())
        }.accessibilityLabel("编辑时迹 \(clock) \(duration) \(row.path)")
    }

    private func skeleton(_ lines: Int) -> some View {
        GeometryReader { area in
            HStack(spacing: TimeStyle.inline) {
                TimeChart(data: nil)
                HStack(spacing: TimeStyle.card) {
                    ForEach(0..<(wide ? 2 : 1), id: \.self) { _ in
                        VStack(spacing: 0) {
                            ForEach(0..<lines, id: \.self) { _ in
                                Capsule().fill(TimeStyle.skeletonColor)
                                    .frame(height: TimeStyle.axisHeight).frame(height: rowHeight)
                            }
                        }
                    }
                }.frame(width: area.size.width * (wide ? 0.54 : 0.38))
            }
        }.accessibilityLabel("正在加载今日时迹")
    }

    private var message: some View {
        VStack(spacing: 0) {
            switch state.status {
            case .expired, .error:
                refresh(state.status == .error ? "更新失败，点击重试" : "尚未更新，点击刷新")
            case .signedOut: Text("请登录后开启桌面展示")
            case .locked: Text("时迹已锁定，请在应用中查看")
            case .unavailable: Text("请解锁设备并打开应用")
            default: Text("点击开启桌面展示")
            }
        }
        .font(TimeStyle.body).foregroundColor(TimeStyle.secondaryTextColor)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
