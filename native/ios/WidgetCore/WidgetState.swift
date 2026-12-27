import Foundation

enum DisplayState: String, Codable {
    case disabled, signedOut, locked, loading, ready, expired, error, unavailable
}

struct WidgetState: Codable {
    var status: DisplayState = .disabled
    var generation: UUID?
    var revision: UUID?
    var began: Date?
    var snapshot: TimeDay?
    var installed = false

    func display(_ day: LocalDay) -> WidgetState {
        var visible = self
        if snapshot?.valid(day) != true {
            visible.snapshot = nil
            if status == .ready { visible.status = .expired }
        }
        return visible
    }

    mutating func begin(_ day: LocalDay, force: Bool, security: Bool) -> UUID? {
        guard generation != nil else { return nil }
        self = display(day)
        if !force {
            // Intent 或主应用刚完成失败请求时，时间线重载只展示结果，避免马上重复请求。
            if let start = began, (revision != nil || status == .error),
               (0..<25).contains(day.now.timeIntervalSince(start)) { return nil }
            if let data = snapshot, status == .ready, day.now.timeIntervalSince(data.updated) < 300 { return nil }
        }
        if security { snapshot = nil }
        if snapshot == nil { status = .loading }
        began = day.now
        revision = UUID()
        return revision
    }

    mutating func finish(_ request: UUID, result: Result<TimeDay, WidgetFailure>, authorized: Bool, day: LocalDay) {
        guard request == revision else { return }
        revision = nil
        switch result {
        case .success(let value):
            snapshot = value.valid(day) ? value : nil
            status = snapshot == nil ? .expired : .ready
        case .failure(.locked): self = WidgetState(status: .locked)
        case .failure(.signedOut): self = WidgetState(status: .signedOut)
        case .failure:
            if !authorized || snapshot?.valid(day) != true { snapshot = nil }
            status = .error
        }
    }
}

// URL 中只放白名单动作、随机会话代次和字符串 ID。每次点击仍走 App 的菜单校验。
struct TimeLink {
    let action: String
    let generation: UUID?
    let id: String?

    init?(_ url: URL, scheme: String) {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme == scheme, parts.path.isEmpty, parts.user == nil, parts.password == nil,
              parts.port == nil, parts.fragment == nil, let host = parts.host,
              ["setup", "day", "list", "create", "edit"].contains(host) else { return nil }
        let items = parts.queryItems ?? []
        action = host
        generation = items.first(where: { $0.name == "session" })?.value.flatMap(UUID.init(uuidString:))
        id = items.first(where: { $0.name == "id" })?.value
        guard host == "setup" ? items.isEmpty : (generation != nil &&
              (host == "edit" ? items.count == 2 && id?.isEmpty == false : items.count == 1)) else { return nil }
    }

    static func url(_ action: String, scheme: String, generation: UUID?, id: String? = nil) -> URL {
        var components = URLComponents()
        components.scheme = scheme
        components.host = generation == nil ? "setup" : action
        if let generation {
            components.queryItems = [URLQueryItem(name: "session", value: generation.uuidString)]
            if let id { components.queryItems?.append(URLQueryItem(name: "id", value: id)) }
        }
        return components.url!
    }

    func resolve(_ state: WidgetState, day: LocalDay) -> String {
        if action == "setup" { return state.generation == nil ? "setup" : "day" }
        guard let generation, generation == state.generation else { return "" }
        // 新增只打开 App 编辑器。跨日或快照过期时按本地今天重新查询推荐时段。
        if action == "create" { return "create:" + day.date }
        guard let data = state.display(day).snapshot else { return "day" }
        if action == "list" { return "list" }
        if action == "edit", let id, data.rows.contains(where: { $0.id == id }) { return "edit:" + id }
        return "day"
    }
}
