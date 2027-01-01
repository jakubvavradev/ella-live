import fs from 'fs';
import { emptyState, applySnapshot, isLive, isElla, apply } from '../web/src/timing.js';
import { speedProfile, Field } from '../web/src/estimate.js';
import { demo } from '../web/src/demo.js';
const ok = (c, m) => { console.log(c ? 'OK  ' : 'CHYBA', m); if (!c) process.exitCode = 1; };
const st = emptyState(); applySnapshot(st, JSON.parse(fs.readFileSync(new URL('./snapshot-lasvegas-2026.json', import.meta.url))));
ok(st.drivers.size === 18, '18 jezdkyň ve skutečných datech'); ok(!isLive(st), 'starý závod není „živě“'); ok(isLive({ ...st, status: 'Started', last: Date.now() }), 'běžící závod je živě');
ok(![...st.drivers.values()].some((d) => d.ella), 'Ella Lloyd ani Ella Stevens se nepletou'); ok(isElla('Ella HÄKKINEN') && isElla('Ella HAKKINEN'), 'obě podoby příjmení');
const order = [...st.drivers.values()].sort((a, b) => a.pos - b.pos).map((d) => d.tla); console.log('     pořadí Las Vegas:', order.join(' '));
for (const id of ['jeddah', 'shanghai', 'montreal', 'silverstone', 'hungaroring', 'austin', 'lasvegas']) {
  const t = JSON.parse(fs.readFileSync(new URL(`../web/public/tracks/${id}.json`, import.meta.url))), p = speedProfile(t.pts); console.log('     ', id, 'odhad kola', p.lap.toFixed(1), 's');
  if (id === 'lasvegas') { const f = new Field(p); f.update(st, [...st.drivers.keys()], true); console.log('     hranice sektorů (podíl času)', f.sec.map((x) => x.toFixed(3)).join(' ')); }
}
// whole demo race through the real pipeline: how far is the estimate from the truth?
const t = JSON.parse(fs.readFileSync(new URL('../web/public/tracks/jeddah.json', import.meta.url))), p = speedProfile(t.pts), f = new Field(p); f.sec = [0.3, 0.64]; f.lines = () => {};
let back = 0, prev = {}; const d = demo({ lapTime: p.lap, details: { Race: 'x' }, onUpdate: (s, n, x) => f.update(s, n, x) });
for (let i = 0; i < 30 * p.lap * 10.6; i++) { d.step(1 / 30); f.step(1 / 30, d.state); for (const c of f.cars.values()) { if (prev[c.no] - c.ph > 0.003) back++; prev[c.no] = c.ph; } }
const e = [...d.state.drivers.values()].find((x) => x.ella); ok(d.state.status === 'Finished' && e.laps === 10, `ukázkový závod dojel, Ella P${e.pos}, ${e.laps} kol, fáze ${f.cars.get('21').ph.toFixed(3)}`); ok(back < 40, `auta necouvají (skoků ${back})`);
