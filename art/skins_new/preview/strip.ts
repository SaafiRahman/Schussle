// A strip of moments of one outfit, to see how something moves: ?items=helmet.dragon%2Bjacket.dragon (a row per situation, 0.12 s apart).
import * as THREE from 'three';
import { SkierView } from '@game/render/skierView.ts';
import { LOOK, skyTexture } from '@game/render/look.ts';
import { defaultLoadout } from '@game/cosmetics.ts';
const q = new URLSearchParams(location.search), S = Number(q.get('s') ?? 230), N = 8, D = Number(q.get('step') ?? 7);
const l: any = defaultLoadout(); for (const it of (q.get('items') ?? '').split('+')) { const [c, i] = it.split('.'); l[c] = { item: i, colour: null }; }
type R = { n: string; go: number; tuck?: boolean; carve?: boolean; steer?: (t: number) => number; air?: (t: number) => boolean; a?: number };
const ROWS: R[] = [
  { n: 'standing', go: 0, a: 2.6 }, { n: 'skiing', go: 20 }, { n: 'left then right', go: 24, steer: (t) => (t < 0.45 ? -1 : 1) },
  { n: 'tuck', go: 34, tuck: true }, { n: 'brake', go: 18, carve: true, steer: () => 1 }, { n: 'jump, lands halfway', go: 24, air: (t) => t < 0.42 },
];
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
r.setPixelRatio(1); r.setSize(S * N, S * ROWS.length); r.setScissorTest(true); r.autoClear = false;
const scene = new THREE.Scene(); scene.background = skyTexture(LOOK.sky);
scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, LOOK.hemiIntensity));
const sun = new THREE.DirectionalLight(LOOK.sun, LOOK.sunIntensity); sun.position.set(...LOOK.sunDir).multiplyScalar(40); scene.add(sun);
const snow = new THREE.Mesh(new THREE.CircleGeometry(400, 40).rotateX(-Math.PI / 2), new THREE.MeshToonMaterial({ color: 0xeef4ff })); snow.position.y = -0.01; scene.add(snow);
(async () => {
  const sk = new SkierView(scene) as any; sk.wear(l);
  for (let k = 0; k < 200 && !(sk.ready && Object.keys(l).every((c) => c === 'trail' || (sk.parts.get(c) ?? []).some((m: any) => m.name.startsWith(c + l[c].item)))); k++) await new Promise((f) => setTimeout(f, 50));
  let clock = 5000; performance.now = () => clock;
  ROWS.forEach((row, ri) => {
    let z = 0;
    for (let n = -90; n < N * D; n++) {
      const t = n / 60, air = !!row.air?.(t) && t > -0.4; clock += 1000 / 60; z += row.go / 60; const y = air ? Math.max(0, 1.1 - ((t - 0.01) / 0.42) ** 2 * 1.1) : 0;
      sk.last = clock - 1000 / 60; sk.update(0, y, z, 0, 0, row.steer?.(t) ?? 0, row.go, !!row.tuck, !!row.carve, air, null, false);
      if (n < 0 || n % D) continue;
      const a = row.a ?? Math.PI - 0.55, cam = new THREE.PerspectiveCamera(34, 1, 0.05, 900); cam.position.set(Math.sin(a) * 4.4, 2, z + Math.cos(a) * 4.4); cam.lookAt(0, 0.85 + y * 0.6, z - 0.2);
      const x = (n / D) * S, Y = (ROWS.length - 1 - ri) * S; snow.position.z = z; r.setViewport(x, Y, S, S); r.setScissor(x, Y, S, S); r.clear(); r.render(scene, cam);
    }
    const d = document.createElement('div'); d.textContent = row.n; d.style.cssText = `position:absolute;left:4px;top:${ri * S + 3}px;font:bold 13px sans-serif;background:#fffc;padding:1px 4px`; document.body.append(d);
  });
  document.title = 'done';
})();
