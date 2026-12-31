// The art direction ("Pop Alpine", picked 2026-12-10): bold primaries, deep blue sky, toon
// shading with chunky dark outlines. Every colour and light level lives here so the look can
// be tuned in one place. Render-only.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const LOOK = {
  // Sky gradient (top, middle, horizon) and the fog colour it fades into.
  sky: ['#1f6fff', '#5fb4ff', '#d4f3ff'] as [string, string, string],
  fogRange: [140, 520] as [number, number], // metres: fog starts / is complete
  // Lights. Lit snow ≈ sun + hemisphere; shade ≈ hemisphere only (blue-tinted), so slopes keep
  // their shape instead of blowing out to flat white.
  sun: 0xfff4dc,
  sunIntensity: 1.9,
  sunDir: [-0.4, 1, -0.55] as [number, number, number],
  hemiSky: 0xcfe6ff,
  hemiGround: 0x6f88e0, // the colour of shade on snow
  hemiIntensity: 1.15,
  bands: [60, 160, 255], // toon light steps (0…255): shade side, half-lit, lit
  // Ground.
  snow: { groomed: 0xffffff, powder: 0xd2e0f8, ice: 0x9fe6ff },
  rockFace: 0x56668a, // cliff faces in the terrain
  patch: 0.05, // how much darker the soft snow patches are (0…1)
  gateMarker: 0xffd21f, // light beam over the next gate (turns red when the run is void)
  mogulShade: 1.8, // how strongly mogul bumps are shaded light/dark by which way they face the sun
  valley: 0xcfe0ff, // the hazy slope far below the cliffs
  // Objects.
  outline: 0x14203d,
  outlineWidth: 0.06, // metres (scenery)
  outlineThin: 0.012, // metres (skier)
  propOutline: 0.045, // metres (trees and rocks; scaled with each prop)
  gateRed: 0xff2b3a,
  gateBlue: 0x1f5bff,
  markers: [0xff7a00, 0x1f5bff] as [number, number], // piste edge poles, left / right
  passed: 0x3ddc6b,
  missed: 0x8a8f99,
  shortcut: 0xff8a1f,
  // The skier's colours come from its model (public/models/skier), one material per part.
  // The special finishes from snow globes (render/finishes.ts says how each one uses its four).
  finishes: {
    gold: [0xfff3a8, 0xffc629, 0xd98a0b, 0x7a3f06], // highlight, body, shade, dark band
    chrome: [0xffffff, 0xb9cfe6, 0x7089ab, 0x1d2a4a],
    midnight: [0x080a2e, 0x2a1f7a, 0x8a5cff, 0xfff6cf], // low, high, edge, stars
    frost: [0xeafcff, 0xa5e6fa, 0x5fbfe8, 0xffffff], // edge, ice, deep ice, snow on top
    neon: [0xff1fa8, 0x8a2bff, 0x12e6ff, 0xffffff], // the three it flows between, edge
    // Not finishes: the burning parts of the supporter pack's Phoenix set (outer flame, its hot core).
    fire: [0xffb01f, 0xff6a14, 0xe8320c, 0xb5160a], // streak, body, licks, edge
    core: [0xfffbe0, 0xffe04a, 0xffb31f, 0xff8a14],
    glow: [0xffffff, 0x9df4ff, 0x35c4f2, 0x1a8fd0], // the Dynamo set's and the Astronaut's lights: heart, light, edge
    abyss: [0xf2fff4, 0x6dffc4, 0x16d6a0, 0x0a6e78], // the Kraken set's lights: flash, light, edge, dim
    soul: [0xf7ffd9, 0xa6f53a, 0x57d62b, 0x1d8a3c], // the Grim set's soulfire: streak, body, licks, edge
    jet: [0xf4feff, 0x5fdcff, 0x1f9df0, 0x1573d8], // … and their thrusters: streak, body, licks, edge
  } as Record<'gold' | 'chrome' | 'midnight' | 'frost' | 'neon' | 'fire' | 'core' | 'glow' | 'jet' | 'abyss' | 'soul', number[]>,
  // Clear days in other light (generator 18, Weather.sky). 'blue' is the usual sky above.
  skies: {
    dawn: { sky: ['#5b8fe0', '#ffc2b0', '#ffe6cf'], sun: 0xffd9b8, sunIntensity: 1.8, hemiIntensity: 1.1 },
    golden: { sky: ['#3f7fd9', '#ffd08a', '#fff0c9'], sun: 0xffd48a, sunIntensity: 2, hemiIntensity: 1.05 },
    dusk: { sky: ['#3b3a94', '#b86fc4', '#ffb3a1'], sun: 0xffbfa8, sunIntensity: 1.55, hemiIntensity: 1.1 },
  } as Record<string, { sky: [string, string, string]; sun: number; sunIntensity: number; hemiIntensity: number }>,
  rain: { sky: ['#3f4d66', '#64748c', '#94a3b5'] as [string, string, string], fogRange: [60, 330] as [number, number], sunIntensity: 0.95, hemiIntensity: 1.15 },
  stepFace: 0x8fbdf0, // the icy face of a terrace's step …
  stepEdge: 0xff7a1a, // … and the dye line along its edge
  // Twist days.
  night: { sky: ['#050a2a', '#14205a', '#2c3c86'] as [string, string, string], fogRange: [60, 260] as [number, number], sun: 0xbcd0ff, sunIntensity: 0.8, hemiIntensity: 0.75 },
  fog: { sky: ['#b9c6d8', '#cfd8e4', '#dfe6ee'] as [string, string, string], fogRange: [20, 140] as [number, number] },
  // Weather (combined in render/weather.ts: night sets the colours, the thickest sets the view distance).
  snowing: { sky: ['#7f9cc2', '#a9bfda', '#d6e1ee'] as [string, string, string], fogRange: [70, 380] as [number, number], sunIntensity: 1.15, hemiIntensity: 1.25 },
  blizzard: { sky: ['#8a98aa', '#aab6c4', '#c9d2dc'] as [string, string, string], fogRange: [10, 115] as [number, number], sunIntensity: 0.65, hemiIntensity: 1.3 },
  snowfall: {
    // Falling snow around the camera. box = [width/depth, height] in metres.
    snow: { count: 3500, box: [70, 34] as [number, number], size: 0.16, opacity: 0.9, fall: 2.2, wind: 1.5, sway: 0.6, gust: 0.4 },
    blizzard: { count: 9000, box: [44, 24] as [number, number], size: 0.12, opacity: 0.85, fall: 4.5, wind: 14, sway: 1.2, gust: 0.5 },
    phoneShare: 0.55, // phones draw this share of the flakes
  },
};

let gradient: THREE.DataTexture | null = null;
/** The toon light steps as a gradient map (shared). */
export function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const b = LOOK.bands;
  const data = new Uint8Array(b.length * 4);
  b.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  gradient = new THREE.DataTexture(data, b.length, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}

export function toon(color: number, extra: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...extra });
}

const outlines = new Map<string, THREE.MeshBasicMaterial>();
/** Inverted hull outline: back faces pushed out along the normals (shared per width and colour). */
/** skinned: for meshes with joints (its own material, so three doesn't swap shaders back and forth). */
export function outlineMaterial(width = LOOK.outlineWidth, color: number = LOOK.outline, skinned = false): THREE.MeshBasicMaterial {
  const key = `${width}/${color}/${skinned}`;
  let m = outlines.get(key);
  if (m) return m;
  m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  const w = width.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${w};`);
  };
  m.customProgramCacheKey = () => `outline-${w}`;
  outlines.set(key, m);
  return m;
}

/** Smooth-normal copy of a geometry, so its outline has no gaps at hard edges. */
export function outlineGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.clone();
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const merged = mergeVertices(g, 1e-3);
  merged.computeVertexNormals();
  return merged;
}

/** A toon mesh with its outline as a child (outline shares the transform). */
export function outlined(geo: THREE.BufferGeometry, mat: THREE.Material, width = LOOK.outlineWidth): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.add(new THREE.Mesh(outlineGeometry(geo), outlineMaterial(width)));
  return mesh;
}

/** Vertical sky gradient for scene.background. */
export function skyTexture(c: [string, string, string]): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 2;
  cv.height = 256;
  const g = cv.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, c[0]);
  grad.addColorStop(0.55, c[1]);
  grad.addColorStop(1, c[2]);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
