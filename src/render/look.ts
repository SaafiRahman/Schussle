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
  snow: { groomed: 0xffffff, powder: 0xeaf1ff, ice: 0x9fe6ff },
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

const outlines = new Map<number, THREE.MeshBasicMaterial>();
/** Inverted hull outline: back faces pushed out along the normals (shared per width). */
export function outlineMaterial(width = LOOK.outlineWidth): THREE.MeshBasicMaterial {
  let m = outlines.get(width);
  if (m) return m;
  m = new THREE.MeshBasicMaterial({ color: LOOK.outline, side: THREE.BackSide });
  const w = width.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${w};`);
  };
  m.customProgramCacheKey = () => `outline-${w}`;
  outlines.set(width, m);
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
