// News, calendar and results from the web. The pages do not allow cross-site reads, so the app fetches them (only these keys).
import { isElla } from './timing.js';
const wait = new Map(); let seq = 0;
window.extDone = (id, text) => { wait.get(id)?.(text); wait.delete(id); };
const raw = (key) => new Promise((ok) => { if (!window.Native?.load) return ok(null); const id = ++seq; wait.set(id, ok); window.Native.load(id, key); setTimeout(() => { if (wait.delete(id)) ok(null); }, 25e3); });
export const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } } };
/** Parsed answer, kept for `ttl` minutes; offline the last one is used. */
async function cached(key, ttl, parse) { const c = store.get('x:' + key); if (c && Date.now() - c.at < ttl * 6e4) return c.v; const t = await raw(key); try { if (t) { const v = parse(t); store.set('x:' + key, { at: Date.now(), v }); return v; } } catch { /* the page changed */ } return c?.v ?? null; }
export const page = (t) => JSON.parse(/__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(t)[1]).props.pageProps.pageData;

// racing media only, no gossip
const SRC = /^(formula 1|f1 academy|mclaren|motorsport\.com|the race|racefans|formula scout|crash|planetf1|f1i|racer|autosport|feeder series|f4[- ]cez|motorsport week|gpblog|pit debrief|racingnews365|autoracing1|formula live pulse|the-race|isport|sport\.cz|čt sport|f1sport|f1news|motorsport magazine|grandprix|news\.gp|racers)/i;
export function parseNews(t) {
  const d = new DOMParser().parseFromString(t, 'text/xml'), seen = new Set();
  return [...d.querySelectorAll('item')].map((i) => { const src = i.querySelector('source')?.textContent || '', full = i.querySelector('title')?.textContent || ''; return { src, title: full.endsWith(' - ' + src) ? full.slice(0, -src.length - 3) : full, url: i.querySelector('link')?.textContent || '', at: Date.parse(i.querySelector('pubDate')?.textContent) || 0 }; })
    .filter((n) => n.url.startsWith('https://') && SRC.test(n.src) && /h[aä]kkinen/i.test(n.title) && !seen.has(n.title) && seen.add(n.title)).sort((a, b) => b.at - a.at).slice(0, 40);
}
export const news = () => cached('news', 60, parseNews);
export const parseCalendar = (t, year = 2027) => page(t).Races.filter((r) => +r.RaceStartDate.slice(0, 4) >= year).map((r) => ({ id: r.RaceId, from: r.RaceStartDate, sessions: (r.Sessions || []).filter((s) => s.SessionStartTime && !s.Unconfirmed).map((s) => ({ name: s.SessionName, start: s.SessionStartTime, end: s.SessionEndTime, done: !!s.SessionResultsAvailable, race: s.SessionCode === 'RESULT' })) }));
export const calendar = () => cached('calendar', 180, (t) => parseCalendar(t));
/** her result in every session of one weekend */
export const parseResult = (t, who = isElla) => page(t).SessionResults.filter((s) => s.SessionResultsAvailable).map((s) => { const r = (s.Results || []).find((x) => who(`${x.DriverForename} ${x.DriverSurname}`)); return { name: s.SessionName, race: s.SessionType !== 'PRACTICE' && s.SessionType !== 'QUALIFYING', pos: r ? (/^\d+$/.test(r.DisplayFinishPosition) ? r.FinishPosition : null) : undefined, shown: r?.DisplayFinishPosition, best: r?.Best, of: s.Results?.length }; });
export const result = (id) => cached('results:' + id, 30, (t) => parseResult(t));
export const parseStanding = (t, who = isElla, year = '2027') => { const p = page(t); if (!p.Season.includes(year)) return null; const r = p.Standings.find((x) => who(x.FullName)); return r ? { pos: r.Position, pts: r.TotalPoints } : null; };
export const standing = () => cached('standings', 60, (t) => parseStanding(t));
