import Foundation

enum WidgetFailure: Error { case signedOut, locked, invalid, superseded, unavailable }

struct LocalDay {
    let date: String
    let zone: String
    let minute: Int
    let midnight: Date
    let now: Date

    init(_ now: Date = Date(), zone: TimeZone = .current) {
        self.now = now
        self.zone = zone.identifier
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let c = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: now)
        date = String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
        minute = c.hour! * 60 + c.minute!
        midnight = calendar.dateInterval(of: .day, for: now)!.end
    }

    func matches(_ other: LocalDay) -> Bool {
        date == other.date && zone == other.zone
    }
}

struct TimeCategory: Decodable {
    let id: String
    let parentId: String?
    let name: String
    let color: String?
    let icon: String?
}

struct TimeSlot: Decodable {
    let id: String
    let categoryId: String?
    let date: String
    let startMinute: Int
    let endMinute: Int
}

struct TimeVisual: Codable {
    let icon: String?
    let iconColor: String?
}

struct TimeDay: Codable {
    struct Row: Codable, Identifiable {
        let id: String
        let start: Int
        let minutes: Int
        let path: String
        let icon: String
        let color: String?
    }

    struct Group: Codable {
        let name: String
        let color: String?
        var minutes: Int
    }

    let date: String
    let zone: String
    let updated: Date
    let expires: Date
    let time: String
    let visual: TimeVisual?
    let rows: [Row]
    let groups: [Group]
    let total: Int
    let gap: Int

    static func clock(_ minute: Int) -> String {
        String(format: "%02d:%02d", minute / 60, minute % 60)
    }

    static func duration(_ minutes: Int) -> String {
        if minutes < 60 { return "\(minutes)m" }
        return "\(minutes / 60)h" + (minutes % 60 == 0 ? "" : "\(minutes % 60)m")
    }

    func valid(_ day: LocalDay) -> Bool {
        date == day.date && zone == day.zone && updated <= day.now && day.now < expires
    }

    init(_ day: LocalDay, authorizedAt: Date, slots: [TimeSlot], categories: [TimeCategory], visual: TimeVisual?) throws {
        date = day.date
        zone = day.zone
        updated = day.now
        time = Self.clock(day.minute)
        expires = min(day.midnight, authorizedAt.addingTimeInterval(40 * 60))
        self.visual = visual
        var byID = [String: TimeCategory]()
        for item in categories {
            guard !item.id.isEmpty, byID[item.id] == nil else { throw WidgetFailure.invalid }
            byID[item.id] = item
        }
        var covered = IndexSet()
        var ids = Set<String>()
        var grouped = [Group]()
        var indices = [String: Int]()
        var records = [Row]()
        for slot in slots.sorted(by: { $0.startMinute > $1.startMinute }) {
            let first = slot.startMinute, last = slot.endMinute
            guard slot.date == day.date, first >= 0, first <= last, last < 1440,
                  !slot.id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, ids.insert(slot.id).inserted,
                  slot.categoryId != "" else { throw WidgetFailure.invalid }
            // 闭区间统计完整时长。空档只计当前分钟之前，交叠部分只占一次。
            let count = last - first + 1
            if first < day.minute { covered.insert(integersIn: first..<min(day.minute, last + 1)) }
            let category = slot.categoryId.flatMap { byID[$0] }
            let parent = category?.parentId.flatMap { byID[$0] }
            let root = parent ?? category
            let key = root?.id ?? slot.categoryId ?? ""
            if indices[key] == nil {
                indices[key] = grouped.count
                grouped.append(Group(name: root?.name ?? "未分类", color: root?.color, minutes: 0))
            }
            grouped[indices[key]!].minutes += count
            let path = [parent?.name, category?.name ?? "未分类"].compactMap { $0 }.joined(separator: " / ")
            records.append(Row(id: slot.id, start: first, minutes: count, path: path,
                               icon: category?.icon ?? "lucide:tag", color: category?.color))
        }
        groups = grouped.sorted { $0.minutes > $1.minutes }
        rows = records
        gap = day.minute - covered.count
        total = grouped.reduce(0) { $0 + $1.minutes }
    }
}
