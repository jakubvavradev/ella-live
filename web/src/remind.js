import { store } from './data.js';
export const wanted = () => store.get('remind', true); export const want = (v) => store.set('remind', v);
const H = 36e5, hm = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' });
/** Sessions of one weekend: those in our calendar file, otherwise the organiser's. */
export const sessionsOf = (r, all) => { if (r.sessions?.length) return r.sessions; if (r.s !== 'F1A') return []; const a = Date.parse(r.from + 'T00:00:00') - 24 * H, b = Date.parse(r.to + 'T00:00:00') + 48 * H; return all.filter((x) => Date.parse(x.start) >= a && Date.parse(x.start) < b); };
/** Notifications: 15 minutes before and at the start of every known session; without times the evening before and each morning.
 *  The same rules are in android Remind.kt and in the home script for the lights. */
export function reminders(races, sessions, watch = {}, now = Date.now()) {
  const out = []; for (const r of races) { const w = watch[r.s] || { text: '', url: '' }, s = sessionsOf(r, sessions), maybe = r.s === 'FWS' ? ' Její start není potvrzený.' : '';
    for (const x of s) { const t = Date.parse(x.start), n = x.cs || x.name, tr = /practice|trénink/i.test(x.name + n), body = `${r.name}, ${hm(t)}. ${tr ? 'Trénink se obvykle nevysílá, pořadí najdeš v Ella Live.' : w.text + '.'}${maybe}`, url = tr ? '' : w.url; out.push({ at: t - 9e5, title: `${n} za 15 minut`, body, url }, { at: t, title: `${n} právě začíná`, body, url }); }
    if (!s.length) { const a = new Date(r.from + 'T00:00:00'), b = new Date(r.to + 'T00:00:00'); out.push({ at: +a - 6 * H, title: `Zítra začíná ${r.name}`, body: `${w.text}.${maybe}`, url: w.url }); for (const d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) out.push({ at: new Date(d).setHours(8), title: `Dnes je na programu ${r.name}`, body: `Přesný čas ještě neznám. ${w.text}.${maybe}`, url: w.url }); } }
  return out.filter((x) => x.at > now).sort((x, y) => x.at - y.at).slice(0, 40);
}
