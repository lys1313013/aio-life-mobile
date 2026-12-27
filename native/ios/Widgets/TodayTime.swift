import WidgetKit
import SwiftUI
import AppIntents

struct TimeEntry: TimelineEntry {
    let date: Date
    let state: WidgetState
}

struct TimeProvider: TimelineProvider {
    func placeholder(in context: Context) -> TimeEntry {
        TimeEntry(date: Date(), state: WidgetState(status: .loading))
    }

    func getSnapshot(in context: Context, completion: @escaping (TimeEntry) -> Void) {
        // 组件库不读取真实账号的明细。
        completion(context.isPreview ? placeholder(in: context) : TimeEntry(date: Date(), state: WidgetStore.read()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<TimeEntry>) -> Void) {
        Task {
            if let request = try? WidgetStore.begin() { await WidgetStore.refresh(request) }
            let state = WidgetStore.read()
            if let generation = state.generation, !state.installed, !context.isPreview {
                try? WidgetStore.checkInstallation(owner: generation, present: true)
            }
            let now = Date()
            var entries = [TimeEntry(date: now, state: state)]
            var policy: TimelineReloadPolicy = .never
            if let data = state.snapshot {
                // 就算系统延后下一次联网，时间线也事先放入到期和跨日占位。
                let hidden = WidgetState(status: .expired, generation: state.generation)
                entries.append(TimeEntry(date: data.expires, state: hidden))
                let delay: TimeInterval = state.status == .error ? 10 * 60 : 30 * 60
                policy = .after(min(data.expires, now.addingTimeInterval(delay)))
            } else if state.generation != nil || state.status == .unavailable {
                policy = .after(now.addingTimeInterval(state.status == .loading ? 60 : 10 * 60))
            }
            completion(Timeline(entries: entries, policy: policy))
        }
    }
}

@available(iOS 17.0, *)
struct RefreshTime: AppIntent {
    static var title: LocalizedStringResource = "刷新今日时迹"
    static var isDiscoverable: Bool { false }
    @Parameter(title: "展示标识") var owner: String

    init() {}
    init(_ generation: UUID) { owner = generation.uuidString }

    func perform() async throws -> some IntentResult {
        if let generation = UUID(uuidString: owner),
           let request = try? WidgetStore.begin(force: true, owner: generation) {
            await WidgetStore.refresh(request)
        }
        return .result()
    }
}

@main
struct TodayTime: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetStore.kind, provider: TimeProvider()) { entry in
            if #available(iOS 17.0, *) {
                TimeWidgetView(state: entry.state)
                    .containerBackground(for: .widget) { TimeStyle.surfaceColor }
            } else {
                TimeWidgetView(state: entry.state).background(TimeStyle.surfaceColor)
            }
        }
        .configurationDisplayName("今日时迹")
        .description("查看今天的时间分布、待记录时长和最近记录。")
        .contentMarginsDisabled()
        .supportedFamilies([.systemMedium, .systemLarge, .systemExtraLarge])
    }
}
