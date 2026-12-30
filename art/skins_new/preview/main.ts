import * as THREE from 'three';
import { SkierView } from '@game/render/skierView.ts';
import { LOOK, skyTexture } from '@game/render/look.ts';
import { CAMERA } from '@game/config.ts';
import { defaultLoadout } from '@game/cosmetics.ts';
// ?items=helmet.viking,helmet.beanie|jacket.bell&colour=helmet:hex  one row per item ('+' combines)
const q = new URLSearchParams(location.search);
const rows = (q.get('items') ?? '').split(',');
const S = Number(q.get('s') ?? 230);
const extra: Record<string, number> = Object.fromEntries((q.get('colour') ?? '').split(';').filter(Boolean).map((x) => { const [a, b] = x.split(':'); return [a, parseInt(b, 16)]; }));
// camera: angle (0 = face, PI = behind), dist, height, look height, fov, pose flags
type V = { n: string; a: number; d: number; h: number; l: number; f: number; tuck?: boolean; carve?: boolean; steer?: number; air?: boolean; go?: number; boost?: number };
const VIEWS: V[] = [
  { n: 'menu', a: 0.45, d: 4.0, h: 1.4, l: 0.95, f: 32 },
  { n: 'back', a: Math.PI - 0.35, d: 4.0, h: 1.7, l: 0.95, f: 32 },
  { n: 'tuckF', a: 0.7, d: 4.0, h: 1.3, l: 0.75, f: 32, tuck: true },
  { n: 'tuckS', a: Math.PI / 2, d: 4.0, h: 1.2, l: 0.75, f: 32, tuck: true },
  { n: 'tuckB', a: Math.PI - 0.3, d: 4.0, h: 2.2, l: 0.75, f: 32, tuck: true },
  { n: 'carveL', a: Math.PI, d: 4.0, h: 2.0, l: 0.8, f: 32, carve: true, steer: -1 },
  { n: 'carveF', a: 0.3, d: 4.0, h: 1.3, l: 0.8, f: 32, carve: true, steer: 1 },
  { n: 'air', a: 2.2, d: 4.4, h: 1.5, l: 0.9, f: 34, air: true },
  { n: 'slow', a: 2.2, d: 6, h: 1.7, l: 0.8, f: 32, go: 8 },
  { n: 'mid', a: 2.2, d: 6, h: 1.7, l: 0.8, f: 32, go: 20 },
  { n: 'fast', a: 2.2, d: 6, h: 1.7, l: 0.8, f: 32, go: 38, tuck: true },
  { n: 'boost', a: 2.2, d: 6, h: 1.7, l: 0.8, f: 32, go: 30, boost: 5 },
  { n: 'game', a: Math.PI, d: 8, h: 3.4, l: 0.8, f: 14 },
];
const views = q.get('views') ? VIEWS.filter((v) => q.get('views')!.split(',').includes(v.n)) : VIEWS;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
r.setPixelRatio(1); r.setSize(S * views.length, S * rows.length); r.setScissorTest(true); r.autoClear = false;
const labels = document.createElement('div'); document.body.append(labels);
const scene = new THREE.Scene(); scene.background = skyTexture(LOOK.sky);
scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, LOOK.hemiIntensity));
const sun = new THREE.DirectionalLight(LOOK.sun, LOOK.sunIntensity); sun.position.set(...LOOK.sunDir).multiplyScalar(40); scene.add(sun);
const snow = new THREE.Mesh(new THREE.CircleGeometry(60, 40).rotateX(-Math.PI / 2), new THREE.MeshToonMaterial({ color: 0xeef4ff })); snow.position.y = -0.01; scene.add(snow);
const wait = (ms: number) => new Promise((f) => setTimeout(f, ms));
(async () => {
  for (let ri = 0; ri < rows.length; ri++) {
    const l: any = defaultLoadout();
    for (const it of rows[ri].split('+')) { const [c, i] = it.split('.'); l[c] = { item: i, colour: extra[c] ?? null }; }
    for (const c in extra) if (l[c]) l[c].colour = extra[c];
    const sk = new SkierView(scene); sk.wear(l); sk.setSouls(Number(q.get("souls") ?? 2));
    for (let k = 0; k < 100 && !(sk as any).ready; k++) await wait(50);
    for (const it of rows[ri].split('+')) if (false) {
      (sk as any).parts.set('poles', []); const ms: any[] = [];
      for (const b of (sk as any).bones) for (const ch of [...b.children]) if (ch.name.startsWith('polesclassic')) ch.removeFromParent();
      await (sk as any).swap('poles', it.slice(6));
    }
    for (let k = 0; k < 200; k++) { const ws = (sk as any).wearing as Map<string, string>; const ok = Object.keys(l).every((c) => c === 'trail' || (((sk as any).parts.get(c) ?? []).some((m: any) => m.name.startsWith(c + l[c].item)))); if (ok) break; await wait(30); }
    views.forEach((v, vi) => {
      (sk as any).w = { tuck: 0, brake: 0, left: 0, right: 0, air: 0, crash: 0, bank: 0 };
      // Really skiing (still on the menu), so everything loose hangs and streams as it does in the game.
      const go = v.go ?? (v.n === 'menu' ? 0 : 25), STEPS = 110; for (let n = 0; n < STEPS; n++) { if (v.boost && n === STEPS - v.boost) (sk as any).boost = 1; (sk as any).last = performance.now() - 1000 / 60; sk.update(0, 0, (n + 1 - STEPS) * go / 60, 0, 0, v.steer ?? 0, go, !!v.tuck, !!v.carve, !!v.air, null, false); }
      const cam = new THREE.PerspectiveCamera(v.f, 1, 0.05, 300);
      cam.position.set(Math.sin(v.a) * v.d, v.h, Math.cos(v.a) * v.d); cam.lookAt(0, v.l, 0);
      if (q.get('focus') && v.n !== 'game') { const o = (sk as any).bones.find((b: any) => b.name === q.get('focus')); const c = o.getWorldPosition(new THREE.Vector3()); c.y += Number(q.get('dy') ?? 0.12); const z = Number(q.get('zoom') ?? 0.42); cam.position.set(c.x + Math.sin(v.a) * v.d * z, c.y + (v.h - v.l) * z, c.z + Math.cos(v.a) * v.d * z); cam.lookAt(c); }
      const x = vi * S, y = (rows.length - 1 - ri) * S; r.setViewport(x, y, S, S); r.setScissor(x, y, S, S); r.clear(); r.render(scene, cam);
    });
    scene.remove((sk as any).root); scene.remove((sk as any).shadow);
    const d = document.createElement('div'); d.textContent = rows[ri]; d.style.cssText = `position:absolute;left:4px;top:${ri * S + 3}px;font:bold 13px sans-serif;color:#000;background:#fffc;padding:1px 4px`; document.body.append(d);
  }
  document.title = 'done';
})();
