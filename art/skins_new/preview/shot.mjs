// node shot.mjs out.png "url" w h
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const [out, url, w, h] = process.argv.slice(2);
const port = 9400 + (process.pid % 400);
const p = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${path.join(os.tmpdir(), 'sk' + process.pid)}`, `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
const sl = (ms) => new Promise((f) => setTimeout(f, ms));
let t; for (let i = 0; i < 60; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); if (t) break; } catch {} await sl(200); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((f) => (ws.onopen = f));
let id = 0; const cb = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { cb.get(m.id)?.(m.result); } else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('ERR', m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); };
const send = (method, params = {}) => new Promise((f) => { const i = ++id; cb.set(i, f); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
for (let i = 0; i < 300; i++) { const r = await send('Runtime.evaluate', { expression: 'document.title' }); if (r?.result?.value === 'done') break; await sl(300); if (i === 299) console.log('TIMEOUT'); }
const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out, Buffer.from(s.data, 'base64'));
await send('Browser.close'); await sl(300); p.kill(); console.log('ok', out); process.exit(0);
