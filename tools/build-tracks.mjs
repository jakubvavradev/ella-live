// Compact circuit files for the app, from Race Track Studio's OpenStreetMap data (read only).
import fs from 'fs';
const R = process.env.HOME + '/Dokumenty/race-track-design/';
const real = (await import(R + 'src/data/realCircuits.js')).default;
const IDS = ['jeddah', 'shanghai', 'montreal', 'silverstone', 'hungaroring', 'austin', 'lasvegas'];
const out = new URL('../web/public/', import.meta.url).pathname;
const r1 = (v) => Math.round(v * 10) / 10;
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const inside = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const mini = {};
for (const id of IDS) {
  const t = real[id], n = t.pts.length, el = t.elev;
  const at = (f) => { let i = 1; while (i < el.length - 1 && el[i][0] < f) i++; const a = el[i - 1], b = el[i]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (f - a[0]) / ((b[0] - a[0]) || 1))); };
  let h = t.pts.map((_, i) => at(i / n));
  for (let k = 0; k < 6; k++) h = h.map((_, i) => { let s = 0; for (let d = -4; d <= 4; d++) s += h[(i + d + n) % n]; return s / 9; });
  const min = Math.min(...h); h = h.map((v) => v - min);
  const pts = t.pts.map((p, i) => [r1(p[0]), r1(h[i]), r1(p[1])]);
  const near = (x, z) => { let d = 1e9, y = 0; for (let i = 0; i < n; i += 3) { const q = (pts[i][0] - x) ** 2 + (pts[i][2] - z) ** 2; if (q < d) { d = q; y = pts[i][1]; } } return [Math.sqrt(d), y]; };
  const o = JSON.parse(fs.readFileSync(R + `public/osm/${id}.json`));
  const buildings = [];
  for (const b of o.buildings) {
    if (b.area < 50) continue;
    const c = b.pts.reduce((s, p) => [s[0] + p[0] / b.pts.length, s[1] + p[1] / b.pts.length], [0, 0]);
    const [d, y] = near(...c);
    const edge = Math.min(...b.pts.map((p) => near(...p)[0]));
    if (d > 620 || edge < 9 || b.pts.some((_, i) => near(b.pts[i][0], b.pts[i][1])[0] < 9)) continue;
    if (pts.some((p) => inside(p[0], p[2], b.pts))) continue;
    buildings.push([r1(b.h), r1(y), b.pts.slice(0, 60).flatMap((p) => [r1(p[0]), r1(p[1])])]);
  }
  const waters = o.waters.filter((w) => (w.area || 999) > 200).map((w) => w.pts.flatMap((p) => [r1(p[0]), r1(p[1])]));
  const inWater = (x, z) => o.waters.some((w) => inside(x, z, w.pts));
  let trees = o.trees.map((p) => [p[0], p[1]]);
  const woods = o.woods.filter((w) => w.kind !== 'scrub');
  for (const w of woods) {
    const xs = w.pts.map((p) => p[0]), zs = w.pts.map((p) => p[1]), a = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const tries = Math.min(1500, ((a[1] - a[0]) * (a[3] - a[2])) / 170);
    for (let k = 0; k < tries; k++) { const x = a[0] + rnd() * (a[1] - a[0]), z = a[2] + rnd() * (a[3] - a[2]); if (inside(x, z, w.pts)) trees.push([x, z]); }
  }
  trees = trees.map(([x, z]) => [x, z, ...near(x, z)]).filter((q) => q[2] > 13 && q[2] < 420 && !inWater(q[0], q[1]));
  while (trees.length > 1600) trees.splice(Math.floor(rnd() * trees.length), 1);
  fs.writeFileSync(out + `tracks/${id}.json`, JSON.stringify({ id, length: t.length, pts, pitSide: t.pitSide, buildings, waters, trees: trees.flatMap((q) => [r1(q[0]), r1(q[3]), r1(q[1])]) }));
  const step = n / 140, m = Array.from({ length: 140 }, (_, i) => pts[Math.floor(i * step)]);
  mini[id] = m.flatMap((p) => p.map(Math.round));
  console.log(id, n, 'bud.', buildings.length, 'stromy', trees.length, (fs.statSync(out + `tracks/${id}.json`).size >> 10) + ' KB');
}
fs.writeFileSync(out + 'mini.json', JSON.stringify(mini));
