import UIKit
import Foundation
import WidgetKit
import unimoduleAioDesktopWidget

enum WidgetHost {
    private static let lock = NSLock()
    private static var pending: TimeLink?

    static func receive(_ contexts: Set<UIOpenURLContext>) {
        guard let link = contexts.compactMap({ TimeLink($0.url, scheme: WidgetStore.scheme) }).first else { return }
        lock.lock()
        pending = link
        lock.unlock()
        AioDesktopWidget.notifyLink()
    }

    private static func take() -> TimeLink? {
        lock.lock()
        defer { lock.unlock() }
        defer { pending = nil }
        return pending
    }

    private static func reload() {
        WidgetCenter.shared.reloadTimelines(ofKind: WidgetStore.kind)
    }

    private static func checkWidgets() {
        guard let owner = WidgetStore.read().generation else { return }
        WidgetCenter.shared.getCurrentConfigurations { result in
            guard case .success(let widgets) = result else { return }
            let found = widgets.contains { $0.kind == WidgetStore.kind }
            try? WidgetStore.checkInstallation(owner: owner, present: found)
        }
    }

    static func command(_ method: String, _ value: String, _ base: String) -> String {
        do {
            switch method {
            case "take":
                guard let link = take() else { return "" }
                return link.resolve(WidgetStore.read(), day: LocalDay())
            case "disable", "clear":
                _ = take()
                try WidgetStore.disable(method == "clear" ? .signedOut : .disabled)
                reload()
                return "disabled"
            case "status":
                let state = WidgetStore.read()
                return state.generation == nil ? state.status.rawValue : "enabled"
            case "enable":
                try WidgetStore.enable(WidgetCredentials(base: base, token: value))
                checkWidgets()
            case "session":
                if try WidgetStore.reconcile(base, token: value) { reload() }
                checkWidgets()
            case "write", "sync", "security": break
            default: return "error"
            }
            guard let request = try WidgetStore.begin(force: method != "session", security: method == "security")
            else { return "idle" }
            if method == "security" || method == "enable" { reload() }
            let rows = method == "sync" ? value : nil
            Task {
                await WidgetStore.refresh(request, foreground: rows)
                reload()
            }
            return "enabled"
        } catch { return "error" }
    }
}
