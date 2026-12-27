import Foundation

// 由本地宿主安装处理器。标准基座没有扩展和共享容器，不能误报启用成功。
public final class AioDesktopWidget {
    public static var handler: ((String, String, String) -> String)?
    private static var listener: (() -> Void)?

    public static func call(_ method: String, _ value: String, _ base: String) -> String {
        handler?(method, value, base) ?? "unavailable"
    }

    public static func listen(_ callback: @escaping () -> Void) {
        DispatchQueue.main.async { listener = callback }
    }

    public static func notifyLink() {
        DispatchQueue.main.async { listener?() }
    }
}
