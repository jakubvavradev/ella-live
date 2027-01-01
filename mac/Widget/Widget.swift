import SwiftUI
import WidgetKit
struct Entry: TimelineEntry { let date: Date; var live: Live? }
struct Provider: TimelineProvider {
    func placeholder(in c: Context) -> Entry { Entry(date: .now) }
    func getSnapshot(in c: Context, completion: @escaping (Entry) -> Void) { completion(Entry(date: .now)) }
    func getTimeline(in c: Context, completion: @escaping (Timeline<Entry>) -> Void) { Task {
        let now = Date.now, mid = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: now))!
        guard Feed.weekend(now) else { completion(Timeline(entries: [Entry(date: now)], policy: .after(mid))); return }
        let l = await Feed.snapshot().flatMap { Feed.parse($0) }
        completion(Timeline(entries: [Entry(date: now, live: l)], policy: .after(now.addingTimeInterval(l != nil && !l!.done ? 60 : 900)))) // the system may space these out
    } }
}
let papaya = Color(red: 1, green: 0.48, blue: 0), pane = Color(red: 0.07, green: 0.094, blue: 0.13)
struct Track: View { let id: String
    var body: some View { Canvas { g, sz in guard let a = Feed.mini[id] else { return }; let n = a.count / 3, t = 0.5; var p: [(Double, Double, Double)] = []
        for i in 0..<n { let x = a[i * 3], z = a[i * 3 + 2]; p.append((x * cos(t) - z * sin(t), (x * sin(t) + z * cos(t)) * 0.62, a[i * 3 + 1])) }
        let x0 = p.map(\.0).min()!, x1 = p.map(\.0).max()!, y0 = p.map(\.1).min()!, y1 = p.map(\.1).max()!, s = min((sz.width - 8) / (x1 - x0), (sz.height - 18) / (y1 - y0)), oy = (sz.height - (y1 - y0) * s) / 2
        for k in 0..<2 { var q = Path(); q.addLines(p.map { CGPoint(x: sz.width - 4 - (x1 - $0.0) * s, y: oy + ($0.1 - y0) * s + (k == 0 ? 7 : -min(8, $0.2 * s * 2))) }); q.closeSubpath(); g.stroke(q, with: .color(k == 0 ? Color(white: 0.25) : papaya), style: StrokeStyle(lineWidth: k == 0 ? 7 : 4.5, lineJoin: .round)) } } }
}
struct EllaView: View { @Environment(\.widgetFamily) var fam; let e: Entry
    var big: CGFloat { fam == .systemLarge || fam == .systemExtraLarge ? 1.5 : 1 }
    func f(_ s: CGFloat, _ w: Font.Weight = .semibold) -> Font { .system(size: s * big, weight: w).width(.condensed) }
    func range(_ r: Race) -> String { let m = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"], c = Calendar.current, a = c.dateComponents([.day, .month], from: r.start), b = c.dateComponents([.day, .month], from: r.end); return a.month == b.month ? "\(a.day!).–\(b.day!). \(m[b.month! - 1])" : "\(a.day!). \(a.month!). – \(b.day!). \(b.month!)." }
    func days(_ n: Int) -> String { n <= 0 ? "Tento víkend" : n == 1 ? "Zítra" : n < 5 ? "Za \(n) dny" : "Za \(n) dní" }
    var body: some View {
        if let l = e.live, let r = Feed.races.filter(\.f1a).min(by: { abs($0.start.timeIntervalSince(e.date)) < abs($1.start.timeIntervalSince(e.date)) }) {
            HStack { VStack(alignment: .leading, spacing: 2) { Text("\(l.flag.isEmpty ? "Živě" : l.flag), \(r.name)").font(f(14, .bold)).foregroundStyle(l.done ? .secondary : papaya); Text("P\(l.pos)").font(f(60, .heavy)).monospacedDigit(); Text(l.state.isEmpty ? (l.pos == 1 ? "Ella vede" : "\(l.gap) na první") + (l.race && !l.laps.isEmpty ? ", kolo \(l.laps)" : "") : "Ella \(l.state)").font(f(14)); Text([l.ahead.isEmpty ? nil : "před ní \(l.ahead)", l.behind.isEmpty ? nil : "za ní \(l.behind)"].compactMap { $0 }.joined(separator: ", ")).font(f(12, .medium)).foregroundStyle(.secondary) }.lineLimit(1).minimumScaleFactor(0.6); if fam != .systemSmall { Spacer(minLength: 8); Track(id: r.id ?? "jeddah") } }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).foregroundStyle(.white).environment(\.colorScheme, .dark).containerBackground(pane, for: .widget)
        } else { let r = Feed.next(e.date)
            VStack(alignment: .leading, spacing: 1) { if let r { Text(days(Calendar.current.dateComponents([.day], from: Calendar.current.startOfDay(for: e.date), to: r.start).day!)).font(f(27, .heavy)); Text(r.name + (r.f1a ? ", F1 ACADEMY" : ", zimní série")).font(f(15, .bold)).foregroundStyle(papaya); Text(range(r) + (r.tentative == true ? " (předběžně)" : "")).font(f(13, .medium)) } else { Text("Sezona skončila").font(f(24, .heavy)) } }.lineLimit(1).minimumScaleFactor(0.6)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).foregroundStyle(.white)
                .containerBackground(for: .widget) { ZStack { pane; if fam == .systemMedium, let i = NSImage(contentsOf: Bundle.main.url(forResource: "wide", withExtension: "jpg")!) { GeometryReader { g in let w = g.size.width * 0.88, h = w * 4000 / 6016; Image(nsImage: i).resizable().frame(width: w, height: h).position(x: g.size.width * 0.66, y: g.size.height * 0.54 - h * 0.07).frame(width: g.size.width, height: g.size.height).clipped(); LinearGradient(stops: [.init(color: pane, location: 0.22), .init(color: pane.opacity(0.7), location: 0.36), .init(color: .clear, location: 0.62)], startPoint: .leading, endPoint: .trailing) } } else if let i = NSImage(contentsOf: Bundle.main.url(forResource: "car", withExtension: "jpg")!) { GeometryReader { g in Image(nsImage: i).resizable().scaledToFill().frame(width: g.size.width, height: g.size.height, alignment: .bottom).clipped() }; LinearGradient(stops: [.init(color: pane.opacity(0.92), location: 0), .init(color: pane.opacity(0.65), location: 0.42), .init(color: .clear, location: 0.78)], startPoint: .top, endPoint: .bottom) } } } }
    }
}
@main struct EllaWidget: Widget { var body: some WidgetConfiguration { StaticConfiguration(kind: "EllaWidget", provider: Provider()) { EllaView(e: $0) }.configurationDisplayName("Ella Live").description("Příští závod Elly Häkkinen, během závodu její pozice.").supportedFamilies([.systemSmall, .systemMedium, .systemLarge]) } }
