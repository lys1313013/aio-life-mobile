import Foundation

struct WidgetMenu: Decodable {
    struct Meta: Decodable { let menuId: String }
    let meta: Meta
    let path: String
    let children: [WidgetMenu]?

    // 与 Android 一样检查移动和 Web 菜单树，包含二级锁的全部来源菜单。
    static func verify(locks: [String], trees: [WidgetMenu], bindings: [String]) throws {
        let time: Set<String> = ["/time/time-tracker", "/time/timeTracker"]
        let sources = time.union(["/time/dashboard", "/record/exercise", "/profile/category-management"])
        guard sources.isDisjoint(with: bindings) else { throw WidgetFailure.locked }
        if locks.isEmpty { return }
        let ids = Set(locks)
        var unknown = ids
        var found = false
        func visit(_ menu: WidgetMenu, inherited: Bool) throws {
            let path = menu.path, id = menu.meta.menuId
            guard !path.isEmpty, !id.isEmpty else { throw WidgetFailure.locked }
            unknown.remove(id)
            let locked = inherited || ids.contains(id)
            if locked && sources.contains(where: { $0 == path || $0.hasPrefix(path + "/") }) {
                throw WidgetFailure.locked
            }
            if time.contains(path) { found = true }
            for item in menu.children ?? [] { try visit(item, inherited: locked) }
        }
        for menu in trees { try visit(menu, inherited: false) }
        guard found, unknown.isEmpty else { throw WidgetFailure.locked }
    }
}

struct WidgetCredentials: Codable, Equatable {
    let base: String
    let token: String

    init(base: String, token: String) throws {
        guard let url = URLComponents(string: base), url.scheme == "https", url.host?.isEmpty == false,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              !token.isEmpty, !token.contains(where: { $0.isWhitespace }) else { throw WidgetFailure.invalid }
        self.base = base
        self.token = token
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

final class WidgetAPI {
    private struct Visuals: Decodable {
        let cards: [String: TimeVisual]
        let bindingRequiredPaths: [String]?
    }
    private struct Status: Decodable { let code: Int }
    private struct Payload<Value: Decodable>: Decodable { let data: Value }
    private let session: URLSession
    private let credentials: WidgetCredentials
    private let current: () -> Bool
    private let deadline = ProcessInfo.processInfo.systemUptime + 20

    init(_ credentials: WidgetCredentials, configuration: URLSessionConfiguration = .ephemeral,
         current: @escaping () -> Bool) {
        self.credentials = credentials
        self.current = current
        configuration.httpShouldSetCookies = false
        configuration.httpCookieStorage = nil
        configuration.urlCache = nil
        configuration.urlCredentialStorage = nil
        configuration.timeoutIntervalForResource = 10
        session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)
    }

    deinit { session.invalidateAndCancel() }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        try Task.checkCancellation()
        guard current() else { throw WidgetFailure.superseded }
        let remaining = deadline - ProcessInfo.processInfo.systemUptime
        guard remaining > 0, let url = URL(string: credentials.base + path), url.scheme == "https"
        else { throw WidgetFailure.unavailable }
        var request = URLRequest(url: url, timeoutInterval: min(remaining, 8))
        request.setValue("Bearer " + credentials.token, forHTTPHeaderField: "Authorization")
        let (bytes, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw WidgetFailure.invalid }
        if http.statusCode == 401 { throw WidgetFailure.signedOut }
        if http.statusCode == 403 { throw WidgetFailure.locked }
        let decoder = JSONDecoder()
        let status = try decoder.decode(Status.self, from: bytes)
        if status.code == 2001 { throw WidgetFailure.locked }
        guard (200...299).contains(http.statusCode), status.code == 0 else { throw WidgetFailure.invalid }
        return try decoder.decode(Payload<T>.self, from: bytes).data
    }

    func authorize() async throws -> TimeVisual? {
        let locks: [String] = try await get("/auth/secondary-lock/menus")
        var trees = [WidgetMenu]()
        if !locks.isEmpty {
            trees = try await get("/menu/all?client=mobile")
            let web: [WidgetMenu] = try await get("/menu/all?client=web")
            trees += web
        }
        let visuals: Visuals = try await get("/menu/visuals?client=mobile")
        try WidgetMenu.verify(locks: locks, trees: trees, bindings: visuals.bindingRequiredPaths ?? [])
        return visuals.cards["section.time"]
    }

    func fetch(_ day: LocalDay, visual: TimeVisual?, foreground: String?) async throws -> TimeDay {
        let categories: [TimeCategory] = try await get("/timeTrackerCategory/all")
        let slots: [TimeSlot]
        if let json = foreground, !json.isEmpty {
            slots = try JSONDecoder().decode([TimeSlot].self, from: Data(json.utf8))
        } else {
            slots = try await get("/timeRecord/query?date=" + day.date)
        }
        let now = LocalDay()
        guard day.matches(now) else { throw WidgetFailure.superseded }
        return try TimeDay(now, authorizedAt: day.now, slots: slots, categories: categories, visual: visual)
    }
}
