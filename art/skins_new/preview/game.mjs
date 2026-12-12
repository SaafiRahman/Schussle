// node game.mjs outPrefix jobs.json : jobs = [{name, loadout:{cat:[item,colourHex|null]}, cat:'helmet'|null, play:bool}]
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const [out, jobsFile] = process.argv.slice(2); const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
const port = 9800 + (process.pid % 190), W = 1280, H = 720;
const p = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${path.join(os.tmpdir(), 'skg' + process.pid)}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sl = (ms) => new Promise((f) => setTimeout(f, ms)); let t;
for (let i = 0; i < 60; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); if (t) break; } catch {} await sl(200); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((f) => (ws.onopen = f)); let id = 0; const cb = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) cb.get(m.id)?.(m.result); else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', (m.params.exceptionDetails.exception?.description ?? '').slice(0, 300)); };
const send = (method, params = {}) => new Promise((f) => { const i = ++id; cb.set(i, f); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }))?.result?.value;
const key = (type, code, k, vk) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: vk });
const shot = async (n) => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${out}_${n}.png`, Buffer.from(s.data, 'base64')); console.log(n); };
await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
// Keep test runs off the live leaderboard: block Supabase.
await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['*supabase*'] });
for (const j of jobs) {
  await send('Page.navigate', { url: 'http://localhost:5198/' }); await sl(1500);
  const l = {}; for (const [c, [item, col]] of Object.entries(j.loadout)) l[c] = { item, colour: col === null ? null : parseInt(col, 16) };
  await ev(`localStorage.setItem('skidle.loadout', ${JSON.stringify(JSON.stringify(l))})`);
  await send('Page.navigate', { url: 'http://localhost:5198/' }); await sl(j.wait ?? 9000);
  if (j.cat) { await key('keyDown', 'KeyC', 'c', 67); await key('keyUp', 'KeyC', 'c', 67); await sl(2500); await ev(`document.querySelector('#custom-cats button[data-c="${j.cat}"]').click()`); await sl(5000); await shot(j.name + '_custom'); }
  if (j.play) {
    if (j.cat) { await key('keyDown', 'Escape', 'Escape', 27); await key('keyUp', 'Escape', 'Escape', 27); await sl(1500); }
    await key('keyDown', 'Space', ' ', 32); await key('keyUp', 'Space', ' ', 32); await sl(j.playWait ?? 9000);
    await shot(j.name + '_play'); await key('keyDown', 'KeyW', 'w', 87); await sl(2500); await shot(j.name + '_tuck'); await key('keyUp', 'KeyW', 'w', 87);
  }
}
await send('Browser.close'); await sl(300); p.kill(); process.exit(0);
