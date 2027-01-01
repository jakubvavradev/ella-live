import { store } from './data.js';
export const wanted = () => store.get('remind', false); export const want = (v) => store.set('remind', v);
/** Notifications: a quarter of an hour before every known session, otherwise the evening before the weekend. */
export function reminders(races, sessions, now = Date.now()) {
  const out = []; for (const r of races) { if (r.s !== 'F1A') continue; const a = Date.parse(r.from + 'T00:00:00'), b = Date.parse(r.to + 'T00:00:00') + 2 * 864e5, s = sessions.filter((x) => Date.parse(x.start) >= a - 864e5 && Date.parse(x.start) < b);
    if (s.length) for (const x of s) out.push({ at: Date.parse(x.start) - 9e5, title: `${r.name}: za 15 minut`, body: x.cs || x.name }); else out.push({ at: a - 6 * 36e5, title: `Zítra začíná ${r.name}`, body: 'Závodní víkend F1 ACADEMY' }); }
  return out.filter((x) => x.at > now).sort((x, y) => x.at - y.at).slice(0, 40);
}
