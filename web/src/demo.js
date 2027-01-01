// A made-up race for trying the app out. It speaks the same messages as the real feed.
import { emptyState, apply } from './timing.js';
export function demo({ onUpdate, speed = 1, details, lapTime, seedPos = 9 }) {
  const st = emptyState(), sec = [0.3, 0.64, 1], N = 18, LAPS = 10;
  const iso = () => new Date().toISOString().slice(0, 23), f1 = (v) => v.toFixed(1), lt = (v) => `${Math.floor(v / 60)}:${(v % 60).toFixed(3).padStart(6, '0')}`;
  const cars = Array.from({ length: N }, (_, i) => ({ no: String(i + 1 === 21 ? 50 : i + 1), ella: i === seedPos - 1, t: -i * 0.45, ph: -i * 0.004, k: 0, laps: 0, pace: lapTime * (1 + i * 0.0011) }));
  const E = cars[seedPos - 1]; E.no = '21'; E.pace = lapTime * 0.9975;
  const send = (m, a) => { const t = apply(st, m, a); onUpdate(st, t, false); };
  send('racedetailsfeed', [iso(), { ...details, Session: 'Ukázka závodu' }]); send('sessionfeed', [iso(), { Value: 'Started' }]); send('trackfeed', [iso(), { Value: '1' }]);
  send('weatherfeed', [iso(), { airtemp: '24.0', tracktemp: '33.0', rainfall: '0' }]);
  const line = (c, pos, extra = {}) => ({ Number: String(pos), driver: { RacingNumber: c.no, FullName: c.ella ? 'Ella HÄKKINEN' : `Soupeřka ${c.no}`, TLA: c.ella ? 'HAK' : '' }, status: {}, ...extra });
  send('datafeed', [iso(), 0, { Session: 'Race', lines: cars.map((c, i) => line(c, i + 1, { laps: { Value: '0' } })) }]);
  let T = 0, over = false, tick = 0, fin = 0;
  return { state: st, speed, step(real) {
    if (over) return; const dt = real * speed; T += dt;
    if ((tick += real) > 1) { tick = 0; send('timefeed', [iso(), true, lt(Math.max(0, LAPS * lapTime - T)).slice(0, -4).padStart(8, '00:')]); }
    for (const c of cars) {
      if (c.done) continue; c.now ??= c.pace; c.ph += dt / c.now;
      while (c.ph >= c.laps + sec[c.k] && !c.done) {
        const s = c.k, over1 = (c.ph - c.laps - sec[s]) * c.now, at = T - over1; c.t = at;
        if (s === 2 && c.laps + 1 >= LAPS) c.ph = LAPS + 1 - ++fin * 0.0001; const o = [...cars].sort((a, b) => b.ph - a.ph), lead = o[0], pos = o.indexOf(c) + 1;
        const v = (sec[s] - (s ? sec[s - 1] : 0)) * c.now, ex = { sectors: [{ Id: String(s + 1), Value: f1(v), PersonalFastest: c.ella && s === 1 ? 1 : 0 }] };
        const gap = (lead.ph - c.ph) * c.now, ahead = o[pos - 2];
        ex.gap = { Value: pos === 1 ? '' : '+' + f1(gap) }; ex.interval = { Value: pos === 1 ? '' : '+' + f1((ahead.ph - c.ph) * c.now) };
        if (s === 2) { c.laps++; c.k = 0; ex.laps = { Value: String(c.laps) }; ex.last = { Value: lt(c.now), PersonalFastest: !c.b || c.now < c.b ? 1 : 0 }; c.b = Math.min(c.b || 1e9, c.now); ex.best = { Value: lt(c.b) }; c.now = c.pace * (1 + (Math.random() - 0.45) * 0.006); if (c.laps >= LAPS) c.done = true; } else c.k++;
        send('datafeed', [iso(), 0, { Session: 'Race', lines: [line(c, pos, ex), ...o.filter((x) => x !== c).map((x) => line(x, o.indexOf(x) + 1))] }]);
      }
    }
    if (cars.every((c) => c.done)) { over = true; send('sessionfeed', [iso(), { Value: 'Finished' }]); }
  } };
}
