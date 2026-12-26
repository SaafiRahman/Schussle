// Card pictures for the Customize screen: each part model rendered once, in its colour, on a small
// off-screen canvas (one extra WebGL context, freed when the queue is empty). Render-only.
import * as THREE from 'three';
import { fixPart, loadPart, modelled } from './skierView.ts';
import { LOOK, toon } from './look.ts';
import { burning, burningColours, plainColour, isTrim, markBand, setFinish } from './finishes.ts';
import type { FinishId } from '../cosmetics.ts';

const W = 440; // twice the card size
const H = 260;
const cache = new Map<string, Promise<string>>();
let renderer: THREE.WebGLRenderer | null = null;
let pending = 0;

/** A data URL picture of part `cat.item`, painted `colour` on `materials` (null = as modelled), with a finish on its trim. */
export function partThumb(cat: string, item: string, materials: string[], colour: number | null, finish: FinishId | null = null): Promise<string> {
  const key = `${cat}.${item}.${colour ?? 'x'}.${finish ?? ''}`;
  let p = cache.get(key);
  if (!p) {
    p = draw(cat, item, materials, colour, finish);
    cache.set(key, p);
  }
  return p;
}

// How each kind of item is shown: turned, leaned over, and tipped toward you (radians).
export const partTurn = (cat: string): number => (cat === 'skis' ? -0.9 : cat === 'boots' ? 0.5 : cat === 'head' ? Math.PI - 0.7 : cat === 'poles' ? 0.35 : 0.45); // heads from behind: the hair is what differs
export const PART_LEAN: Record<string, number> = { poles: 0.95 }; // long and thin: laid across
export const partTilt = (cat: string): number => (cat === 'skis' ? 0.75 : 0.25);

/** A part's meshes as one group, toon-shaded and painted `colour` on `materials` (null = as modelled), with a finish on its trim. */
export async function buildPart(cat: string, item: string, materials: string[], colour: number | null, finish: FinishId | null): Promise<THREE.Group> {
  const file = await loadPart(cat, item);
  file.updateMatrixWorld(true);
  const group = new THREE.Group();
  const single = cat === 'mittens' || cat === 'poles'; // small or thin: show one of the pair, bigger
  let trim = false; // has trim of its own (otherwise a finish is a painted band)
  file.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && isTrim(((o as THREE.Mesh).material as THREE.Material).name, materials)) trim = true;
  });
  file.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (single && m.name.endsWith('_R')) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const mat = toon((colour !== null ? plainColour(src.name, item, colour, materials.includes(src.name)) : null) ?? modelled(src));
    const fire = finish && isTrim(src.name, materials) ? null : burning(src.name);
    if (fire) {
      mat.color.setHex(0xffffff);
      setFinish(mat, fire, false, undefined, burningColours(fire, item === 'phoenix' ? colour : null));
    } else if (finish && trim === isTrim(src.name, materials)) {
      if (trim) mat.color.setHex(0xffffff);
      markBand(m);
      setFinish(mat, finish, !trim);
    }
    const copy = new THREE.Mesh(m.geometry, mat);
    copy.name = m.name;
    copy.position.copy(m.position);
    copy.quaternion.copy(m.quaternion);
    copy.scale.copy(m.scale);
    fixPart(copy);
    copy.updateMatrix();
    if (m.parent) copy.applyMatrix4(m.parent.matrixWorld);
    group.add(copy);
  });
  return group;
}

async function draw(cat: string, item: string, materials: string[], colour: number | null, finish: FinishId | null): Promise<string> {
  pending++;
  try {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 3, 4);
    scene.add(sun);
    const group = await buildPart(cat, item, materials, colour, finish);
    // Mirror pairs (skis, boots) only come as the left one in a part file's bone list sometimes:
    // frame whatever is there. Face the camera at a three-quarter angle.
    group.rotation.set(0, partTurn(cat), PART_LEAN[cat] ?? 0);
    scene.add(group);
    const box = new THREE.Box3().setFromObject(group);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    if (cat === 'poles') {
      // Close in on the tip end: that's where the styles differ.
      sphere.center.lerp(new THREE.Vector3(box.max.x, box.min.y, sphere.center.z), 0.55);
      sphere.radius *= 0.5;
    }
    const cam = new THREE.PerspectiveCamera(28, W / H, 0.01, 100);
    const dist = sphere.radius / Math.sin(THREE.MathUtils.degToRad(28 / 2)) * 0.82;
    const tilt = partTilt(cat);
    cam.position.set(sphere.center.x, sphere.center.y + dist * Math.sin(tilt), sphere.center.z + dist * Math.cos(tilt));
    cam.lookAt(sphere.center);
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      renderer.setClearColor(0x000000, 0);
    }
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');
    group.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
    return url;
  } finally {
    pending--;
    if (pending === 0) {
      // Free the extra context when nothing else is queued (phones allow only a few).
      setTimeout(() => {
        if (pending === 0 && renderer) {
          renderer.dispose();
          renderer.forceContextLoss();
          renderer = null;
        }
      }, 500);
    }
  }
}
