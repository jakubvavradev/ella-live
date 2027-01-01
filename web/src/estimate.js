// Where is each car on the lap? The feed has no GPS: cars are only known at the sector lines.
// Between them the position is estimated from lap time and a speed profile of the circuit.
import { secs } from './timing.js';

/** time share of the lap -> distance share, from the corners of the circuit (F4 car figures). */
export function speedProfile(pts) {
  const n = pts.length, d = [], v = [];
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; d[i] = Math.max(0.1, Math.hypot(b[0] - a[0], b[2] - a[2])); }
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 4 + n) % n], b = pts[i], c = pts[(i + 4) % n];
    const A = Math.hypot(b[0] - a[0], b[2] - a[2]), B = Math.hypot(c[0] - b[0], c[2] - b[2]), C = Math.hypot(c[0] - a[0], c[2] - a[2]);
    const k = (2 * Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]))) / (A * B * C || 1);
    v[i] = Math.min(64, Math.sqrt(17 / Math.max(k, 1e-5)));
  }
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; v[j] = Math.min(v[j], Math.sqrt(v[i] ** 2 + 2 * (v[i] < 35 ? 6 : 3) * d[i])); }
    for (let i = n - 1; i >= 0; i--) { const j = (i + 1) % n; v[i] = Math.min(v[i], Math.sqrt(v[j] ** 2 + 2 * 14 * d[i])); }
  }
  const T = [0], S = [0];
  for (let i = 0; i < n; i++) { T.push(T[i] + d[i] / ((v[i] + v[(i + 1) % n]) / 2)); S.push(S[i] + d[i]); }
  const t1 = T[n], s1 = S[n];
  return { lap: t1, v, dist(f) { const t = (f - Math.floor(f)) * t1; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; } return (S[a] + ((t - T[a]) / (T[b] - T[a])) * (S[b] - S[a])) / s1; } };
}

export class Field {
  constructor(profile) { this.p = profile; this.cars = new Map(); this.sec = [0.33, 0.66]; }
  reset() { this.cars.clear(); }
  /** sector lines as shares of lap time, from everyone's best sectors */
  lines(st) {
    const r = [...st.drivers.values()].filter((d) => d.bs?.[0] && d.bs[1] && d.bs[2]).map((d) => { const s = d.bs[0] + d.bs[1] + d.bs[2]; return [d.bs[0] / s, (d.bs[0] + d.bs[1]) / s]; });
    if (r.length) this.sec = [0, 1].map((k) => r.map((x) => x[k]).sort((a, b) => a - b)[r.length >> 1]);
  }
  ref(d) { const b = secs(d.best), l = secs(d.last); if (l && (!b || l < b * 1.5)) return l; return b ? b * 1.02 : this.p.lap; }
  update(st, touched, snapshot) {
    this.lines(st);
    const race = st.session === 'Race';
    for (const no of touched) {
      const d = st.drivers.get(no); if (!d) continue;
      let c = this.cars.get(no); if (!c) this.cars.set(no, c = { no, ph: d.laps || 0, err: 0, known: false });
      c.ref = this.ref(d); c.hide = d.status.ret || d.status.stop; c.pit = d.status.pit;
      if (snapshot) continue;
      if (d.ev) {
        const f = d.ev === 3 ? 0 : this.sec[d.ev - 1];
        const n = c.known ? Math.round(c.ph - f) : (d.laps || 0);
        const e = n + f - c.ph;
        if (!c.known || Math.abs(e) > 0.25) { c.ph = n + f; c.err = 0; } else c.err = e;
        c.known = true; c.wait = 0; c.next = n + (d.ev === 3 ? this.sec[0] : d.ev === 2 ? 1 : this.sec[1]);
        d.ev = null;
      }
    }
    if (snapshot) { // joined mid-session: spread by the gaps until the first line crossing
      const all = [...st.drivers.values()].sort((a, b) => a.pos - b.pos), lead = all[0];
      all.forEach((d, i) => { const c = this.cars.get(d.no), g = race ? secs(d.gap) : null; if (!c || c.known) return; c.ph = (lead?.laps || 0) + 0.12 - (race ? (g ?? i * 1.2) / (c.ref || 110) : i * 0.05); });
    }
  }
  step(dt, st) {
    if (/^Finali?s/.test(st.status) || st.status === 'Finished') { dt *= (this.end = Math.max(0, (this.end ?? 1) - dt / 25)); } else this.end = 1;
    const slow = { 4: 0.62, 6: 0.7, 5: 0 }[st.track] ?? 1;
    for (const c of this.cars.values()) {
      if (c.hide || c.pit) continue;
      let r = (dt / (c.ref || 110)) * slow;
      if (c.err) { const q = c.err * Math.min(1, dt / 2); c.err -= q; r = Math.max(0, r + q); }
      // wait just short of the next timing line until the feed says the car crossed it
      // (a few seconds at most: a message can get lost)
      if (c.known && c.next != null && c.ph < c.next && c.ph + r > c.next - 0.002 && (c.wait += dt) < 5) r = Math.max(0, c.next - 0.002 - c.ph) * 0.3;
      c.ph += r;
    }
  }
  dist(no) { const c = this.cars.get(no); return c ? this.p.dist(c.ph) : 0; }
}
