import Foundation
import Security

enum WidgetStore {
    static let kind = "AioTodayTime"
    static let scheme = Bundle.main.object(forInfoDictionaryKey: "AIOTimeScheme") as? String ?? "aiolife.time"
    // App Group 同时是 Keychain 访问组，不把凭据或接口地址放进共享文件。
    private static let group = "group." + scheme

    private static var key: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: kind,
         kSecAttrAccessGroup as String: group, kSecUseDataProtectionKeychain as String: true]
    }

    private static func credentials(_ generation: UUID) throws -> WidgetCredentials {
        var query = key
        query[kSecAttrAccount as String] = generation.uuidString
        query[kSecReturnData as String] = true
        var value: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &value) == errSecSuccess,
              let bytes = value as? Data else { throw WidgetFailure.unavailable }
        return try JSONDecoder().decode(WidgetCredentials.self, from: bytes)
    }

    private static func forget() throws {
        let result = SecItemDelete(key as CFDictionary)
        guard result == errSecSuccess || result == errSecItemNotFound else { throw WidgetFailure.unavailable }
    }

    // 原子替换快照文件时 inode 会变化，独立锁文件负责 App、Intent、TimelineProvider 间的互斥。
    private static func access<T>(write: Bool = true, _ body: (inout WidgetState) throws -> T) throws -> T {
        guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
        else { throw WidgetFailure.unavailable }
        let fd = open(container.appendingPathComponent("time.lock").path, O_CREAT | O_RDWR, 0o600)
        guard fd >= 0 else { throw WidgetFailure.unavailable }
        defer { close(fd) }
        guard flock(fd, LOCK_EX) == 0 else { throw WidgetFailure.unavailable }
        defer { flock(fd, LOCK_UN) }
        let file = container.appendingPathComponent("time.json")
        let bytes = FileManager.default.fileExists(atPath: file.path) ? try Data(contentsOf: file) : nil
        var state = try bytes.map { try JSONDecoder().decode(WidgetState.self, from: $0) } ?? WidgetState()
        let result = try body(&state)
        if !write { return result }
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let encoded = try encoder.encode(state)
        if encoded != bytes {
            try encoded.write(to: file, options: [.atomic, .completeFileProtection])
        }
        return result
    }

    static func read() -> WidgetState {
        do {
            return try access(write: false) { state in
                if let generation = state.generation { _ = try credentials(generation) }
                return state.display(LocalDay())
            }
        } catch { return WidgetState(status: .unavailable) }
    }

    static func disable(_ status: DisplayState) throws {
        try access { state in
            state = WidgetState(status: status)
            try forget()
        }
    }

    static func enable(_ credentials: WidgetCredentials) throws {
        try access { state in
            let generation = UUID()
            try forget()
            var query = key
            query[kSecAttrAccount as String] = generation.uuidString
            query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            query[kSecValueData as String] = try JSONEncoder().encode(credentials)
            guard SecItemAdd(query as CFDictionary, nil) == errSecSuccess else { throw WidgetFailure.unavailable }
            state = WidgetState(status: .loading, generation: generation)
        }
    }

    static func reconcile(_ base: String, token: String) throws -> Bool {
        try access { state in
            if let generation = state.generation {
                if !token.isEmpty, let current = try? credentials(generation),
                   current.base == base, current.token == token { return false }
                try forget()
            } else if !token.isEmpty && state.status != .signedOut { return false }
            let status: DisplayState = token.isEmpty ? .signedOut : .disabled
            if state.status == status { return false }
            state = WidgetState(status: status)
            return true
        }
    }

    struct Request {
        let revision: UUID
        let day: LocalDay
        let credentials: WidgetCredentials
    }

    // 在收到写入或权限变化通知的当下使旧请求失效，网络等待期间不持锁。
    static func begin(force: Bool = false, security: Bool = false, owner: UUID? = nil) throws -> Request? {
        try access { state in
            let day = LocalDay()
            guard let generation = state.generation, owner == nil || owner == generation,
                  let revision = state.begin(day, force: force, security: security) else { return nil }
            return Request(revision: revision, day: day, credentials: try credentials(generation))
        }
    }

    static func checkInstallation(owner: UUID, present: Bool) throws {
        try access { state in
            guard owner == state.generation else { return }
            if present {
                state.installed = true
            } else if state.installed {
                // 允许在添加前先开启展示。曾经添加、现在已全部移除时撤销授权。
                state = WidgetState()
                try forget()
            }
        }
    }

    static func refresh(_ request: Request, foreground: String? = nil) async {
        let api = WidgetAPI(request.credentials) {
            request.day.matches(LocalDay()) && (try? access(write: false) { $0.revision }) == request.revision
        }
        var authorized = false
        let result: Result<TimeDay, WidgetFailure>
        do {
            let visual = try await api.authorize()
            authorized = true
            let data = try await api.fetch(request.day, visual: visual, foreground: foreground)
            result = .success(data)
        } catch {
            result = .failure(error as? WidgetFailure ?? .unavailable)
        }
        try? access { state in
            guard state.revision == request.revision else { return }
            state.finish(request.revision, result: result, authorized: authorized, day: LocalDay())
            if state.generation == nil { try forget() }
        }
    }
}
