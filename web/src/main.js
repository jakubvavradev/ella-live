import '@fontsource/saira-condensed/500.css'; import '@fontsource/saira-condensed/latin-ext-600.css'; import '@fontsource/saira-condensed/600.css'; import '@fontsource/saira-condensed/700.css'; import './style.css';
import { connect, isLive } from './timing.js'; import { speedProfile, Field } from './estimate.js'; import { Scene } from './scene.js'; import { demo } from './demo.js'; import * as D from './data.js'; import { update } from './update.js'; import { reminders, sessionsOf, wanted, want } from './remind.js';
const $ = (i) => document.getElementById(i), esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TR = { jeddah: /jeddah/i, shanghai: /shanghai/i, montreal: /villeneuve|montreal|canad/i, silverstone: /silverstone|brit/i, hungaroring: /hungar|budapest/i, austin: /americas|austin/i, lasvegas: /vegas/i };
const COL = ['#4f7cff', '#27b0a6', '#e0e4ea', '#d94a6a', '#8f6bff', '#e8c22e', '#5aa04f', '#9fb4c8'];
const day = 864e5, t0 = (d) => new Date(d + 'T00:00:00').getTime(), MON = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
const range = (a, b) => { const x = new Date(t0(a)), y = new Date(t0(b)); return x.getMonth() === y.getMonth() ? `${x.getDate()}.–${y.getDate()}. ${MON[y.getMonth()]}` : `${x.getDate()}. ${x.getMonth() + 1}. – ${y.getDate()}. ${y.getMonth() + 1}.`; };
const SN = { 'Free Practice': 'Trénink', Qualifying: 'Kvalifikace', 'Qualifying 1': 'Kvalifikace 1', 'Qualifying 2': 'Kvalifikace 2', 'Opening Race': 'Úvodní závod', 'Reverse Grid Race': 'Závod s obráceným roštem', 'Feature Race': 'Hlavní závod' };
const plural = (n, a, b, c) => (n === 1 ? a : n > 1 && n < 5 ? b : c);

const MAC = location.protocol === 'ella:'; if (MAC) document.documentElement.classList.add('mac');
const MINI = /mini/.test(location.hash); if (MINI) { document.documentElement.classList.add('mini'); const d = document.createElement('div'); d.id = 'mini'; document.body.append(d); }
window.__ella = { scene: null }; let tick0 = 0; let scene = null; /* 3D only for a race: nothing is loaded or drawn before */ let ready3d = null; const need3d = () => (ready3d ??= (async () => { const s = new Scene($('gl')); await s.init(); scene = s; if (MINI) s.slow = 48; window.__ella.scene = s; setCam('heli'); })());
await document.fonts.load('700 48px "Saira Condensed"').catch(() => {});
const [cal, outline] = await Promise.all(['calendar.json', 'mini.json'].map((f) => fetch(f).then((r) => r.json())));
let sessions = [], results = {}, stand = null; // from the organiser's pages, once they publish 2027
const RAW = 'https://raw.githubusercontent.com/jakubvavradev/ella-live/main/web/public/calendar.json'; // dates, times and links can be corrected without a new version
async function refresh() {
  try { const r = await fetch(RAW); if (r.ok) { const j = await r.json(); if (j.races?.length && j.updated >= cal.updated) Object.assign(cal, j); } } catch { /* offline: the built-in one */ }
  const c = await D.calendar(); if (c) { sessions = c.flatMap((r) => r.sessions.map((s) => ({ ...s, cs: SN[s.name] }))); const out = {};
    for (const r of c.filter((x) => x.sessions.some((s) => s.done))) { const my = cal.races.find((x) => x.s === 'F1A' && Math.abs(t0(x.from) - t0(r.from)) < 3 * day); if (my) out[my.id] = (await D.result(r.id)) || []; } results = out; stand = await D.standing(); }
  drawCal(); drawElla(); idle(); remind(); drawNews(await D.news());
}
function remind() { window.Native?.remind?.(JSON.stringify(wanted() ? reminders(cal.races, sessions, cal.watch) : [])); }
let track = null, prof = null, field = null, link = null, game = null, real, view = null, pick = null, dirty = true;
async function setTrack(id) { if (track === id) return; track = id; await need3d(); const t = await (await fetch(`tracks/${id}.json`)).json(); if (track !== id) return; prof = speedProfile(t.pts); field = new Field(prof); scene.setTrack(t); if (view) field.update(view, [...view.drivers.keys()], true); }
const next = (s) => cal.races.find((r) => (!s || r.s === s) && t0(r.to) + day > Date.now());
const mode = () => (game ? 'demo' : view ? 'live' : 'idle');

real = connect({ onLink: (ok) => { link = ok; dirty = true; }, onUpdate: async (st, touched, snap) => {
  if (game) return; if (!isLive(st) && !(view && Date.now() - st.last < 40 * 60e3)) { if (view) { view = null; track = null; idle(); } dirty = true; return; }
  const first = !view; view = st; const d = `${st.details.Circuit} ${st.details.Race}`, id = Object.keys(TR).find((k) => TR[k].test(d)) || next('F1A')?.id || 'jeddah';
  if (first) { field = null; track = track === id ? null : track; } if (st.fresh) { st.fresh = false; field?.reset(); snap = true; } await setTrack(id); field?.update(st, snap ? [...st.drivers.keys()] : touched, snap); dirty = true; } });

function startDemo() { const id = pick || next('F1A')?.id || 'jeddah', r = cal.races.find((x) => x.id === id); track = null; setTrack(id).then(() => { field.sec = [0.3, 0.64]; field.lines = () => {}; game = demo({ speed: 2, lapTime: prof.lap * 0.9, details: { Race: r.name, Circuit: r.circuit }, onUpdate: (s, n, x) => { field.update(s, n, x); dirty = true; } }); view = game.state; field.update(view, [...view.drivers.keys()], true); for (let i = 0; i < prof.lap * 2.2 * 8; i++) { game.step(1 / 16); field.step(1 / 8, view); } setCam('heli'); scene.snap = true; dirty = true; }); }
function stopDemo() { game = null; view = null; track = null; idle(); if (isLive(real.state)) real.close(), location.reload(); }
function idle() { if (view) return; dirty = true; const p = outline[pick]; if (!p) { $('plan').innerHTML = ''; return; } // her photo, or the plan of the chosen track over it
  const q = []; for (let i = 0; i < p.length; i += 3) q.push([p[i], p[i + 2]]); let b = null; for (let a = 0; a < Math.PI; a += Math.PI / 36) { const u = q.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]), X = u.map((v) => v[0]), Y = u.map((v) => v[1]), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(...X) - x0, h = Math.max(...Y) - y0, f = Math.max(w / 1.2, h); if (!b || f < b.f) b = { f, u, x0, y0, w, h }; }
  const d = b.u.map(([x, y], i) => `${i ? 'L' : 'M'}${((x - b.x0) / b.f) * 100} ${((y - b.y0) / b.f) * 100}`).join('') + 'Z', [s, e] = [b.u[0], b.u[1]].map(([x, y]) => [((x - b.x0) / b.f) * 100, ((y - b.y0) / b.f) * 100]), l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1, nx = (-(e[1] - s[1]) / l) * 4, ny = ((e[0] - s[0]) / l) * 4;
  $('plan').innerHTML = `<svg viewBox="-6 -6 ${(b.w / b.f) * 100 + 12} ${(b.h / b.f) * 100 + 12}" role="img" aria-label="Plánek trati"><path d="${d}"/><path class="st" d="M${s[0] - nx} ${s[1] - ny}L${s[0] + nx} ${s[1] + ny}"/></svg>`; }

function head() {
  const m = mode(), f = $('flag'), st = view; f.className = 'pill';
  if (m === 'idle') { const r = pick ? cal.races.find((x) => x.id === pick) : next('F1A'); $('series').textContent = r ? `F1 ACADEMY, ${r.round}. závodní víkend` : 'F1 ACADEMY'; $('title').textContent = r?.name || 'Konec sezony'; f.textContent = link === false ? 'Bez připojení' : 'Teď se nejede'; return; }
  const r = cal.races.find((x) => x.id === track); $('series').textContent = m === 'demo' ? 'Smyšlený závod na ukázku' : `F1 ACADEMY, ${SN[st.details.Session] || st.details.Session || ''}`; $('title').textContent = r?.name || st.details.Race || '';
  const fl = { 2: 'Žlutá vlajka', 4: 'Safety car', 5: 'Červená vlajka', 6: 'Virtuální SC' }[st.track]; f.textContent = m === 'demo' ? 'Ukázka' : link === false ? 'Připojuji…' : /^Fin/.test(st.status) ? 'V cíli' : fl || 'Živě'; f.className = 'pill ' + (m === 'demo' ? 'demo' : fl ? 'yel' : /^Fin/.test(st.status) ? '' : 'live');
}
function countdown() { const r = next(); if (!r) return '<h2>Sezona skončila</h2>'; const s = sessions.find((x) => Date.parse(x.end) > Date.now()), at = s && t0(r.from) <= Date.parse(s.start) && t0(r.to) + day > Date.parse(s.start) ? Date.parse(s.start) : t0(r.from), ms = at - Date.now();
  const name = `${r.s === 'FWS' ? 'Formula Winter Series' : 'F1 ACADEMY'}: ${esc(r.name)}`; if (ms <= 0) return `<h2>${name}</h2><p class="n">Závodní víkend právě běží (${range(r.from, r.to)}).</p>`; const d = Math.floor(ms / day), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
  return `<h2>${name}</h2><div class="cd"><div><b>${d}</b><span>${plural(d, 'den', 'dny', 'dní')}</span></div><div><b>${h}</b><span>h</span></div><div><b>${m}</b><span>min</span></div></div><p class="n">${range(r.from, r.to)}, ${esc(r.circuit)}${r.tentative ? '. Předběžný termín, její start tu není potvrzený.' : ''}${s && at === Date.parse(s.start) ? `. ${SN[s.name] || esc(s.name)}` : ''}</p>`; }
let upd = null, updMsg = ''; const ask = () => update(MAC).then((u) => { upd = u; dirty = true; }); if (!MINI) { ask(); addEventListener('online', ask); document.addEventListener('visibilitychange', () => document.hidden || ask()); setInterval(ask, 15 * 6e4); } // asks GitHub only when the last answer is old
window.updateState = (t) => { updMsg = t; dirty = true; }; // progress from the Android part
const fresh = () => (upd ? `<div class="up"><b>Je tu nová verze ${esc(upd.v)}</b>${updMsg ? `<span>${esc(updMsg)}</span>` : ''}${window.Native?.update ? '<button class="btn" id="upb">Aktualizovat</button>' : `<a class="btn" href="${esc(upd.page)}" target="_blank" rel="noreferrer">Stáhnout</a>`}</div>` : '');
function drawLive() {
  const el = $('live'), st = view; if (!st) { el.innerHTML = fresh() + countdown() + `<p class="n">Během závodů F1 ACADEMY se tady samo objeví živé pořadí a auta se rozjedou po 3D trati. Zimní série živá data neposkytuje, u ní uvidíš jen termíny.</p>`; if ($('upb')) $('upb').onclick = () => window.Native.update(upd.url); return; }
  const all = [...st.drivers.values()].sort((a, b) => a.pos - b.pos), e = all.find((d) => d.ella), race = st.session === 'Race'; let h = '';
  const left = st.remaining == null ? null : Math.max(0, st.remaining - (st.running ? (Date.now() - st.remAt) / 1000 : 0)), cl = left == null ? '–' : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
  const state = e && (e.status.ret ? 'Odstoupila' : e.status.stop ? 'Stojí na trati' : e.status.pit ? 'V boxech' : '');
  if (e) { const a = all.find((d) => d.pos === e.pos - 1), b = all.find((d) => d.pos === e.pos + 1); h += `<div class="me"><div class="pos"><small>P</small>${e.pos}</div><div class="kv"><div>${race ? 'Ztráta na první' : 'Ztráta'}<b>${e.pos === 1 ? 'Vede' : esc(e.gap || '–')}</b></div><div>Kolo<b>${state || e.laps || '–'}</b></div><div>Poslední kolo<b class="${e.lastOB ? 'ob' : e.lastPB ? 'pb' : ''}">${esc(e.last || '–')}</b></div><div>Zbývá<b>${cl}</b></div></div></div><div class="sec">${[0, 1, 2].map((i) => `<span class="${e.sectors[i]?.ob ? 'ob' : e.sectors[i]?.pb ? 'pb' : ''}">S${i + 1} ${e.sectors[i]?.v || '–'}</span>`).join('')}</div>${race && a ? `<p class="n">Před ní ${esc(nice(a.name))}${e.interval ? ` (${esc(e.interval)})` : ''}${b ? `, za ní ${esc(nice(b.name))}${b.interval ? ` (${esc(b.interval)})` : ''}` : ''}.</p>` : ''}`; } else h += '<h2>Ella tady není na startovní listině</h2><p class="n">Časomíra ji v téhle jízdě neuvádí, ukazuju celé pole.</p>';
  h += `<table>${all.map((d) => `<tr class="${d.ella ? 'e' : ''}${d.status.ret || d.status.stop ? ' out' : ''}"><td>${d.pos}</td><td>${esc(nice(d.name))}</td><td>${d.status.pit ? 'boxy' : d.status.ret ? 'odstoupila' : esc(race ? (d.pos === 1 ? '' : d.gap) : d.best || '')}</td></tr>`).join('')}</table><p class="n">Polohy aut mezi měřicími body jsou odhad z mezičasů, časomíra GPS neposílá.</p>`;
  if (game) h += '<button class="btn q" id="stop">Ukončit ukázku</button>'; const y = el.scrollTop; el.innerHTML = h; el.scrollTop = y; if (game) $('stop').onclick = stopDemo;
}
function drawMini() { // the desktop panel on the Mac
  const st = view, r = next(); let h; if (!st) { const d = r && Math.ceil((t0(r.from) - Date.now()) / day); h = r ? `<b>${d <= 0 ? 'Tento víkend' : d === 1 ? 'Zítra' : `Za ${d} ${plural(d, 'den', 'dny', 'dní')}`}</b><span>${esc(r.name)}, ${range(r.from, r.to)}${r.tentative ? ' (předběžně)' : ''}</span>` : '<b>Sezona skončila</b>'; }
  else { const e = [...st.drivers.values()].find((x) => x.ella); h = e ? `<b class="p">P${e.pos}</b><span>${e.status.ret ? 'odstoupila' : e.status.pit ? 'v boxech' : e.pos === 1 ? 'Ella vede' : `${esc(e.gap || '')} na první`}${e.laps ? `, kolo ${e.laps}` : ''}</span>` : '<b>Ella nejede</b>'; }
  if ($('mini').innerHTML !== h) $('mini').innerHTML = h; }
const nice = (n) => n.replace(/\p{Lu}{2,}/gu, (w) => (w === 'WCD' ? w : w[0] + w.slice(1).toLowerCase()));
function drawCal() { const nx = next(), row = (r) => { const past = t0(r.to) + day < Date.now(), s = sessionsOf(r, sessions); return `<button class="r ${past ? 'past' : ''} ${r === nx ? 'next' : ''}" ${r.id ? `data-id="${r.id}"` : 'disabled'}><time>${range(r.from, r.to)}</time><span><b>${esc(r.name)}</b>${esc(r.circuit)}${s.map((x) => `<small>${SN[x.name] || esc(x.name)}: ${new Date(x.start).toLocaleString('cs-CZ', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</small>`).join('')}</span><span></span></button>`; };
  $('cal').innerHTML = `<h2>F1 ACADEMY 2027</h2>${cal.races.filter((r) => r.s === 'F1A').map(row).join('')}<p class="n">Přesné časy jízd se doplní samy, až je pořadatel zveřejní. Klepnutím uvidíš plánek trati.</p>${window.Native?.remind ? `<label class="sw"><input type="checkbox" id="rm" ${wanted() ? 'checked' : ''}><span>Upozornit na tréninky, kvalifikace a závody</span></label><p class="n">15 minut předem a při startu, i s odkazem na přenos. Dokud nejsou známé přesné časy, přijde upozornění večer předem a ráno.</p>` : ''}<h2>Formula Winter Series</h2>${cal.races.filter((r) => r.s === 'FWS').map(row).join('')}<p class="n">Zimní příprava, termíny jsou předběžné. Kterých kol se zúčastní, zatím není potvrzené.</p>`;
  for (const b of $('cal').querySelectorAll('[data-id]')) b.onclick = () => { pick = b.dataset.id; if (!view) idle(); }; if ($('rm')) $('rm').onchange = (e) => { want(e.target.checked); remind(); }; }
const SEASON = [['Red Bull Ring', 8, 11, 12], ['Salzburgring', 10, 9, 'zruš.'], ['Slovakia Ring', 7, 9, 24], ['Most', 5, 5, 'odst.'], ['Brno', 14, 11, 25], ['Hungaroring', 18, 9, 12]];
const PATH = [['2023', 'První závody na motokárách'], ['2024', 'Šestá v Champions of the Future Academy a první žena, která vyhrála závod třídy OK-NJ (Cremona)'], ['2025', 'Pátá v Champions of the Future Academy, na konci roku vstup do programu McLarenu'], ['2025–26', 'Druhá v Champions of the Future Academy v Emirátech'], ['2026', 'Přestup do formulí: F4 CEZ s Jenzer Motorsport, 13. celkově, dvakrát pátá v Mostě'], ['2027', 'F1 ACADEMY v barvách McLarenu s týmem Rodin Motorsport']];
const cell = (v) => `<td class="${v <= 10 ? 'top' : ''}">${v}${typeof v === 'number' ? '.' : ''}</td>`;
function drawElla() {
  const N = window.Native, done = cal.races.filter((r) => results[r.id]?.length);
  $('ella').innerHTML = `<img src="img/ella-f4.jpg" alt="Oranžovo-černé auto F4 číslo 21 Elly Häkkinen na Slovakia Ringu"><h2>Ella Häkkinen</h2><p class="n">Česko-finská závodnice z programu McLarenu a dcera dvojnásobného mistra světa Miky Häkkinena.</p>
  <h2>Sezona 2027</h2>${stand ? `<div class="cd"><div><b>${stand.pos}.</b><span>v šampionátu</span></div><div><b>${stand.pts}</b><span>${plural(stand.pts, 'bod', 'body', 'bodů')}</span></div></div>` : ''}${done.length ? done.map((r) => `<div class="li"><b>${esc(r.name)}</b><span>${results[r.id].filter((s) => s.pos !== undefined).map((s) => `${SN[s.name] || esc(s.name)}: ${s.pos ? s.pos + '.' : 'nedojela'}`).join(', ') || 'nestartovala'}</span></div>`).join('') : '<p class="n">F1 ACADEMY začíná 19. března v Džiddě. Výsledky se sem doplní samy.</p>'}
  <h2>F4 CEZ 2026</h2><div class="cd"><div><b>17</b><span>závodů</span></div><div><b>8×</b><span>v top 10</span></div><div><b>86</b><span>bodů</span></div></div><table class="res">${SEASON.map(([n, ...v]) => `<tr><td>${n}</td>${v.map(cell).join('')}</tr>`).join('')}</table>
  <h2>Cesta nahoru</h2>${PATH.map(([y, t]) => `<div class="li y"><b>${y}</b><span>${t}</span></div>`).join('')}
  ${N?.wallpaper ? '<h2>Tapety na šířku</h2><div class="wp">' + [['s21', 's číslem 21'], ['sauto', 's celým autem'], ['sdetail', 's detailem kokpitu']].map(([k, t]) => `<div><img src="wall/${k}-nahled.jpg" alt="Tapeta ${t}">${MAC ? `<button class="btn q" data-w="${k}:home">Nastavit</button>` : `<button class="btn q" data-w="${k}:home">Plocha</button><button class="btn q" data-w="${k}:lock">Zámek</button>`}</div>`).join('') + '</div>' : ''}
  ${N?.wallpaper && !MAC ? '<h2>Tapety na výšku</h2><div class="wp"><div><img src="img/w21.jpg" alt="Tapeta s číslem 21"><button class="btn q" data-w="21:home">Plocha</button><button class="btn q" data-w="21:lock">Zámek</button></div><div><img src="img/wfoto.jpg" alt="Tapeta s detailem kokpitu"><button class="btn q" data-w="fotka:home">Plocha</button><button class="btn q" data-w="fotka:lock">Zámek</button></div></div>' : ''}
  <p class="n">Výsledky: Wikipedie a f1academy.com. Foto: CrashmasterSOAD, Wikimedia Commons, CC BY-SA 4.0 (oříznuto, upraveno). 3D model: „Formula F222 Ultimate“, CarlosCG31, CC BY 4.0 (přelakováno). Tratě: © přispěvatelé OpenStreetMap. Neoficiální aplikace, není spojená s Ellou, McLarenem ani F1 ACADEMY.</p>`;
  for (const b of $('ella').querySelectorAll('[data-w]')) b.onclick = () => N.wallpaper(...b.dataset.w.split(':'));
}
function drawNews(n) { $('news').innerHTML = '<h2>Novinky</h2>' + (n?.length ? n.map((x) => `<a class="li" href="${esc(x.url)}" target="_blank" rel="noreferrer"><b>${esc(x.title)}</b><span>${esc(x.src)}, ${new Date(x.at).toLocaleDateString('cs-CZ')}</span></a>`).join('') + '<p class="n">Jen ze závodních médií, přes Google News. Články se otevřou v prohlížeči.</p>' : n ? '<p class="n">Zatím žádné nové články.</p>' : '<p class="n">Novinky se nepodařilo načíst. Zkontroluj připojení, zkusí se to znovu při příštím otevření.</p>'); }
window.remindDenied = () => { want(false); drawCal(); };

function setCam(m) { if (!scene) return; scene.mode = m; scene.orbit.z = MINI ? 0.62 : 1; scene.orbit.a = 0.6; scene.orbit.e = m === 'map' ? 0.75 : 0.55; for (const b of $('cams').children) b.setAttribute('aria-pressed', b.dataset.m === m); }
for (const b of $('cams').children) b.onclick = () => setCam(b.dataset.m);
for (const b of document.querySelectorAll('nav button')) b.onclick = () => { for (const x of document.querySelectorAll('nav button')) { x.setAttribute('aria-selected', x === b); $(x.dataset.t).hidden = x !== b; } document.documentElement.classList.toggle('read', b.dataset.t !== 'live'); };
drawCal(); drawElla(); drawNews([]); idle(); refresh(); setInterval(refresh, 6 * 36e5); if (/demo/.test(location.hash)) startDemo(); if (/map/.test(location.hash)) setTimeout(() => setCam('map'), 300);
const tab = /tab=(\w+)/.exec(location.hash)?.[1]; if (tab) document.querySelector(`[data-t=${tab}]`)?.click();

let prev = performance.now(), tick = 0, lastIdle = null;
function frame(now) {
  const off = !(view && field && scene); if (off !== lastIdle) { lastIdle = off; document.documentElement.classList.toggle('idle', off); }
  if (off) { prev = now; if (dirty || now - tick0 > 2e4) { tick0 = now; dirty = false; head(); MINI ? drawMini() : drawLive(); } setTimeout(() => frame(performance.now()), 300); return; }
  requestAnimationFrame(frame); if (MINI && now - prev < 31) return; const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  const s = $('sheet').getBoundingClientRect(), side = s.left > 0; scene.pad = side ? { b: 0, r: s.width } : { b: s.height, r: 0 };
  if (game) game.step(dt);
  field.step(dt * (game ? game.speed : 1), view); scene.cars([...view.drivers.values()].map((d) => ({ no: d.no, f: field.dist(d.no), ella: d.ella, tag: d.ella ? `P${d.pos} ELLA` : `${d.pos} ${d.tla}`.trim(), colour: COL[parseInt(d.no) % COL.length], hide: d.status.ret || d.status.stop, pit: d.status.pit })));
  scene.render(dt); if ((tick += dt) > 0.5 || dirty) { if (tick > 0.25 || dirty === true) { tick = 0; dirty = false; head(); MINI ? drawMini() : drawLive(); } }
}
frame(performance.now()); Object.assign(window.__ella, { get view() { return view; }, get field() { return field; } });
