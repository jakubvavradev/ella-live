// Newer release on GitHub? Asked at most once in six hours; nothing about the user is sent.
import { store } from './data.js';
const REPO = 'jakubvavradev/ella-live', num = (v) => String(v).replace(/^v/, '').split('.').map(Number);
export const newer = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
export const pickRelease = (r, mac) => { const a = (r.assets || []).find((x) => x.name.endsWith(mac ? '.zip' : '.apk')), ok = a?.browser_download_url?.startsWith(`https://github.com/${REPO}/releases/download/`); return ok && /^v?\d+(\.\d+){1,2}$/.test(r.tag_name) ? { v: r.tag_name.replace(/^v/, ''), url: a.browser_download_url, page: `https://github.com/${REPO}/releases/latest` } : null; };
export async function update(mac, have = __V__) {
  let c = store.get('x:update', null); if (!c || Date.now() - c.at > 216e5) try { const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`); if (r.ok) { c = { at: Date.now(), v: pickRelease(await r.json(), mac) }; store.set('x:update', c); } } catch { /* offline */ }
  return c?.v && newer(c.v.v, have) ? c.v : null;
}
