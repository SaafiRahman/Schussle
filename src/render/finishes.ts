// The special looks from snow globes (FINISHES in cosmetics.ts). A finish is a flare, not a repaint:
// it goes on an item's trim (horns, brims, cuffs, rims …) and leaves the main colour to the player.
// It's our toon material with the final colour worked out differently. Hard-edged bands rather than real reflections, so a gold helmet
// still looks drawn. Plain materials don't change at all. Render-only.
import * as THREE from 'three';
import { phoenixColours, soulColours, type FinishId } from '../cosmetics.ts';
import { LIFE } from '../config.ts';
import { animNow } from './clock.ts';
import { LOOK } from './look.ts';

/** Seconds, for the moving glints (wrapped so the numbers stay small on phones). */
const clock = { get value() { return (animNow() / 1000) % 600; } };

// Each look sets `c` from: n (normal, facing the camera), up (0…1, how much the surface faces the sky),
// p (position on the part, m), rim (1 at the silhouette), light (how lit: ~0.35 shade … ~1 sun).
const COMMON = /* glsl */ `
float fhash(vec3 q) { return fract(sin(dot(q, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
// A bright stripe that crosses the part every few seconds.
float sweep(vec3 p, float every, float width) {
  float d = fract((p.x * 0.6 + p.y + p.z * 0.8) * 0.45 - uTime / every);
  return step(1.0 - width, d) + step(1.0 - width * 1.9, d) * step(d, 1.0 - width * 1.5);
}`;
const METAL = /* glsl */ `
  float b = n.y * 0.85 + n.x * 0.16 + (p.x + p.y) * 0.1;
  c = b > 0.66 ? uC[0] : b > 0.06 ? uC[1] : b > -0.04 ? uC[3] : b > -0.42 ? uC[2] : uC[1];
  if (up > 0.965) { // flat tops (skis) would be one plain colour: streaks across them instead
    float s = fract((p.x * 1.5 + p.y + p.z) * 1.9);
    c = s < 0.5 ? uC[1] : s < 0.6 ? uC[0] : s < 0.66 ? uC[1] : s < 0.72 ? uC[0] : uC[2];
  }
  c = mix(c, uC[0], min(1.0, sweep(p, 3.2, 0.045)));
  c *= 0.45 + 0.6 * light;`;
// Flames that run up, out and back along the part. Lit from inside, so they glow on night days.
const FIRE = /* glsl */ `
  float along = p.y + abs(p.x) * 1.1 - p.z * 0.7;
  float w = sin(along * 13.0 - uTime * 7.0 + sin(p.x * 17.0 + p.z * 11.0 + uTime * 2.2) * 1.2);
  c = w > 0.86 ? uC[0] : w > -0.62 ? uC[1] : uC[2];
  c = mix(c, uC[3], step(0.74, rim));
  c *= n.y < -0.35 ? 0.86 : 1.0;`;
// A light: ignores the sun, and breathes a little.
const LIGHT = /* glsl */ `
  float beat = 0.5 + 0.5 * sin(uTime * 3.4 - p.y * 5.0);
  c = mix(uC[1], uC[0], step(rim, 0.36 + 0.16 * beat));
  c = mix(c, uC[2], step(0.74, rim));`;
// Deep-sea lights: a flash runs from the body out to the tips, over and over, on a slow glow.
const ABYSS = /* glsl */ `
  float far = length(p.xy) + abs(p.z) * 0.6;
  float run = fract(far * 0.8 - uTime * 0.75);
  float flash = smoothstep(0.72, 0.9, run) * (1.0 - smoothstep(0.93, 1.0, run));
  c = mix(uC[2], uC[1], 0.35 + 0.35 * sin(uTime * 1.9 + far * 9.0));
  c = mix(c, uC[0], flash);
  c = mix(c, uC[2], step(0.8, rim) * (1.0 - flash));`;
/** Looks a material can have: a globe's finish, or the Phoenix set's own fire. */
export type LookId = FinishId | 'fire' | 'core' | 'glow' | 'jet' | 'abyss' | 'soul';
/** Materials that burn, glow or shine by themselves, by the end of their name (a finish on the item goes over the shine). */
export const burning = (name: string): LookId | null => (name.endsWith('_phoenix_fire') ? 'fire' : name.endsWith('_phoenix_core') ? 'core' : name.endsWith('_kraken_light') ? 'abyss' : name.endsWith('_grim_soul') ? 'soul' : name.endsWith('_glow') ? 'glow' : name.endsWith('_jet') ? 'jet' : /_phoenix_gold$|_astro_visor$/.test(name) ? 'gold' : null);
/** The colours a burning material gets when its item has a colour (undefined = as designed; the gold stays gold). */
export function burningColours(look: LookId, item: string, colour: number | null): number[] | undefined {
  if (colour === null) return undefined;
  if (look === 'soul') return soulColours(colour);
  return item === 'phoenix' && (look === 'fire' || look === 'core') ? phoenixColours(colour)[look] : undefined;
}
/** A plain material's colour on an item wearing `colour`, or null to leave it: Phoenix cloth is a dark
 * version so the flames stand out, and its feathers change too. main: one of the category's colour materials. */
export function plainColour(name: string, item: string, colour: number, main: boolean): number | null {
  if (item === 'phoenix') return main ? phoenixColours(colour).cloth : name.endsWith('_phoenix_plume') ? phoenixColours(colour).plume : null;
  if (item === 'grim') return null; // its soulfire takes the colour (burningColours); the cloth stays black
  return main ? colour : null;
}
const LOOKS: Record<LookId, string> = {
  fire: FIRE,
  core: FIRE,
  glow: LIGHT,
  jet: FIRE,
  abyss: ABYSS,
  soul: FIRE,
  gold: METAL,
  chrome: METAL,
  // Night sky: deep blue to violet, with stars that twinkle.
  midnight: /* glsl */ `
  c = mix(uC[0], uC[1], smoothstep(0.1, 0.9, up));
  c = mix(c, uC[2], step(0.62, rim) * 0.85);
  c *= 0.6 + 0.5 * light;
  for (int i = 0; i < 2; i++) {
    float cell = i == 0 ? 0.05 : 0.085;
    vec3 q = p / cell + float(i) * 7.3;
    vec3 id = floor(q);
    float h = fhash(id);
    vec3 at = vec3(0.3) + 0.4 * vec3(fhash(id + 1.7), fhash(id + 5.1), fhash(id + 9.4));
    float r = length(fract(q) - at);
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 3.0) + h * 40.0);
    c = mix(c, uC[3], step(0.45, h) * step(r, 0.27 * tw));
  }`,
  // Ice with fresh snow settled on everything that faces up.
  frost: /* glsl */ `
  float crack = fract((p.x * 1.2 + p.y * 0.8 + p.z) * 5.0); // slanted glints in the ice
  c = mix(uC[2], uC[1], smoothstep(-0.35, -0.3, n.y + n.x * 0.35));
  c = mix(c, uC[0], step(crack, 0.1) + step(0.2, crack) * step(crack, 0.25));
  c = mix(c, uC[0], step(0.62, rim));
  c *= 0.62 + 0.45 * light;
  float wave = sin(p.x * 34.0 + 1.0) * 0.6 + sin((p.y + p.z) * 41.0) * 0.4;
  float snow = up > 0.965 ? step(0.1, sin((p.x + p.y + p.z) * 9.0) + wave * 0.35) : step(0.83 + 0.035 * wave, up);
  c = mix(c, uC[3] * (0.74 + 0.26 * light), snow);`,
  // Lit from inside: ignores the light, so it glows on night days.
  neon: /* glsl */ `
  float t = 0.5 + 0.5 * sin((p.y + p.z + p.x * 0.5) * 5.0 + n.y * 0.8 - uTime * 2.0);
  c = t < 0.5 ? mix(uC[0], uC[1], smoothstep(0.2, 0.5, t)) : mix(uC[1], uC[2], smoothstep(0.5, 0.8, t));
  c *= n.y < -0.25 ? 0.72 : 1.0;
  c = mix(c, uC[3], step(0.7, rim));`,
};

// Secondary materials that stay as they are: parts too big or too plain to count as trim.
const NOT_TRIM = new Set(['goggles_strap', 'jacket_bell_shirt', 'helmet_teapot_steam', 'helmet_viking_fur', 'helmet_viking_plait']);
// … and those of the 1.4 sets: lights, dark parts, the dragon's belly, a stick's wood and tape …
const PLAIN = /_(glow|jet)$|_dynamo_dark$|_astro_(grey|white)$|_katana_wrap$|_dragon_(belly|teeth|dark|eye)$|_hockey_(dark|steel|wood|tape)$/;
/** Is this material the trim of its item (what a finish goes on)? `main`: the category's colour materials. */
export const isTrim = (name: string, main: string[]): boolean => !main.includes(name) && !NOT_TRIM.has(name) && !PLAIN.test(name);

// Items that are all one colour have no trim of their own: a finish paints a band on them instead.
// By the start of the piece's name (no dots): below = everything under this height (metres, in the piece's
// own space).
const BANDS: [string, { below: number }][] = [
  ['jacketquiltsleeve_lower', { below: 0.9 }], ['jacketquiltjacket_body_collar', { below: 9 }], ['jacketquiltjacket_body', { below: 0.87 }],
];
/** Note on a part mesh where its painted band goes (does nothing for items with real trim). */
export function markBand(m: THREE.Mesh): void {
  const b = BANDS.find(([p]) => m.name.startsWith(p))?.[1];
  if (!b || m.geometry.hasAttribute('band')) return;
  const n = m.geometry.getAttribute('position').count;
  const data = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) data.set([b.below, 1], i * 2);
  m.geometry.setAttribute('band', new THREE.BufferAttribute(data, 2));
}

export interface FinishTint { colour: THREE.Color; amount: { value: number } }

/** Give a toon material a finish, or take it off (null). band: only on the part's painted band
 * (markBand), the rest keeps the material's colour. palette: other colours than the look's own. Cheap when nothing changes. */
export function setFinish(mat: THREE.MeshToonMaterial, finish: LookId | null, band = false, ghost?: FinishTint, palette?: number[]): void {
  // One set of colours per material, repainted on every change: three.js keeps the shader of a finish this
  // material had before and doesn't call onBeforeCompile again, so colours given there would be the last new one's.
  if (finish) {
    const set: THREE.Color[] = (mat.userData.finishColours ??= LOOK.finishes[finish].map(() => new THREE.Color()));
    (palette ?? LOOK.finishes[finish]).forEach((h, i) => set[i].setHex(h));
  }
  const key = finish ? `finish-${finish}${band ? '-band' : ''}` : '';
  if ((mat.userData.finish ?? '') === key) return;
  mat.userData.finish = key;
  mat.needsUpdate = true;
  if (!finish) {
    mat.onBeforeCompile = () => {};
    mat.customProgramCacheKey = () => '';
    return;
  }
  const colours = mat.userData.finishColours as THREE.Color[];
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = clock;
    sh.uniforms.uC = { value: colours };
    sh.uniforms.uGhost = { value: ghost?.colour ?? new THREE.Color() };
    sh.uniforms.uGhostAmt = ghost?.amount ?? { value: 0 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPart;\nattribute vec2 band;\nvarying vec2 vBand;\nvarying float vDown;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = position;\nvBand = band;\nvDown = -normal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPart;\nvarying vec2 vBand;\nvarying float vDown;\nuniform float uTime;\nuniform vec3 uC[4];\nuniform vec3 uGhost;\nuniform float uGhostAmt;\n${COMMON}`)
      .replace('#include <opaque_fragment>', /* glsl */ `{
  vec3 n = normal;
  vec3 p = vPart;
  float up = 0.5 + 0.5 * inverseTransformDirection(n, viewMatrix).y;
  float rim = 1.0 - clamp(dot(n, normalize(vViewPosition)), 0.0, 1.0);
  float light = clamp(max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) / max(0.004, max(diffuse.r, max(diffuse.g, diffuse.b))), 0.0, 1.0);
  vec3 c;
  ${LOOKS[finish]}
  float on = ${band ? 'vBand.y > 0.5 ? step(p.y, vBand.x) * step(vDown, 0.6) : /* not the underside */ 0.0' : '1.0'};
  outgoingLight = mix(outgoingLight, mix(c, uGhost, uGhostAmt), on);
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => key;
}

/** Snow lying on a part of the skier, as much as `amount` says: patches on whatever faces up, on top of its colour and finish. */
export function snowCover(mat: THREE.MeshToonMaterial, amount: { value: number }): void {
  if (mat.userData.snowed === mat.onBeforeCompile) return; // on already (setFinish puts a new one there when it changes)
  const under = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  const own = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? key : '';
  mat.onBeforeCompile = (sh, renderer) => {
    under.call(mat, sh, renderer);
    sh.uniforms.uSnowOn = amount;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSnowAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnowAt = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec3 vSnowAt;
uniform float uSnowOn;
float soHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float soNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(mix(soHash(i), soHash(i + vec3(1, 0, 0)), f.x), mix(soHash(i + vec3(0, 1, 0)), soHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(soHash(i + vec3(0, 0, 1)), soHash(i + vec3(1, 0, 1)), f.x), mix(soHash(i + vec3(0, 1, 1)), soHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <opaque_fragment>', /* glsl */ `if (uSnowOn > .01) {
  float up = inverseTransformDirection(normal, viewMatrix).y;
  float lumps = soNoise(vSnowAt * 13.) * .65 + soNoise(vSnowAt * 31.) * .35;
  float on = step(.87 - .27 * uSnowOn, lumps * .72 + (.5 + .5 * up) * .34);
  float lit = clamp(max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) / max(.02, max(diffuse.r, max(diffuse.g, diffuse.b))), .55, 1.);
  outgoingLight = mix(outgoingLight, vec3(${new THREE.Color(LIFE.snowOn.colour).toArray().map((v) => v.toFixed(3)).join(', ')}) * lit, on);
}
#include <opaque_fragment>`);
  };
  mat.userData.snowed = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => `${own}+snow`;
  mat.needsUpdate = true;
}
