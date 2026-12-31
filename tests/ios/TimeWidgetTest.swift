import Foundation

// 使用 .invalid 和独立 URLProtocol，测试期间不读取真实凭据或访问业务服务。
private final class MockAPI: URLProtocol {
    static var responses = [String: (Int, String)]()
    static var calls = [String]()
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        let url = request.url!
        precondition(url.host == "example.invalid")
        precondition(request.httpMethod == "GET")
        precondition(request.value(forHTTPHeaderField: "Authorization") == "Bearer fixture")
        let path = url.path + (url.query.map { "?" + $0 } ?? "")
        MockAPI.calls.append(path)
        guard let (status, body) = MockAPI.responses[path] else { fatalError("未声明请求 " + path) }
        let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!
        client!.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client!.urlProtocol(self, didLoad: Data(body.utf8))
        client!.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

private func reject(_ body: () throws -> Void) {
    do { try body(); fatalError("应拒绝无效数据") } catch {}
}

@main
struct TimeWidgetTests {
    static func main() async throws {
        let zone = TimeZone(identifier: "Asia/Shanghai")!
        let now = ISO8601DateFormatter().date(from: "2026-12-25T05:00:00Z")!
        let day = LocalDay(now, zone: zone)
        precondition(day.minute == 780 && day.date == "2026-12-25")
        let categories = [
            TimeCategory(id: "p", parentId: nil, name: "学习", color: "#112233", icon: nil),
            TimeCategory(id: "c", parentId: "p", name: "阅读", color: "#445566", icon: "lucide:book"),
        ]
        func slot(_ id: String, _ start: Int, _ end: Int, date: String = day.date) -> TimeSlot {
            TimeSlot(id: id, categoryId: "c", date: date, startMinute: start, endMinute: end)
        }
        func summary(_ slots: [TimeSlot]) throws -> TimeDay {
            try TimeDay(day, authorizedAt: now, slots: slots, categories: categories, visual: nil)
        }
        let empty = try summary([])
        precondition(empty.total == 0 && empty.rows.isEmpty)
        let id = "9223372036854775807", lunch = slot(id, 720, 750)
        let single = try summary([lunch])
        precondition(single.gap == 749 && single.total == 31 && single.rows.first?.id == id)
        precondition(single.rows[0].path == "学习 / 阅读" && single.rows[0].color == "#445566")
        precondition(single.groups[0].name == "学习" && single.groups[0].color == "#112233")
        let many = try summary([lunch, slot("late", 1390, 1413)] + (0...150).map { slot(String($0), $0, $0) })
        precondition(many.rows.count == 153 && many.total == 206 && many.gap == 598 && many.rows[0].id == "late")
        let overlap = try summary([lunch, slot("overlap", 750, 840)])
        precondition(overlap.gap == 720 && TimeDay.duration(749) == "12h29m")
        let full = try summary([slot("all", 0, 1439)])
        precondition(full.total == 1440 && full.gap == 0 && TimeDay.clock(1439) == "23:59")
        reject { _ = try summary([lunch, lunch]) }
        reject { _ = try summary([slot("x", 0, 1440)]) }
        reject { _ = try summary([slot("x", 1, 0)]) }
        reject { _ = try summary([slot("x", 0, 0, date: "2026-12-24")]) }
        reject { _ = try JSONDecoder().decode(TimeSlot.self, from: Data(#"{"id":4,"date":"2026-12-25","startMinute":0,"endMinute":1}"#.utf8)) }
        let expired = LocalDay(now.addingTimeInterval(2400), zone: zone)
        precondition(!single.valid(expired) && !single.valid(LocalDay(now, zone: TimeZone(secondsFromGMT: 0)!)))
        let late = LocalDay(day.midnight.addingTimeInterval(-30), zone: zone)
        let night = try TimeDay(late, authorizedAt: late.now, slots: [lunch], categories: categories, visual: nil)
        precondition(night.expires == day.midnight && !night.valid(LocalDay(day.midnight, zone: zone)))
        print("时长、分类、边界、跨日和时区通过")

        let owner = UUID()
        var state = WidgetState(status: .ready, generation: owner, snapshot: many)
        let scheme = "app.time"
        func resolve(_ action: String, _ item: String? = nil, generation: UUID = owner) -> String {
            let url = TimeLink.url(action, scheme: scheme, generation: generation, id: item)
            return TimeLink(url, scheme: scheme)!.resolve(state, day: day)
        }
        precondition(resolve("create") == "create:2026-12-25" && resolve("edit", id) == "edit:" + id)
        let createURL = TimeLink.url("create", scheme: scheme, generation: owner)
        let create = TimeLink(createURL, scheme: scheme)!
        let tomorrow = LocalDay(day.midnight, zone: zone)
        precondition(create.resolve(state, day: tomorrow) == "create:2026-12-26")
        precondition(resolve("create", generation: UUID()).isEmpty)
        precondition(resolve("edit", "other") == "day" && resolve("day", generation: UUID()).isEmpty)
        for value in ["app.time://admin", "app.time://day", "other://setup", "app.time://setup?route=x"] {
            precondition(TimeLink(URL(string: value)!, scheme: scheme) == nil)
        }
        precondition(resolve("list") == "list" && resolve("list", generation: UUID()).isEmpty)
        precondition(TimeLink(URL(string: "app.time://list?id=1")!, scheme: scheme) == nil)
        let old = state.begin(day, force: true, security: false)!
        let newest = state.begin(day, force: true, security: false)!
        state.finish(newest, result: .success(single), authorized: true, day: day)
        state.finish(old, result: .success(many), authorized: true, day: day)
        precondition(state.snapshot?.total == 31)
        let failed = state.begin(day, force: true, security: false)!
        state.finish(failed, result: .failure(.invalid), authorized: true, day: day)
        precondition(state.snapshot != nil && state.display(expired).snapshot == nil)
        let check = state.begin(day, force: true, security: true)!
        precondition(state.snapshot == nil)
        state.finish(check, result: .failure(.locked), authorized: false, day: day)
        state.finish(old, result: .success(many), authorized: true, day: day)
        precondition(state.generation == nil && state.snapshot == nil && state.status == .locked)
        print("点击、全部记录、权限过期、乱序响应和清理通过")

        let trees = try JSONDecoder().decode([WidgetMenu].self, from: Data("""
        [{"path":"/finance","meta":{"menuId":"other"}},
         {"path":"/time","meta":{"menuId":"parent"},"children":[{"path":"/time/time-tracker","meta":{"menuId":"leaf"}}]}]
        """.utf8))
        try WidgetMenu.verify(locks: ["other"], trees: trees, bindings: [])
        for locked in ["parent", "leaf", "unknown"] {
            reject { try WidgetMenu.verify(locks: [locked], trees: trees, bindings: []) }
        }
        for path in ["/record/exercise", "/time/dashboard", "/profile/category-management", "/time/timeTracker"] {
            reject { try WidgetMenu.verify(locks: [], trees: [], bindings: [path]) }
        }
        try await testAPI()
        print("二级锁、账号绑定、HTTPS、响应契约和模拟联网通过")
    }

    static func testAPI() async throws {
        for base in ["http://example.invalid", "https://user@example.invalid", "https://example.invalid/?path=x"] {
            reject { _ = try WidgetCredentials(base: base, token: "fixture") }
        }
        let account = try WidgetCredentials(base: "https://example.invalid/api", token: "fixture")
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockAPI.self]
        let api = WidgetAPI(account, configuration: config, current: { true })
        let day = LocalDay()
        let lock = "/api/auth/secondary-lock/menus"
        MockAPI.responses = [
            lock: (200, #"{"code":0,"data":["other"]}"#),
            "/api/menu/all?client=mobile": (200, #"{"code":0,"data":[{"path":"/finance","meta":{"menuId":"other"}}]}"#),
            "/api/menu/all?client=web": (200, #"{"code":0,"data":[{"path":"/time/timeTracker","meta":{"menuId":"time"}}]}"#),
            "/api/menu/visuals?client=mobile": (200, #"{"code":0,"data":{"cards":{"section.time":{"icon":"mdi:history"}}}}"#),
            "/api/timeTrackerCategory/all": (200, #"{"code":0,"data":[]}"#),
            "/api/timeRecord/query?date=" + day.date: (200, #"{"code":0,"data":[]}"#)
        ]
        let visual = try await api.authorize()
        let dayResult = try await api.fetch(day, visual: visual, foreground: nil)
        precondition(visual?.icon == "mdi:history" && dayResult.rows.isEmpty && MockAPI.calls.count == 6)
        let foreground = "[{\"date\":\"\(day.date)\",\"id\":\"1\",\"startMinute\":0,\"endMinute\":3}]"
        let synced = try await api.fetch(day, visual: visual, foreground: foreground)
        precondition(synced.total == 4 && MockAPI.calls.count == 7)
        for (status, body, expected) in [(401, "", WidgetFailure.signedOut), (403, "", .locked),
                                         (200, #"{"code":2001}"#, .locked), (500, #"{"code":0,"data":[]}"#, .invalid)] {
            MockAPI.responses[lock] = (status, body)
            do { _ = try await api.authorize(); fatalError("未拒绝异常响应") }
            catch let error as WidgetFailure { precondition(error == expected) }
        }
    }
}
