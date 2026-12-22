import UIKit

public final class AioExternalLink {
    public static func web(_ value: String) -> Bool {
        guard let url = URL(string: value), url.scheme?.lowercased() == "https",
              url.host?.isEmpty == false, url.user == nil, url.password == nil else { return false }
        return open(url)
    }

    public static func book(_ bookId: String) -> Bool {
        guard bookId.range(of: #"^[A-Za-z0-9_-]+$"#, options: .regularExpression) != nil,
              let url = URL(string: "weread://reading?bId=\(bookId)&style=1") else { return false }
        return open(url)
    }

    private static func open(_ url: URL) -> Bool {
        let launch = {
            guard UIApplication.shared.canOpenURL(url) else { return false }
            UIApplication.shared.open(url)
            return true
        }
        return Thread.isMainThread ? launch() : DispatchQueue.main.sync(execute: launch)
    }
}
