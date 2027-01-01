// F1 ACADEMY public live timing (the same SignalR feed as f1academy.com/livetiming).
const HOST = 'https://f2f3-prod-livetiming.azurewebsites.net/streaming';
const SERIES = 'F1 Academy';
const CD = encodeURIComponent(JSON.stringify([{ name: 'streaming' }]));
const FEEDS = ['data', 'statsfeed', 'weatherfeed', 'sessionfeed', 'trackfeed', 'commentaryfeed', 'timefeed', 'racedetailsfeed'];

export const isElla = (name = '') => /H[AÄ]KKINEN/i.test(name.normalize('NFC')) || /HAKKINEN/i.test(name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
const utc = (s) => { // "2026-11-22T00:57:43" or "22/11/2026 00:15:11.554"
  if (!s) return 0;
  const m = /^(\d\d)\/(\d\d)\/(\d{4}) (.+)$/.exec(s);
  return Date.parse((m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}` : s).replace(/Z?$/, 'Z')) || 0;
};
export const secs = (v) => { if (!v || !/\d/.test(v)) return null; const p = v.replace('+', '').split(':').map(Number); const s = p.reduce((a, b) => a * 60 + b, 0); return isFinite(s) ? s : null; };

export function emptyState() { return { session: '', status: '', track: '1', trackMsg: '', remaining: null, remAt: 0, running: false, details: {}, weather: {}, comments: [], drivers: new Map(), last: 0 }; }

/** Merges one message into the state; returns the racing numbers touched. */
export function apply(st, method, a) {
  const m = method.toLowerCase(), touched = [];
  const seen = (t) => { const v = utc(t); if (v > st.last) st.last = v; };
  if (m === 'datafeed') {
    const feed = a[2] || {}; seen(a[0]);
    if (feed.UpdateType === 'new') st.drivers.clear();
    if (feed.Session) st.session = feed.Session;
    for (const l of Object.values(feed.lines || {})) {
      const no = l?.driver?.RacingNumber; if (!no) continue;
      let d = st.drivers.get(no); if (!d) st.drivers.set(no, d = { no, name: '', tla: '', pos: 99, laps: 0, sectors: [null, null, null], status: {} });
      d.ev = null;
      if (l.driver.FullName) { d.name = l.driver.FullName; d.tla = l.driver.TLA || ''; d.ella = isElla(d.name); }
      const pos = parseInt(l.Number || l.position?.Value); if (pos) d.pos = pos;
      if (l.status) d.status = { ret: !!+l.status.Retired, pit: !!+l.status.InPit, out: !!+l.status.PitOut, stop: !!+l.status.Stopped };
      const g = l.gap || l.gapP, iv = l.interval || l.intervalP;
      if (g) d.gap = g.Value; if (iv) d.interval = iv.Value;
      if (l.best) d.best = l.best.Value;
      if (l.last) { d.last = l.last.Value; d.lastPB = !!+l.last.PersonalFastest; d.lastOB = !!+l.last.OverallFastest; }
      const secl = Object.values(l.sectors || {});
      for (const s of secl) {
        const i = s.Id - 1, v = s.Value && s.Value !== '.' ? s.Value : null;
        if (i < 0 || i > 2) continue;
        if (v && (v !== d.sectors[i]?.v || secl.length === 1)) d.ev = i + 1; // crossed the end of sector i+1
        d.sectors[i] = v ? { v, pb: !!+s.PersonalFastest, ob: !!+s.OverallFastest } : null;
      }
      const laps = parseInt(l.laps?.Value); if (!isNaN(laps)) { if (laps !== d.laps) d.ev = 3; d.laps = laps; }
      touched.push(no);
    }
  } else if (m === 'statsfeed') {
    for (const l of Object.values(a[1]?.lines || a[1] || {})) { const d = st.drivers.get(l?.driver?.RacingNumber); if (!d) continue; if (l.PersonalBestLapTime?.Value) d.best = l.PersonalBestLapTime.Value; if (l.BestSectors) { d.bs = d.bs || []; for (const s of Object.values(l.BestSectors)) { const v = secs(s.Value); if (v) d.bs[s.Id - 1] = v; } } }
  } else if (m === 'sessionfeed') { seen(a[0]); st.status = a[1]?.Value || ''; } else if (m === 'trackfeed') { seen(a[0]); st.track = a[1]?.Value || '1'; st.trackMsg = a[1]?.Message || ''; } else if (m === 'timefeed') { seen(a[0]); st.running = !!a[1]; st.remaining = secs(a[2]); st.remAt = Date.now(); } else if (m === 'racedetailsfeed') { const d = a[1] || {}; if (d.Race !== st.details.Race || d.Session !== st.details.Session || d.Date !== st.details.Date) st.fresh = true; st.details = d; } else if (m === 'weatherfeed') { if (typeof a[1] === 'string') st.weather[a[1]] = a[2]; else Object.assign(st.weather, a[1]); } else if (m === 'comment' && a[0]?.trim?.()) { st.comments.unshift(a[0].trim()); st.comments.length = Math.min(st.comments.length, 20); }
  return touched;
}
export function applySnapshot(st, r) {
  if (r.data) apply(st, 'datafeed', [r.data[0], 0, { ...r.data[1], lines: r.data[2] }]);
  for (const f of ['statsfeed', 'sessionfeed', 'trackfeed', 'weatherfeed', 'timefeed', 'racedetailsfeed']) if (r[f]) apply(st, f, r[f]);
  for (const c of r.commentaryfeed?.[0] || []) apply(st, 'comment', [c]);
}
/** A session is on right now (the server keeps the last one forever, so its age decides). */
export const isLive = (st, now = Date.now()) => /^(Started|Aborted)$/.test(st.status) && now - st.last < 15 * 60e3;

export function connect({ onUpdate, onLink }) {
  const st = emptyState(); let ws, dead = false, tries = 0, lastMsg = 0;
  const again = () => { if (dead) return; onLink(false); clearTimeout(again.t); again.t = setTimeout(open, Math.min(30e3, 1500 * 2 ** tries++)); };
  async function open() {
    try {
      const n = await (await fetch(`${HOST}/negotiate?clientProtocol=2.1&connectionData=${CD}`)).json();
      const q = `transport=webSockets&clientProtocol=2.1&connectionToken=${encodeURIComponent(n.ConnectionToken)}&connectionData=${CD}`;
      const sock = ws = new WebSocket(`${HOST.replace('https', 'wss')}/connect?${q}`);
      sock.onmessage = async (e) => {
        if (sock !== ws) return;
        lastMsg = Date.now(); const m = JSON.parse(e.data);
        if (m.S) { await fetch(`${HOST}/start?${q}`); const c = (M, F, I) => sock.send(JSON.stringify({ H: 'streaming', M, A: [SERIES, F], I })); c('JoinFeeds', ['data', 'weather', 'status', 'time', 'commentary', 'racedetails'], 0); c('GetData2', FEEDS, 1); }
        if (m.I === '1' && m.R) { st.comments.length = 0; applySnapshot(st, m.R); tries = 0; onLink(true); onUpdate(st, [...st.drivers.keys()], true); }
        for (const x of m.M || []) { const t = apply(st, x.M, x.A); onUpdate(st, t, false); }
      };
      sock.onclose = () => { if (sock === ws) again(); };
    } catch { again(); }
  }
  open();
  const wd = setInterval(() => { if (ws?.readyState === 1 && Date.now() - lastMsg > 45e3) ws.close(); }, 10e3);
  return { state: st, close() { dead = true; clearInterval(wd); clearTimeout(again.t); ws?.close(); } };
}
