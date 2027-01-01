import Foundation
struct Race: Decodable { let s: String, id: String?, name: String, circuit: String, from: String, to: String, tentative: Bool?; var f1a: Bool { s == "F1A" }; var start: Date { day(from) }; var end: Date { day(to) } }
struct Cal: Decodable { let races: [Race] }
struct Live { var pos: Int, gap = "", laps = "", ahead = "", behind = "", flag = "", state = "", race = true, done = false }
func day(_ s: String) -> Date { let p = s.split(separator: "-").compactMap { Int($0) }; return Calendar.current.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))! }
func bundled(_ n: String, _ e: String) -> Data { try! Data(contentsOf: Bundle.main.url(forResource: n, withExtension: e)!) }
enum Feed {
    static let races = try! JSONDecoder().decode(Cal.self, from: bundled("calendar", "json")).races
    static let mini = try! JSONDecoder().decode([String: [Double]].self, from: bundled("mini", "json"))
    static func next(_ d: Date) -> Race? { let t = Calendar.current.startOfDay(for: d); return races.first { $0.end >= t } }
    static func weekend(_ d: Date) -> Bool { races.contains { $0.f1a && d > $0.start.addingTimeInterval(-86400) && d < $0.end.addingTimeInterval(2 * 86400) } }
    static let host = "https://f2f3-prod-livetiming.azurewebsites.net/streaming"
    static func enc(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics)! }
    static func snapshot() async -> [String: Any]? {
        do {
            let cd = enc("[{\"name\":\"streaming\"}]"), (d, _) = try await URLSession.shared.data(from: URL(string: "\(host)/negotiate?clientProtocol=2.1&connectionData=\(cd)")!)
            guard let tok = (try JSONSerialization.jsonObject(with: d) as? [String: Any])?["ConnectionToken"] as? String else { return nil }
            let q = "transport=webSockets&clientProtocol=2.1&connectionToken=\(enc(tok))&connectionData=\(cd)", ws = URLSession.shared.webSocketTask(with: URL(string: "\(host.replacingOccurrences(of: "https", with: "wss"))/connect?\(q)")!)
            ws.maximumMessageSize = 8 << 20; ws.resume(); defer { ws.cancel(with: .goingAway, reason: nil) }
            let stop = Task { try await Task.sleep(for: .seconds(15)); ws.cancel(with: .goingAway, reason: nil) }; defer { stop.cancel() }
            while true {
                guard case .string(let s) = try await ws.receive(), let m = try JSONSerialization.jsonObject(with: Data(s.utf8)) as? [String: Any] else { continue }
                if m["S"] != nil { _ = try await URLSession.shared.data(from: URL(string: "\(host)/start?\(q)")!); try await ws.send(.string(#"{"H":"streaming","M":"GetData2","A":["F1 Academy",["data","sessionfeed","trackfeed"]],"I":1}"#)) }
                if let r = m["R"] as? [String: Any] { return r }
            }
        } catch { return nil }
    }
    static func utc(_ s: Any?) -> Date { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"; return f.date(from: String((s as? String ?? "").prefix(19))) ?? .distantPast }
    static func nice(_ s: String) -> String { s.replacingOccurrences(of: " (WCD)", with: "").split(separator: " ", maxSplits: 1).last.map { $0.capitalized } ?? s }
    static func parse(_ r: [String: Any], now: Date = .now) -> Live? {
        guard let d = r["data"] as? [Any], d.count > 2, let l = d[2] as? [String: [String: Any]] else { return nil }
        let ss = r["sessionfeed"] as? [Any], st = (ss?.last as? [String: Any])?["Value"] as? String ?? "", done = st.hasPrefix("Fin"), age = now.timeIntervalSince(max(utc(d[0]), utc(ss?.first)))
        guard st == "Started" || st == "Aborted" || done, age < (done ? 3600 : 900) else { return nil }
        let val = { (o: [String: Any], k: String) in (o[k] as? [String: Any])?["Value"] as? String ?? "" }, name = { (o: [String: Any]) in (o["driver"] as? [String: Any])?["FullName"] as? String ?? "" }
        let all = l.values.sorted { (Int($0["Number"] as? String ?? "") ?? 99) < (Int($1["Number"] as? String ?? "") ?? 99) }
        guard let i = all.firstIndex(where: { name($0).folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).uppercased().contains("HAKKINEN") }) else { return nil }
        let e = all[i], s = e["status"] as? [String: Any], race = (d[1] as? [String: Any])?["Session"] as? String == "Race", tf = ((r["trackfeed"] as? [Any])?.last as? [String: Any])?["Value"] as? String ?? ""
        return Live(pos: i + 1, gap: val(e, race ? "gap" : "gapP"), laps: val(e, "laps"), ahead: i > 0 ? nice(name(all[i - 1])) : "", behind: i + 1 < all.count ? nice(name(all[i + 1])) : "", flag: done ? "V cíli" : ["2": "Žlutá vlajka", "4": "Safety car", "5": "Červená vlajka", "6": "Virtuální SC"][tf] ?? "", state: s?["Retired"] as? Int == 1 ? "odstoupila" : s?["InPit"] as? Int == 1 ? "v boxech" : "", race: race, done: done)
    }
}
