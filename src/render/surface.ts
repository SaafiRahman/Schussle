// The mountain's surface: chunky rock with snow on its ledges, and snow with wind ripples, a soft bank
// along the piste and glints of sun. All of it is worked out per pixel on the graphics card from where
// the ground is, so the mesh (and the ground you ski on) stays exactly the same. Render-only.
//
// Each vertex says what it is in `surf`: x = how rocky (0 … 1), y = metres past the edge of the piste
// (negative: on it), z = how far off the piste (0 … 1), w = how well snow settles there (0 … 1: high up).
import * as THREE from 'three';
import { LIFE, SURFACE } from '../config.ts';
import { isClear, weatherOf } from '../track/weather.ts';
import type { Track } from '../track/types.ts';
import { LOOK, toon } from './look.ts';

const v3 = (hex: number) => new THREE.Color(hex);
/** One switch for every surface: 0 on the lowest graphics levels (plain rock and snow). */
const detail = { value: 1 };
export const setSurfaceDetail = (on: boolean): void => void (detail.value = on ? 1 : 0);

// --- The day's air: shadows of clouds drifting over the ground (here), and loose snow blowing over it (dust.ts).
const air = { uShade: { value: 0 }, uWindX: { value: 1 }, uWindZ: { value: 0 }, uAir: { value: 0 } };
/** drift: how much snow the wind picks up, 0 … 1. */
export interface Air { shade: number; drift: number; angle: number }
/** The day's own: the same for everyone. */
export function airOf(t: Track): Air {
  const w = weatherOf(t), r = ((Math.imul(t.seed | 0, 2654435761) >>> 0) % 1000) / 1000;
  const windy = !!w.wind || w.snowfall === 'blizzard' || (!w.rain && !w.fog && r < LIFE.drift.calmDays);
  return { shade: isClear(w) ? LIFE.clouds.shade : 0, drift: w.rain || !windy ? 0 : w.wind || w.snowfall === 'blizzard' ? 1 : 0.55, angle: r * 40 };
}
/** share: GRAPHICS.levels[].life. Only on the two best levels: it costs something for every pixel of snow. */
export function setAir(a: Air, share: number): void {
  air.uShade.value = share > 0.5 ? a.shade : 0;
  air.uWindX.value = Math.sin(a.angle);
  air.uWindZ.value = Math.cos(a.angle);
}
/** now: ms. */
export const moveAir = (now: number): void => void (air.uAir.value = (now / 1000) % 7200);

const CLOUDS = /* glsl */ `
uniform float uShade, uWindX, uWindZ, uAir;
float cHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cMelt(float a, float b) { float h = max(.07 - abs(a - b), 0.) / .07; return min(a, b) - h * h * .0175; }
// How much of the light a cloud takes at this place.
vec3 cloudLight(vec2 p) {
  if (uShade <= 0.) return vec3(1.);
  // One cloud at most per square of a big grid, clear of its sides, so only this square is looked at.
  vec2 q = (p - vec2(uWindX, uWindZ) * uAir * ${LIFE.clouds.wind.toFixed(2)}) / ${LIFE.clouds.size.toFixed(1)};
  q.x += floor(q.y) * .37;
  vec2 id = floor(q);
  float a = cHash(id), b = cHash(id + 19.7), e = cHash(id + 53.1);
  if (a > ${LIFE.clouds.cover.toFixed(2)}) return vec3(1.);
  float turn = (b - .5) * 1.6, co = cos(turn), si = sin(turn);
  vec2 f = fract(q) - .5 - (vec2(b, e) - .5) * .16;
  f = vec2(co * f.x + si * f.y, co * f.y - si * f.x) / (.8 + .3 * e);
  // Five round puffs melted into one shape: no holes, no corners.
  float d = length(f * vec2(.85, 1.)) - .15;
  d = cMelt(d, length(f - vec2(-.17, -.03)) - .1);
  d = cMelt(d, length(f - vec2(.18, -.02 - .05 * b)) - .11);
  d = cMelt(d, length(f - vec2(-.07 + .05 * e, .11)) - .1);
  d = cMelt(d, length(f - vec2(.1, .08 + .04 * b)) - .09);
  return 1. - vec3(1., .74, .3) * uShade * (1. - smoothstep(-.05, .02, d));
}
`;
/** Lets cloud shadows pass over a toon material (drawn with instances or without). */
export function cloudShade<M extends THREE.MeshToonMaterial>(m: M): M {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, air);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloud;').replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
  vCloud = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xz;
#else
  vCloud = (modelMatrix * vec4(transformed, 1.)).xz;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCloud;\n${CLOUDS}`).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= cloudLight(vCloud);');
  };
  m.customProgramCacheKey = () => 'cloud-shade';
  return m;
}

const PARS = /* glsl */ `
varying vec4 vSurf;
varying vec3 vWp;
uniform float uFar, uDetail, uCell, uTilt, uSparkle, uHaze;
uniform vec3 uIce, uRockA, uRockB, uRockC, uLedge, uRipple, uBankLit, uBankShade;
float sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 sHash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float sNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y);
}
// The rock is split into blocks: the nearest of a jittered grid of points. id: that block's random numbers,
// at: its centre, gap: how close the crack between it and the next one is.
void sBlock(vec3 p, out vec3 id, out vec3 at, out float gap) {
  vec3 base = floor(p - .5);
  float d1 = 9., d2 = 9.;
  id = vec3(.5);
  at = p;
  for (int i = 0; i < 8; i++) {
    vec3 g = base + vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    vec3 h = sHash3(g + 71.);
    vec3 c = g + .2 + .6 * h;
    vec3 r = p - c;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h; at = c; }
    else if (d < d2) d2 = d;
  }
  gap = sqrt(d2) - sqrt(d1);
}
`;

const MAIN = /* glsl */ `
{
  float sDist = length(vViewPosition);
  vec3 sUp = normalize((vec4(normal, 0.) * viewMatrix).xyz); // the ground's own slope, in the world
  float sRock = 0.;
  if (vSurf.x > .12) {
    vec3 id = vec3(.5), size = vec3(uCell, uCell * .55, uCell), q = vWp / size, at = q; // wider than they're tall: layered
    float gap = 1., near = 1. - smoothstep(140., 420., sDist);
    if (uDetail > .5) sBlock(q, id, at, gap);
    // Whole blocks are rock or snow, so the edge between them is broken, not a blur.
    sRock = step(.5, vSurf.x + (id.z - .5) * .5);
    if (sRock > .5) {
      vec3 n = normalize(sUp + (id - .5) * vec3(uTilt, uTilt * .6, uTilt) * mix(.45, 1., near));
      float band = fract((at.y * size.y + (sNoise(at.xz * size.xz * .02) - .5) * 26.) / 27.);
      vec3 rock = band < .4 ? uRockA : band < .72 ? uRockB : uRockC;
      rock *= 1. + (id.x - .5) * .16 * near;
      rock *= 1. - .3 * (1. - smoothstep(.02, .08, gap)) * (1. - smoothstep(50., 160., sDist)); // cracks, near you
      // Snow gathers on whole gentle stretches, and lies on top of some of the steep blocks.
      float gather = sNoise(vWp.xz * .035 + 3.) - .5;
      float snow = step(.80 - .2 * vSurf.w, sUp.y + gather * .3 + (id.y - .5) * .1 * near);
      float top = 0., ice = 0.;
      if (uDetail > .5 && near > .05 && id.y + gather * .7 > .52 - .2 * vSurf.w) {
        float along = abs(sUp.x) > abs(sUp.z) ? vWp.z : vWp.x, up = q.y - at.y - (.16 + .2 * id.x);
        // Icicles hang off the front of it: long and short teeth, near you.
        float cell = along * 1.5, tooth = 1. - abs(fract(cell) - .5) * 2., len = sHash(vec2(floor(cell), floor(at.y * 7.)));
        float hang = tooth * len * len * 1.5 / size.y * (1. - smoothstep(70., 130., sDist));
        top = step(0., up);
        ice = step(0., up + hang) * (1. - top) * step(.12, hang);
      }
      top *= step(.12, near);
      vec3 lying = mix(diffuseColor.rgb, uLedge, max(uFar, vSurf.w)); // low down, the same snow as around it
      diffuseColor.rgb = mix(mix(rock, uIce, ice), lying, max(snow, top));
      n = normalize(mix(n, vec3(0, 1, 0), max(snow, top) * .5));
      normal = normalize((viewMatrix * vec4(n, 0.)).xyz);
    }
  }
  if (sRock < .5 && uDetail > .5) {
    // The bank of loose snow the groomer leaves along the piste: a lit crest, a shaded side.
    float e = vSurf.y + (sNoise(vWp.xz * .22) - .5) * 1.6;
    float crest = smoothstep(.1, .5, e) * (1. - smoothstep(.9, 1.3, e)), side = smoothstep(1., 1.4, e) * (1. - smoothstep(1.9, 3.4, e));
    float nearBank = 1. - smoothstep(70., 150., sDist);
    diffuseColor.rgb = mix(diffuseColor.rgb, uBankShade, side * .8 * nearBank);
    diffuseColor.rgb = mix(diffuseColor.rgb, uBankLit, crest * .7 * nearBank);
    // Wind ripples in the untouched snow, in patches.
    float fade = vSurf.z * (1. - smoothstep(45., 110., sDist));
    if (fade > .01) {
      vec2 q = vec2(vWp.x * .5 + vWp.z * .87, vWp.x * .87 - vWp.z * .5);
      float wave = sin(q.x * 2.4 + sNoise(q * vec2(.5, .22)) * 7. + sNoise(q * 1.1) * 1.4);
      float patchy = smoothstep(.36, .62, sNoise(q * .075 + 9.));
      diffuseColor.rgb = mix(diffuseColor.rgb, uRipple, smoothstep(.25, .75, wave) * patchy * fade * .75);
    }
    // Glints: single crystals that catch the sun from one angle only.
    if (uSparkle > 0. && sDist < 38.) {
      vec2 g = floor(vWp.xz * 11.), f = fract(vWp.xz * 11.) - .5;
      float h = sHash(g);
      if (h > .975) {
        float turn = sHash(g + 17.) * 6.2832 + dot(normalize(vViewPosition), vec3(41., 67., 53.));
        float glint = smoothstep(.93, 1., sin(turn)) * (1. - smoothstep(.12, .3, length(f))) * (1. - smoothstep(20., 38., sDist));
        totalEmissiveRadiance += vec3(.9, .95, 1.) * glint * uSparkle;
      }
    }
  }
  diffuseColor.rgb *= cloudLight(vWp.xz);
}
`;

/** haze: how far the fog may hide it (1 = completely; less keeps far mountains' shape). cell: size of its rock blocks (m). far: the mountains behind the course. */
export function surfaceMaterial(o: { map?: THREE.Texture; cell: number; tilt: number; haze: number; sparkle: number; far?: boolean }): THREE.MeshToonMaterial {
  const m = toon(0xffffff, { vertexColors: true, ...(o.map ? { map: o.map } : {}) });
  const uniforms = {
    uFar: { value: o.far ? 1 : 0 }, uDetail: detail, uCell: { value: o.cell }, uTilt: { value: o.tilt }, uSparkle: { value: o.sparkle }, uHaze: { value: o.haze },
    uRockA: { value: v3(SURFACE.rock[0]) }, uRockB: { value: v3(SURFACE.rock[1]) }, uRockC: { value: v3(SURFACE.rock[2]) }, uLedge: { value: v3(SURFACE.ledge) }, uIce: { value: v3(SURFACE.ice) },
    uRipple: { value: v3(SURFACE.ripple) }, uBankLit: { value: v3(SURFACE.bankLit) }, uBankShade: { value: v3(SURFACE.bankShade) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, air);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 surf;\nvarying vec4 vSurf;\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${CLOUDS}\n${PARS}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${MAIN}`)
      .replace('#include <fog_fragment>', /* glsl */ `#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth) * uHaze);
#endif`);
  };
  m.customProgramCacheKey = () => 'surface';
  return m;
}

/** Hollows bluer, faces turned to the sun warmer: painted into the snow's own colours. normals and colours: per vertex. */
export function shadeSnow(pos: number[], idx: number[], nrm: THREE.BufferAttribute, col: THREE.BufferAttribute, how: (i: number) => number): void {
  const n = pos.length / 3, sum = new Float32Array(n), cnt = new Float32Array(n);
  for (let k = 0; k < idx.length; k += 3) {
    for (let e = 0; e < 3; e++) {
      const a = idx[k + e], b = idx[k + ((e + 1) % 3)];
      sum[a] += pos[b * 3 + 1];
      sum[b] += pos[a * 3 + 1];
      cnt[a]++;
      cnt[b]++;
    }
  }
  const sun = new THREE.Vector3(...LOOK.sunDir).normalize(), hollow = v3(SURFACE.hollow), warm = v3(SURFACE.warm), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const k = how(i);
    if (k <= 0 || !cnt[i]) continue;
    const dip = sum[i] / cnt[i] - pos[i * 3 + 1]; // m below its neighbours
    const lit = nrm.getX(i) * sun.x + nrm.getY(i) * sun.y + nrm.getZ(i) * sun.z;
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    c.lerp(hollow, Math.max(0, Math.min(SURFACE.hollowMost, dip * SURFACE.hollowPerMetre)) * k);
    c.lerp(warm, Math.max(0, Math.min(1, (lit - 0.8) / 0.18)) * SURFACE.warmth * k);
    col.setXYZ(i, c.r, c.g, c.b);
  }
}
