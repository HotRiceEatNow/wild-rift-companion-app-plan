import WebKit

/// Serves the bundled page to the web view.
final class Site: NSObject, WKURLSchemeHandler {
    static let scheme = "draft", start = URL(string: "draft://app/index.html")!
    static let folder = Bundle.main.bundleURL.appendingPathComponent("site")
    private let types = ["html": "text/html", "js": "text/javascript", "json": "application/json", "webp": "image/webp"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let name = task.request.url?.lastPathComponent ?? "", ext = (name as NSString).pathExtension
        guard let type = types[ext], let data = try? Data(contentsOf: Site.folder.appendingPathComponent(name)) else {
            task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 404, httpVersion: nil, headerFields: nil)!); task.didFinish(); return
        }
        task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type.hasPrefix("image") ? type : type + "; charset=utf-8", "Content-Length": "\(data.count)"])!)
        task.didReceive(data); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
