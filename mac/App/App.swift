import SwiftUI
import WebKit
import WidgetKit

import ServiceManagement
import UserNotifications

@main struct EllaLiveApp: App {
    @NSApplicationDelegateAdaptor(Delegate.self) var delegate
    @AppStorage("desktop") var desktop = true
    @State var login = SMAppService.mainApp.status == .enabled
    var body: some Scene {
        Window("Ella Live", id: "main") { Main() }.defaultSize(width: 1240, height: 780).windowStyle(.hiddenTitleBar)
            .commands { CommandGroup(after: .appSettings) {
                Toggle("Zobrazit na ploše", isOn: $desktop).onChange(of: desktop) { delegate.desktop(desktop) }
                Toggle("Spouštět po přihlášení", isOn: $login).onChange(of: login) { _, on in do { if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() } } catch { login = SMAppService.mainApp.status == .enabled } }
            } }
    }
}
struct Main: View {
    @Environment(\.openWindow) var openWindow; @Environment(\.dismissWindow) var dismissWindow
    var body: some View { Web(hash: UserDefaults.standard.string(forKey: "hash") ?? "").frame(minWidth: 420, minHeight: 560).ignoresSafeArea().onAppear {
        WidgetCenter.shared.reloadAllTimelines(); Delegate.open = { openWindow(id: "main") }
        if Delegate.atLogin { Delegate.atLogin = false; dismissWindow(id: "main") } // after login only the desktop panel
    } }
}
final class Delegate: NSObject, NSApplicationDelegate {
    static var open: () -> Void = {}; static var atLogin = false
    var panel: NSWindow?
    func applicationWillFinishLaunching(_ n: Notification) { NSApp.applicationIconImage = NSWorkspace.shared.icon(forFile: Bundle.main.bundlePath) /* the Dock may remember an older icon */; UNUserNotificationCenter.current().delegate = Bridge.shared; let e = NSAppleEventManager.shared().currentAppleEvent; Self.atLogin = e?.eventID == kAEOpenApplication && e?.paramDescriptor(forKeyword: keyAEPropData)?.enumCodeValue == keyAELaunchedAsLogInItem }
    func applicationDidFinishLaunching(_ n: Notification) { desktop(UserDefaults.standard.object(forKey: "desktop") as? Bool ?? true) }
    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows v: Bool) -> Bool { Self.open(); return true }
    /// A live 3D panel lying on the desktop: above the icons, below every normal window, on all spaces.
    func desktop(_ on: Bool) {
        guard on else { panel?.orderOut(nil); panel?.contentView = nil; panel = nil; return }
        guard panel == nil, let v = NSScreen.main?.visibleFrame else { return }
        let size = NSSize(width: 420, height: 270), w = NSWindow(contentRect: NSRect(x: v.maxX - size.width - 20, y: v.maxY - size.height - 20, width: size.width, height: size.height), styleMask: [.borderless, .resizable], backing: .buffered, defer: false)
        w.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) + 1); w.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]; w.isOpaque = false; w.backgroundColor = .clear; w.hasShadow = true; w.isReleasedWhenClosed = false; w.minSize = NSSize(width: 300, height: 200); w.title = "Ella na ploše"
        let box = NSView(); box.wantsLayer = true; box.layer?.cornerRadius = 20; box.layer?.cornerCurve = .continuous; box.layer?.masksToBounds = true; box.layer?.backgroundColor = NSColor(red: 0.047, green: 0.063, blue: 0.09, alpha: 1).cgColor
        for s in [Web.make("mini"), Grip()] { s.frame = box.bounds; s.autoresizingMask = [.width, .height]; box.addSubview(s) }
        w.contentView = box; w.setFrameAutosaveName("desktop"); w.orderFrontRegardless(); panel = w
    }
}
/// Covers the panel: drag moves it, a double click opens the app.
final class Grip: NSView {
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func mouseDown(with e: NSEvent) { if e.clickCount == 2 { NSApp.activate(); Delegate.open() } else { window?.performDrag(with: e) } }
}
/// Serves the bundled web part from its own scheme, so fetch() and modules work.
final class Files: NSObject, WKURLSchemeHandler {
    let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json", "jpg": "image/jpeg", "glb": "model/gltf-binary", "woff2": "font/woff2", "woff": "font/woff"]
    func webView(_ w: WKWebView, start t: WKURLSchemeTask) {
        let u = t.request.url!, f = Bundle.main.resourceURL!.appendingPathComponent("dist").appendingPathComponent(u.path)
        guard !u.path.contains(".."), let d = try? Data(contentsOf: f) else { t.didFailWithError(URLError(.fileDoesNotExist)); return }
        t.didReceive(HTTPURLResponse(url: u, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": types[f.pathExtension] ?? "application/octet-stream", "Content-Length": "\(d.count)"])!); t.didReceive(d); t.didFinish()
    }
    func webView(_ w: WKWebView, stop t: WKURLSchemeTask) {}
}
/// window.Native for the web part, same calls as on Android (the wallpaper goes to every display).
final class Bridge: NSObject, UNUserNotificationCenterDelegate, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate {
    static let shared = Bridge()
    /// A click opens the stream, or the app when the session is not broadcast.
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async { let s = r.notification.request.content.userInfo["url"] as? String ?? ""; await MainActor.run { if let u = URL(string: s), u.scheme == "https" { NSWorkspace.shared.open(u) } else { NSApp.activate(); Delegate.open() } } }
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }
    static let js = "window.Native=Object.fromEntries(['load','remind','wallpaper'].map(n=>[n,(...a)=>webkit.messageHandlers.native.postMessage([n,...a])]))"
    static func url(_ key: String) -> URL? {
        let f = "https://www.f1academy.com/Racing-Series"
        switch key {
        case "news": return URL(string: "https://news.google.com/rss/search?q=%22Ella+H%C3%A4kkinen%22&hl=en-US&gl=US&ceid=US:en")
        case "calendar": return URL(string: f + "/Calendar")
        case "standings": return URL(string: f + "/Standings/Driver")
        default: return key.wholeMatch(of: /results:([0-9]{1,5})/).flatMap { URL(string: f + "/Results?raceid=\($0.1)") }
        }
    }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let a = m.body as? [Any], let name = a.first as? String, let w = m.webView else { return }
        switch name {
        case "load":
            guard a.count > 2, let id = a[1] as? Int, let key = a[2] as? String else { return }
            Task { @MainActor in
                var text: Any = NSNull()
                if let u = Self.url(key) { var r = URLRequest(url: u, timeoutInterval: 20); r.setValue("Mozilla/5.0", forHTTPHeaderField: "User-Agent")
                    if let (d, x) = try? await URLSession.shared.data(for: r), (x as? HTTPURLResponse)?.statusCode == 200 { text = String(decoding: d, as: UTF8.self) } }
                _ = try? await w.callAsyncJavaScript("extDone(id, text)", arguments: ["id": id, "text": text], contentWorld: .page)
            }
        case "remind":
            guard let s = a.last as? String, let l = try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? [[String: Any]] else { return }
            Task { @MainActor in
                let n = UNUserNotificationCenter.current(); n.removeAllPendingNotificationRequests(); if l.isEmpty { return }
                guard (try? await n.requestAuthorization(options: [.alert, .sound])) == true else { _ = try? await w.evaluateJavaScript("remindDenied()"); return }
                for x in l { guard let at = x["at"] as? Double else { continue }; let c = UNMutableNotificationContent(); c.title = x["title"] as? String ?? ""; c.body = x["body"] as? String ?? ""; c.sound = .default; c.userInfo = ["url": x["url"] as? String ?? ""]
                    try? await n.add(UNNotificationRequest(identifier: "\(at)-\(c.title)", content: c, trigger: UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: Date(timeIntervalSince1970: at / 1000)), repeats: false))) }
            }
        case "wallpaper":
            guard a.count > 1, let k = a[1] as? String, ["s21", "sauto", "sdetail"].contains(k), let u = Bundle.main.resourceURL?.appendingPathComponent("dist/wall/\(k).jpg") else { return }
            do { for s in NSScreen.screens { try NSWorkspace.shared.setDesktopImageURL(u, for: s, options: [:]) } } catch { NSAlert(error: error).runModal() }
        default: break
        }
    }
    /// Articles open in the browser, never inside the app.
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { if let u = a.request.url, u.scheme == "https" { NSWorkspace.shared.open(u) }; return nil }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy { a.targetFrame == nil || a.request.url?.scheme == "ella" ? .allow : .cancel }
}
struct Web: NSViewRepresentable {
    let hash: String
    static func make(_ hash: String) -> WKWebView {
        let c = WKWebViewConfiguration(); c.setURLSchemeHandler(Files(), forURLScheme: "ella"); c.userContentController.add(Bridge.shared, name: "native"); c.userContentController.addUserScript(WKUserScript(source: Bridge.js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let w = WKWebView(frame: .zero, configuration: c); w.uiDelegate = Bridge.shared; w.navigationDelegate = Bridge.shared; w.underPageBackgroundColor = NSColor(red: 0.047, green: 0.063, blue: 0.09, alpha: 1)
        w.load(URLRequest(url: URL(string: "ella://app/index.html" + (hash.isEmpty ? "" : "#" + hash))!)); return w
    }
    func makeNSView(context: Context) -> WKWebView { Self.make(hash) }
    func updateNSView(_ w: WKWebView, context: Context) {}
}
