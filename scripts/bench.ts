// Frame-rate benchmark: Edge in the background on this computer's graphics card skis today's
// mountain (the bot's run, played as a replay, so it's the same run every time) and reports frames
// per second, slow frames, the game's own work per frame, draw calls and triangles.
// Usage: npm run dev   (in another terminal), then
//        npm run bench                      PC (1280×720) and a rough phone (390×844 at 3×, CPU 4× slower)
//        npm run bench -- --only pc|phone   just one
//        npm run bench -- --view mountain   Mountain Cam instead of the chase camera
//        npm run bench -- --view customize  Customize, with the camera circling the skier the whole time (dragged)
//        npm run bench -- --view menu       the main menu (nothing moving but snow), for comparison
//        npm run bench -- --noblur          with every blurred glass panel turned off (to see what the blur costs)
//        npm run bench -- --url http://localhost:4173/   another address (e.g. npm run preview)
//        npm run bench -- --profile             also list the functions that take the most time
//        npm run bench -- --cpu 1               the phone's processor at full speed (its GPU time is only right
//                                               then: a slowed processor makes the graphics card wait, and that counts)
// The phone is only roughly a phone: its screen and a slowed-down processor, but still this graphics card.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const URL_ = arg('url', 'http://localhost:5173/');
const ONLY = arg('only', '');
const VIEW = ({ mountain: 'overview', customize: 'customize', menu: 'menu' } as Record<string, string>)[arg('view', 'chase')] ?? 'chase';
const NOBLUR = process.argv.includes('--noblur');
const PROFILE = process.argv.includes('--profile');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

interface Profile { name: string; width: number; height: number; scale: number; mobile: boolean; cpu: number }
const PROFILES: Profile[] = [
  { name: 'pc', width: 1280, height: 720, scale: 1, mobile: false, cpu: 1 },
  { name: 'phone', width: 390, height: 844, scale: 3, mobile: true, cpu: 4 },
].filter((p) => !ONLY || p.name === ONLY).map((p) => (process.argv.includes('--cpu') ? { ...p, cpu: Number(arg('cpu', '1')) } : p));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run(p: Profile): Promise<Record<string, unknown>> {
  const dir = mkdtempSync(join(tmpdir(), 'bench-'));
  const port = 9400 + Math.floor(Math.random() * 400);
  const edge = spawn(EDGE, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`,
    '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-gpu-vsync', '--disable-frame-rate-limit', // uncapped: shows how much room there is
    `--window-size=${p.width},${p.height}`, 'about:blank',
  ]);
  try {
    let tabs: { type: string; webSocketDebuggerUrl: string }[] = [];
    for (let i = 0; i < 50 && !tabs.length; i++) {
      try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(200); }
    }
    const ws = new WebSocket(tabs.find((t) => t.type === 'page')!.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0;
    const wait = new Map<number, (d: { result?: { result?: { value?: unknown }; exceptionDetails?: unknown } }) => void>();
    ws.addEventListener('message', (m) => {
      const d = JSON.parse(String(m.data));
      wait.get(d.id)?.(d);
      wait.delete(d.id);
    });
    const send = (method: string, params: object = {}) => new Promise<{ result?: { result?: { value?: unknown }; exceptionDetails?: unknown } }>((r) => {
      wait.set(++id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
    const ev = async (expression: string) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result?.result?.value;
    };

    await send('Page.enable');
    // Keep it off the live database: no anonymous sign-ins or leaderboard calls from the benchmark.
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*.supabase.co*'] });
    await send('Emulation.setDeviceMetricsOverride', { width: p.width, height: p.height, deviceScaleFactor: p.scale, mobile: p.mobile });
    if (p.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // Best graphics (auto would step down mid-run and blur the comparison), the chosen camera, no welcome popup.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `try {
      localStorage.setItem('skidle.graphics', 'high'); localStorage.setItem('skidle.replayView', '${VIEW}');
    } catch {}
    // Time each frame and the game's own work in it (the requestAnimationFrame callback).
    window.__b = { on: false, t: [], js: [], calls: [], tris: [], gpu: [] };
    const raf = window.requestAnimationFrame.bind(window);
    let last = 0;
    // The graphics card's own time per frame, where the browser allows it (EXT_disjoint_timer_query_webgl2).
    let gl = null, tq = null; const pending = [];
    const gpuBegin = () => {
      if (!window.__b.on) return null;
      if (!gl) { const c = document.getElementById('game'); gl = c && c.getContext('webgl2'); tq = gl && gl.getExtension('EXT_disjoint_timer_query_webgl2'); }
      if (!tq) return null;
      const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); return q;
    };
    const gpuPoll = () => {
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = pending.shift();
        if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) window.__b.gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q);
      }
    };
    window.requestAnimationFrame = (cb) => raf((now) => {
      const q = gpuBegin();
      const s = performance.now(); cb(now); const e = performance.now();
      if (q) { gl.endQuery(tq.TIME_ELAPSED_EXT); pending.push(q); gpuPoll(); }
      const b = window.__b;
      if (b.on) {
        if (last) b.t.push(now - last);
        b.js.push(e - s);
        const r = window.skidle && window.skidle.renderer;
        if (r) { b.calls.push(r.info.render.calls); b.tris.push(r.info.render.triangles); }
      }
      last = now;
    });` });
    // Menu views: arrive as a returning player (welcome and bunny hill seen), so the game opens on the menu.
    if (VIEW === 'menu' || VIEW === 'customize') {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('skidle.welcomed', '1'); localStorage.setItem('skidle.bunny', '1'); } catch {}` });
    }
    await send('Page.navigate', { url: URL_ });
    for (let i = 0; i < 60 && !(await ev('!!window.skidle').catch(() => false)); i++) await sleep(500);
    if (!(await ev('!!window.skidle'))) throw new Error(`the game didn't load at ${URL_} (is npm run dev running?)`);
    await sleep(2500);
    await ev(`document.getElementById('welcome-skip')?.click(); true`);
    const gpu = await ev(`(() => { const gl = document.createElement('canvas').getContext('webgl2'); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })()`);
    if (NOBLUR) await ev(`(() => { const st = document.createElement('style'); st.textContent = '*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }'; document.head.append(st); return true; })()`);
    let secs = 17;
    if (VIEW === 'chase' || VIEW === 'overview') {
      // The bot's run of today's mountain, played back as a replay.
      secs = (await ev(`(async () => {
        const { runBot } = await import('/src/gen/bot.ts');
        const k = window.skidle; const bot = runBot(k.world, 120);
        window.__run = bot.inputs; k.watchRun(bot.inputs, 'bench', 'Bench', null);
        return bot.inputs.length / 60;
      })()`)) as number;
    } else if (VIEW === 'customize') await ev(`document.getElementById('customize').click(); true`);
    // Customize: hold the mouse down on the skier's area and keep dragging, so the camera circles all the time.
    let dragging = false;
    const drag = async () => {
      const at = (await ev(`(() => { const r = document.getElementById('custom-preview').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`)) as [number, number];
      const [x0, y0] = at;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
      let t = 0;
      while (dragging) {
        t += 1;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + Math.sin(t / 30) * 120, y: y0, button: 'left', buttons: 1 });
        await sleep(8);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0, y: y0, button: 'left', clickCount: 1 });
    };
    if (p.cpu > 1) await send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    await sleep(1500); // let it settle (shaders, first frames)
    await ev('window.__b.on = true');
    let dragDone: Promise<void> | null = null;
    if (VIEW === 'customize') {
      dragging = true;
      dragDone = drag();
    }
    if (PROFILE) {
      await send('Profiler.enable');
      await send('Profiler.setSamplingInterval', { interval: 200 });
      await send('Profiler.start');
    }
    await sleep(Math.min(secs - 2, 40) * 1000);
    dragging = false;
    await dragDone;
    let hot: string[] = [];
    if (PROFILE) {
      const prof = (await send('Profiler.stop')) as unknown as { result: { profile: CpuProfile } };
      hot = hotspots(prof.result.profile);
    }
    const r = (await ev(`(() => {
      const b = window.__b; const t = b.t.slice().sort((x, y) => x - y); const js = b.js.slice().sort((x, y) => x - y);
      const q = (a, f) => a[Math.min(a.length - 1, Math.floor(a.length * f))];
      const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      const total = b.t.reduce((x, y) => x + y, 0) / 1000;
      return {
        fps: Math.round(b.t.length / total), frameMs: q(t, 0.5).toFixed(1), p95Ms: q(t, 0.95).toFixed(1), p99Ms: q(t, 0.99).toFixed(1),
        worstMs: t[t.length - 1].toFixed(0), over33ms: b.t.filter((x) => x > 33.4).length, over100ms: b.t.filter((x) => x > 100).length,
        jsMs: avg(b.js).toFixed(2), jsP95Ms: q(js, 0.95).toFixed(2),
        gpuMs: b.gpu.length ? avg(b.gpu).toFixed(2) : 'n/a', gpuP95Ms: b.gpu.length ? b.gpu.slice().sort((x, y) => x - y)[Math.floor(b.gpu.length * 0.95)].toFixed(2) : 'n/a',
        calls: Math.round(avg(b.calls)), trisK: Math.round(avg(b.tris) / 1000), seconds: total.toFixed(1),
      };
    })()`)) as Record<string, unknown>;
    ws.close();
    if (hot.length) console.log(`  where ${p.name}'s time goes (share of all samples, by function, own time):\n${hot.join('\n')}`);
    return { profile: p.name, ...r, gpu };
  } finally {
    edge.kill();
    await sleep(500);
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* Edge may still hold it */ }
  }
}

interface CpuProfile {
  nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[];
  samples: number[];
}
/** The functions with the most samples of their own (not counting what they call). */
function hotspots(p: CpuProfile): string[] {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const count = new Map<string, number>();
  for (const s of p.samples) {
    const f = byId.get(s)!.callFrame;
    const file = f.url.replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, '');
    const key = `${f.functionName || '(anonymous)'}  ${file}${file ? `:${f.lineNumber + 1}` : ''}`;
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const total = p.samples.length;
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, n]) => `  ${((100 * n) / total).toFixed(1).padStart(5)} %  ${k}`);
}

const rows: Record<string, unknown>[] = [];
for (const p of PROFILES) {
  process.stdout.write(`${p.name} (${p.width}×${p.height}${p.scale > 1 ? ` at ${p.scale}×` : ''}${p.cpu > 1 ? `, CPU ${p.cpu}× slower` : ''}, ${({ overview: 'Mountain Cam', customize: 'Customize, circling', menu: 'menu' } as Record<string, string>)[VIEW] ?? 'chase camera'}${NOBLUR ? ', no blur' : ''}) …\n`);
  rows.push(await run(p));
}
console.log(`\nGraphics card: ${rows[0]?.gpu}`);
console.table(rows.map(({ gpu: _g, ...r }) => r));
console.log('fps: uncapped frames a second · frameMs/p95/p99: frame length (half / 95 % / 99 % of frames are shorter)\n' +
  'over33ms: frames slower than 30 fps (stutters) · jsMs: the game\'s own work per frame (CPU) · gpuMs: the graphics card\'s time per frame · calls / trisK: draw calls and thousands of triangles');
process.exit(0);
