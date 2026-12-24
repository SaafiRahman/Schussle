// The podium's crowd in other players' outfits. A few hundred full skiers would be far too slow, so each
// outfit is dressed once, photographed in a few poses (standing, cheering, one arm up; from behind for the pit,
// from the front for the banks), and the crowd is made of those pictures. Render-only.
import * as THREE from 'three';
import { FANS } from '../config.ts';
import type { Loadout } from '../cosmetics.ts';
import type { Spot } from './crowd3d.ts';
import { SkierView } from './skierView.ts';

/** arms: how far each is raised (degrees out from hanging). front: seen from the front, turned a little. */
const SHOTS = [
  { arms: [8, 8], front: false }, { arms: [152, 152], front: false }, { arms: [165, 35], front: false },
  { arms: [8, 8], front: true }, { arms: [150, 155], front: true }, { arms: [40, 165], front: true },
] as const;
/** The key and sky light the pictures are taken in; turned with the camera, `a` round the skier. */
function studio(): { scene: THREE.Scene; light: (a: number) => void } {
  const scene = new THREE.Scene(), key = new THREE.DirectionalLight(0xfff1d6, 1.75);
  scene.add(new THREE.HemisphereLight(0xbcd0ff, 0x4a58b8, 1.45), key);
  return { scene, light: (a) => key.position.set(Math.sin(a) * 6 - Math.cos(a) * 4, 8, Math.cos(a) * 6 + Math.sin(a) * 4) };
}

/** Head-and-shoulders pictures of the top three for the big screen (bigScreen.ts), each with a pose of their own. */
export async function portraits(renderer: THREE.WebGLRenderer, outfits: Loadout[]): Promise<HTMLCanvasElement[]> {
  const [w, h] = FANS.portrait, { scene, light } = studio(), view = new SkierView(scene), all: HTMLCanvasElement[] = [];
  const target = new THREE.WebGLRenderTarget(w, h, { samples: 4 }), data = new Uint8Array(w * h * 4);
  const cam = new THREE.PerspectiveCamera(20, w / h, 0.1, 30);
  const srgb = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * (i / 255 <= 0.0031308 ? (i / 255) * 12.92 : 1.055 * (i / 255) ** (1 / 2.4) - 0.055));
  for (let i = 0; i < outfits.length; i++) {
    view.wear(outfits[i]);
    await view.dressed();
    view.update(0, 0, 0, -99, 0, 0, 0, false, false, false, null, false);
    view.stand([12, 16, 12][i % 3], [158, 16, 12][i % 3]); // (the winner with a fist up)
    const a = [0.35, 0.5, -0.5][i % 3];
    cam.position.set(Math.sin(a) * 5, 1.5, Math.cos(a) * 5);
    cam.lookAt(0, FANS.portraitAt, 0);
    light(a);
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, data);
    renderer.setRenderTarget(was);
    renderer.setClearAlpha(alpha);
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true })!, img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // upside down, linear, and faded at the edges
      const from = ((h - 1 - y) * w + x) * 4, to = (y * w + x) * 4, al = data[from + 3];
      for (let k = 0; k < 3; k++) img.data[to + k] = al ? srgb[Math.min(255, Math.round((data[from + k] * 255) / al))] : 0;
      img.data[to + 3] = al;
    }
    g.putImageData(img, 0, 0);
    all.push(cv);
  }
  target.dispose();
  scene.clear();
  return all;
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

/** All the outfits' pictures on one sheet. */
export interface FanSheet { target: THREE.WebGLRenderTarget; outfits: number; cols: number; rows: number }

/** Dress and photograph them, an outfit at a time so nothing on screen waits. Null if `stop` says so. */
export async function photographFans(renderer: THREE.WebGLRenderer, outfits: Loadout[], stop: () => boolean): Promise<FanSheet | null> {
  const [w, h] = FANS.cell, cols = Math.floor(2048 / w), rows = Math.ceil((outfits.length * SHOTS.length) / cols);
  // Each outfit is drawn on a small smooth-edged strip, which is then copied onto the sheet: finishing off the
  // whole sheet after every picture is what would make the show stutter.
  const target = new THREE.WebGLRenderTarget(cols * w, rows * h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, depthBuffer: false });
  const strip = new THREE.WebGLRenderTarget(SHOTS.length * w, h, { type: THREE.HalfFloatType, samples: 4 });
  const { scene, light } = studio(), tall = FANS.height, wide = (tall * w) / h;
  const cam = new THREE.OrthographicCamera(-wide / 2, wide / 2, tall, 0, 0.1, 20);
  const view = new SkierView(scene);
  renderer.initRenderTarget(target);
  const end = () => {
    strip.dispose();
    scene.clear();
  };
  for (let i = 0; i < outfits.length; i++) {
    view.wear(outfits[i]);
    await view.dressed();
    await new Promise((r) => setTimeout(r, FANS.pause)); // spread out over the ceremony
    await nextFrame();
    view.update(0, 0, 0, -99, 0, 0, 0, false, false, false, null, false);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(strip); // (shaders are made for where they draw)
    const made = renderer.compileAsync(scene, cam);
    renderer.setRenderTarget(was);
    await made;
    await nextFrame();
    if (stop()) {
      target.dispose();
      end();
      return null;
    }
    const clear = renderer.autoClear, alpha = renderer.getClearAlpha(), shadows = renderer.shadowMap.autoUpdate;
    strip.scissorTest = false;
    strip.viewport.set(0, 0, strip.width, h);
    renderer.setRenderTarget(strip);
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearAlpha(0);
    renderer.clear();
    SHOTS.forEach((s, k) => {
      view.stand(s.arms[0], s.arms[1]);
      const a = s.front ? -0.75 : Math.PI; // the skier faces +z: where the camera is, round them
      cam.position.set(Math.sin(a) * 8, 0.55, Math.cos(a) * 8);
      cam.lookAt(0, 0, 0);
      cam.position.y = 0;
      light(a);
      strip.viewport.set(k * w, 0, w, h);
      strip.scissor.copy(strip.viewport);
      strip.scissorTest = true;
      renderer.setRenderTarget(strip);
      renderer.render(scene, cam);
    });
    renderer.setRenderTarget(was);
    renderer.autoClear = clear;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.setClearAlpha(alpha);
    SHOTS.forEach((_, k) => {
      const at = i * SHOTS.length + k;
      renderer.copyTextureToTexture(strip.texture, target.texture, new THREE.Box2(new THREE.Vector2(k * w, 0), new THREE.Vector2((k + 1) * w, h)), new THREE.Vector2((at % cols) * w, Math.floor(at / cols) * h));
    });
  }
  end();
  return { target, outfits: outfits.length, cols, rows };
}

export class Fans {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly cell: THREE.InstancedBufferAttribute;
  private readonly people: (Spot & { who: number; front: boolean; size: number; pace: number; at: number; keen: number })[];
  private readonly material: THREE.MeshBasicMaterial;
  private readonly o = new THREE.Object3D();
  private readonly sheet: FanSheet;

  constructor(spots: Spot[], sheet: FanSheet) {
    const r = Math.random;
    this.sheet = sheet;
    this.people = spots.map((s, i) => ({ ...s, x: s.x + (r() - 0.5) * 0.3, z: s.z + (r() - 0.5) * 0.3, who: (i * 7 + Math.floor(i / sheet.outfits)) % sheet.outfits, front: s.bank, size: 0.93 + r() * 0.16, pace: 0.85 + r() * 0.4, at: r() * 9, keen: 0.45 + r() * 0.55 }));
    const tall = FANS.height, wide = (tall * FANS.cell[0]) / FANS.cell[1];
    const geo = new THREE.PlaneGeometry(wide, tall).translate(0, tall / 2, 0);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(spots.length * 2), 2);
    geo.setAttribute('cell', this.cell);
    this.material = new THREE.MeshBasicMaterial({ map: sheet.target.texture, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide });
    const size = new THREE.Vector2(1 / sheet.cols, 1 / sheet.rows);
    this.material.onBeforeCompile = (sh) => {
      sh.uniforms.cellSize = { value: size };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;\nuniform vec2 cellSize;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (cell + clamp(uv, 0.01, 0.99)) * cellSize;');
    };
    this.mesh = new THREE.InstancedMesh(geo, this.material, spots.length);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  update(t: number, wild: number, dark: number): void {
    const o = this.o;
    this.people.forEach((s, i) => {
      const w = Math.min(1, wild * (0.5 + s.keen)), beat = t * 7.5 * s.pace + s.at;
      const pose = w < 0.3 ? 0 : 1 + (Math.floor(beat / 4.7) % 2);
      const at = s.who * SHOTS.length + pose + (s.front ? 3 : 0);
      this.cell.setXY(i, at % this.sheet.cols, Math.floor(at / this.sheet.cols));
      o.position.set(s.x, s.y + Math.abs(Math.sin(beat)) * FANS.hop * w, s.z);
      o.rotation.set(0, 0, Math.sin(beat * 0.5) * 0.08 * (0.3 + w));
      // (mirrored on one bank, so both look in; and for every other fan in the pit)
      const flip = s.front ? s.x > 0 : i % 2 === 1;
      o.scale.set(flip ? -s.size : s.size, s.size, s.size);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = this.cell.needsUpdate = true;
    this.material.color.setScalar(1 - 0.68 * dark);
  }

  dispose(): void {
    this.sheet.target.dispose();
  }
}
