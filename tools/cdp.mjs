// Headless Chrome driver: node cdp.mjs <url> <script.js> <out-prefix> [timeoutSec]
// The script is evaluated in the page as an async function body; it may call `shot(name)` to take a
// screenshot (saved as <out-prefix>-<name>.png) and `log(...)`; its return value is printed as JSON.
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const [url, scriptPath, out, tSec = '240'] = process.argv.slice(2);
const port = 9300 + Math.floor(Math.random() * 500);
const dir = `${process.env.HOME}/.cache/ella-test-chrome-${port}`;

const chrome = spawn(process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome'), ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`,
  '--window-size=1280,720', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });
const kill = () => { try { chrome.kill('SIGKILL'); } catch (e) { /* gone */ } for (let i = 0; i < 5; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch (e) { /* busy */ } } };
setTimeout(() => { console.error('TIMEOUT'); kill(); process.exit(2); }, +tSec * 1000);

let ws;
for (let i = 0; i < 50; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
  } catch (e) { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 200));
}
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', async (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') {
    const txt = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
    if (txt.startsWith('__SHOT ')) {
      const name = txt.slice(7);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(`${out}-${name}.png`, Buffer.from(r.result.data, 'base64'));
      console.log('shot', `${out}-${name}.png`);
      send('Runtime.evaluate', { expression: `window.__shotDone && window.__shotDone()` });
    } else if (m.params.type === 'error' || m.params.type === 'warning' || txt.startsWith('LOG')) console.log(`[${m.params.type}]`, txt.slice(0, 400));
  }
  if (m.method === 'Runtime.exceptionThrown') console.log('[exception]', String(m.params.exceptionDetails?.exception?.description ?? JSON.stringify(m.params.exceptionDetails)).slice(0, 800));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Page.enable');
const [vw, vh, vs] = (process.env.VP || '1280,800,1').split(',').map(Number); await send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: vs, mobile: false });
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, 4000));
const body = fs.readFileSync(scriptPath, 'utf8');
const expr = `(async () => {
  const log = (...a) => console.log('LOG', ...a.map((v) => typeof v === 'string' ? v : JSON.stringify(v)));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = (name) => new Promise((r) => { window.__shotDone = r; console.log('__SHOT ' + name); });
  ${body}
})()`;
const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
console.log('RESULT', String(JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description ?? r.result ?? r.error)).slice(0, 40000));
kill();
process.exit(0);
