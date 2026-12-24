import SwiftUI
import WebKit

// WKWebView container. sur://localhost is served by SurSchemeHandler below:
//   - the bundled interface in www/ (staged by sur/ios/build-unsigned.sh via
//     sur/tools/stage-interface.sh, copied into the .app as a folder
//     reference, see project.yml) — the whole app ships in the binary, as
//     Apple 2.5.2 requires;
//   - /sw.js as a no-op (a service worker must not outrank the native shell).
// Executable interface remains bundled; only authenticated exercise data may be served.
@main struct MeTABolicApp: App {
    var body: some Scene { WindowGroup { WebView() } }
}

struct WebView: UIViewRepresentable {
    // Retains the scheme handler for the web view's lifetime.
    @Environment(\.scenePhase) private var phase
    final class Coordinator {
        let handler: SurSchemeHandler
        let health = HealthBridge()
        let client: SurContentClient?
        var worker: Task<Void,Never>?
        init() {
            let store = SurContentStore.installed()
            handler = SurSchemeHandler(exercise: store?.selected()?.0.object)
            client = store.map { SurContentClient(store: $0) }
        }
        func setActive(_ active: Bool) {
            if !active { worker?.cancel(); worker = nil; return }
            guard worker == nil, let client = client else { return }
            worker = Task { await client.check() }
        }
    }
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(context.coordinator.handler, forURLScheme: "sur")
        // Health bridge: shim at document start (before app modules run),
        // native replies via window.__surHealthResolve. See HEALTH-BRIDGE.md.
        if let shimURL = Bundle.main.url(forResource: "health-shim", withExtension: "js"),
           let shim = try? String(contentsOf: shimURL, encoding: .utf8) {
            config.userContentController.addUserScript(WKUserScript(
                source: shim, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.add(context.coordinator.health, name: "surHealth")
        let view = WKWebView(frame: .zero, configuration: config)
        context.coordinator.health.webView = view
        view.accessibilityIdentifier = "metabolic-factory-webview"
        view.allowsBackForwardNavigationGestures = true
        view.load(URLRequest(url: URL(string: "sur://localhost/index.html")!))
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.setActive(phase == .active)
    }
    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        coordinator.setActive(false)
        view.configuration.userContentController.removeScriptMessageHandler(forName: "surHealth")
    }
}

// All handler state is touched on the main queue only: WebKit calls
// start/stop there,.
final class SurSchemeHandler: NSObject, WKURLSchemeHandler {
    private var stopped = Set<ObjectIdentifier>()
    private let exercise: Data?
    init(exercise: Data? = nil) { self.exercise = exercise; super.init() }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.scheme == "sur", url.host == "localhost", url.port == nil, url.user == nil, url.password == nil else {
            let fallback = task.request.url ?? URL(string: "sur://localhost/")!
            return send(task, url: fallback, status: 404,
                        mime: "text/plain; charset=utf-8", data: Data("not found".utf8))
        }
        let method = task.request.httpMethod ?? "GET"
        guard method == "GET" || method == "HEAD" else {
            return send(task, url: url, status: 405, mime: "text/plain; charset=utf-8",
                        data: Data("method not allowed".utf8))
        }
        // Decoded, traversal-checked path components. Anything empty, ".",
        // "..", or containing a backslash/NUL is rejected outright, so a
        // request can never escape www/.
        var path = url.path.removingPercentEncoding ?? url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        guard path.hasPrefix("/") else { return notFound(task, url) }
        let parts = path.dropFirst().split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        guard !parts.isEmpty,
              parts.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".."
                  && !$0.contains("\\") && !$0.contains("\0") })
        else { return notFound(task, url) }

        if parts == ["exercises.json"], let exercise = exercise {
            return send(task, url: url, status: 200, mime: "application/json; charset=utf-8", data: exercise, dataOnly: true)
        }
        if parts == ["sw.js"] {
            // app.js registers ./sw.js because the host is localhost; an
            // empty worker with no fetch handler changes nothing.
            return send(task, url: url, status: 200,
                        mime: "text/javascript; charset=utf-8",
                        data: Data("// SUR native container: no service worker.\n".utf8))
        }
        serveBundled(task, url: url, parts: parts)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task as AnyObject)
        stopped.insert(id)
        _ = id
    }

    private func serveBundled(_ task: WKURLSchemeTask, url: URL, parts: [String]) {
        guard let resources = Bundle.main.resourceURL else { return notFound(task, url) }
        let root = resources.appendingPathComponent("www", isDirectory: true).standardizedFileURL
        var file = root
        for part in parts { file = file.appendingPathComponent(part) }
        file = file.resolvingSymlinksInPath().standardizedFileURL
        // Belt and braces on top of the component check (symlinks etc.).
        guard file.path.hasPrefix(root.path + "/") else { return notFound(task, url) }
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: file.path, isDirectory: &isDirectory),
              !isDirectory.boolValue,
              let data = try? Data(contentsOf: file)
        else { return notFound(task, url) }
        send(task, url: url, status: 200, mime: mime(for: parts.last ?? ""), data: data)
    }


    private func notFound(_ task: WKURLSchemeTask, _ url: URL) {
        send(task, url: url, status: 404, mime: "text/plain; charset=utf-8",
             data: Data("not found".utf8))
    }

    private func send(_ task: WKURLSchemeTask, url: URL, status: Int, mime: String, data: Data, dataOnly: Bool = false) {
        // Calling a task WebKit has stopped throws; never touch it again.
        guard !stopped.contains(ObjectIdentifier(task as AnyObject)) else { return }
        var headers = ["Content-Type": mime,
                       "Content-Length": String(data.count),
                       "Cache-Control": "no-store"]
        if dataOnly { headers["X-Content-Type-Options"] = "nosniff"; headers["Content-Security-Policy"] = "default-src 'none'" }
        guard let response = HTTPURLResponse(url: url, statusCode: status,
                                             httpVersion: "HTTP/1.1", headerFields: headers)
        else { return task.didFailWithError(URLError(.badServerResponse)) }
        task.didReceive(response)
        if task.request.httpMethod != "HEAD" { task.didReceive(data) }
        task.didFinish()
    }

    private func mime(for name: String) -> String {
        switch (name as NSString).pathExtension.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "webmanifest": return "application/manifest+json; charset=utf-8"
        case "svg": return "image/svg+xml; charset=utf-8"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}
