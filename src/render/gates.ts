// Course furniture: slalom gate arches, split totems, the start gate and the finish arch, plus
// the markings on the snow. Render-only, no gameplay effect.
import * as THREE from 'three';
import { LIFE, VISUAL } from '../config.ts';
import type { Gate, Line } from '../track/types.ts';
import { newHit, type World } from '../sim/world.ts';
import { GATE_PASSED } from '../sim/skier.ts';
import { LOOK, outlined, toon } from './look.ts';

const FONT = '"Sofia Sans Extra Condensed", "Arial Narrow", sans-serif';
const INK = '#14213d';

/** A canvas texture, redrawn once the UI font has loaded (the first draw uses the fallback). */
function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d')!;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const paint = () => {
    g.clearRect(0, 0, w, h);
    draw(g, w, h);
    tex.needsUpdate = true;
  };
  paint();
  document.fonts?.load(`italic 900 64px ${FONT}`).then(paint, () => {});
  return tex;
}

/** Bold italic text, squeezed to fit maxW. */
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, maxW: number, color: string, align: CanvasTextAlign = 'center'): void {
  g.font = `italic 900 ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  const w = g.measureText(s).width;
  g.save();
  g.translate(x, y);
  if (w > maxW) g.scale(maxW / w, 1);
  g.fillText(s, 0, 0);
  g.restore();
}

/** Row of checks (two rows tall) across the canvas, from y to y + 2·size. */
function checks(g: CanvasRenderingContext2D, y: number, size: number, w: number, a: string, b: string): void {
  for (let i = 0; i * size < w; i++) {
    for (let r = 0; r < 2; r++) {
      g.fillStyle = (i + r) % 2 ? a : b;
      g.fillRect(i * size, y + r * size, size, size);
    }
  }
}

const css = (c: number) => '#' + c.toString(16).padStart(6, '0');

/** A flat sign: a plane showing `tex`, facing along (fx, fz), unlit so it always reads. */
function sign(tex: THREE.Texture, w: number, h: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
}

/** A thin strip from (ax, az) to (bx, bz) that follows the snow, `depth` deep along (fx, fz). u runs along it in metres. */
export function buildStrip(
  world: World, ax: number, az: number, bx: number, bz: number, fx: number, fz: number, depth: number, mat: THREE.Material,
): THREE.Mesh {
  const len = Math.hypot(bx - ax, bz - az);
  const segs = Math.max(2, Math.ceil(len / 1.5));
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const x = ax + ((bx - ax) * i) / segs;
    const z = az + ((bz - az) * i) / segs;
    const x0 = x - fx * depth;
    const z0 = z - fz * depth;
    const x1 = x + fx * depth;
    const z1 = z + fz * depth;
    pos.push(x0, world.height(x0, z0) + 0.05, z0, x1, world.height(x1, z1) + 0.05, z1);
    uv.push((len * i) / segs, 0, (len * i) / segs, 1);
    if (i < segs) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, mat);
}

/** Repeating ground pattern: dashes (`dash` metres on, same off) or checks. */
function groundMaterial(kind: 'dash' | 'checks', color: string, period: number): THREE.MeshBasicMaterial {
  const tex = canvasTexture(64, 32, (g, w, h) => {
    if (kind === 'dash') {
      g.fillStyle = '#ffffff'; // tinted by the material colour
      g.fillRect(0, 0, w / 2, h);
    } else {
      checks(g, 0, h / 2, w, color, '#ffffff');
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(1 / period, 1);
  tex.magFilter = THREE.NearestFilter;
  return new THREE.MeshBasicMaterial({ map: tex, color: kind === 'dash' ? color : '#ffffff', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
}

/** A tapered box: bottom w × d, top scaled by `taper`. */
function taperedBox(w: number, h: number, d: number, taper: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * taper, p.getY(i), p.getZ(i) * taper);
  }
  geo.translate(0, h / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Position helper: a point across the line (side · offset) and its snow height. */
function across(world: World, l: { x: number; z: number; dx: number; dz: number }, off: number) {
  const x = l.x + l.dz * off;
  const z = l.z - l.dx * off;
  return { x, z, y: world.height(x, z) };
}

/** Local piste half-width at a line (zones make it wider or narrower). */
function halfWidthAt(world: World, l: Line): number {
  return world.zones.halfWidth(world.nearRoute(l.x, l.z, newHit()).s);
}

// ───────────────────────────── slalom gates ─────────────────────────────

export interface GateView {
  group: THREE.Group;
  /** x, z: where you are, for which post you went nearest to. */
  setState(result: number, next: boolean, x?: number, z?: number): void;
  /** Per frame: the next gate pulses, a gate just passed flashes. */
  tick(now: number): void;
}

// ───────────── hologram material (gates are projections: ski straight through) ─────────────

const HOLO_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying float vY;
  varying vec2 vUv;
  varying float vDepth;
  uniform float uWiden;
  void main() {
    vUv = uv;
    vec3 p = position;
    if (uWiden > 0.0) {
      // Beam: wider the further away it is, so it never thins to a hairline.
      vec3 axis = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      p.xz *= 1.0 + distance(cameraPosition, axis) * uWiden;
    }
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vY = wp.y;
    vec4 mv = viewMatrix * wp;
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;

const HOLO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uGlow;
  uniform float uBase;
  uniform sampler2D uMap;
  uniform float uUseMap;
  uniform vec2 uFog;
  uniform float uFogScale;
  uniform vec2 uFadeY;
  uniform vec3 uArrow;
  uniform vec3 uInk;
  varying vec3 vN;
  varying vec3 vV;
  varying float vY;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    // Flat facets in three steps, like everything else on the mountain, with chunky arrows climbing up them.
    float facet = floor((1.0 - abs(dot(normalize(vN), normalize(vV)))) * 2.99) / 2.0;
    float arrow = uArrow.x > 0.0 ? step(0.72, fract(vY / uArrow.x - uTime * uArrow.y + abs(fract(vUv.x * 3.0) - 0.5) * 0.5)) : 0.0;
    vec3 col = mix(mix(uColor, vec3(1.0), 0.16 * (1.0 - facet)), uColor * 0.62, 0.55 * facet);
    col = mix(col, vec3(1.0), uArrow.z * arrow);
    float a = uBase + 0.15 * facet + 0.25 * uArrow.z * arrow;
    if (uUseMap > 0.5) {
      vec4 t = texture2D(uMap, vUv);
      // Red channel: white marks. Green: the panel. Neither: its dark outline.
      col = mix(mix(uInk, uColor, t.g), vec3(1.0), t.r);
      a = t.a * mix(mix(0.9, uBase, t.g), 1.0, t.r);
    }
    float fog = 1.0 - smoothstep(uFog.x * uFogScale, uFog.y * uFogScale, vDepth);
    float fadeY = 1.0 - smoothstep(uFadeY.x, uFadeY.y, vY);
    gl_FragColor = vec4(col * uGlow, clamp(a, 0.0, 1.0) * uOpacity * fog * fadeY);
  }`;

/** The shared clock and fog range for every hologram (set once per frame). */
const holoShared = { uTime: { value: 0 }, uFog: { value: new THREE.Vector2(140, 520) } };

/** A six-sided tube without ends, flat-shaded. */
const tube = (top: number, bottom: number, h: number, y: number): THREE.BufferGeometry => {
  const g = new THREE.CylinderGeometry(top, bottom, h, 6, 1, true).translate(0, y, 0).toNonIndexed();
  g.computeVertexNormals();
  return g;
};

/** Flat see-through material. arrows: metres between the arrows climbing it, how many pass a second, how white they are (0…1).
 * `map` (the banner): red channel = white marks, green = the panel, neither = dark outline. */
function holoMaterial(color: number, map: THREE.Texture | null = null, base = 0.22, arrows: [number, number, number] = [0, 0, 0]): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: VISUAL.holoOpacity },
      uGlow: { value: 1 },
      uBase: { value: base },
      uMap: { value: map },
      uUseMap: { value: map ? 1 : 0 },
      uTime: holoShared.uTime,
      uFog: holoShared.uFog,
      uFogScale: { value: 1 },
      uFadeY: { value: new THREE.Vector2(1e6, 2e6) }, // world heights over which it fades out (beam only)
      uWiden: { value: 0 },
      uArrow: { value: new THREE.Vector3(...arrows) },
      uInk: { value: new THREE.Color(LOOK.outline) },
    },
    vertexShader: HOLO_VERT,
    fragmentShader: HOLO_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** Per frame: advance the hologram scan lines and match the scene's fog. */
export function updateHolograms(now: number, fog: THREE.Fog | null): void {
  holoShared.uTime.value = (now / 1000) % 1000;
  if (fog) holoShared.uFog.value.set(fog.near, fog.far);
}

/**
 * Slalom gate: a hologram projected from two dark emitter pucks on the snow: glowing posts with
 * bright rings and a numbered banner high between them. Nothing here is solid; the look says so.
 */
export function buildGate(world: World, gate: Gate, number: number, total: number): GateView {
  const group = new THREE.Group();
  const base = gate.color === 'red' ? LOOK.gateRed : LOOK.gateBlue;
  const heading = Math.atan2(gate.dx, gate.dz);
  const half = gate.width / 2;
  const a = across(world, gate, -half);
  const b = across(world, gate, half);
  const bannerBottom = Math.max(a.y, b.y) + VISUAL.gateBannerHeight;
  const bannerH = 1.35;
  const top = bannerBottom + bannerH;

  const postMat = holoMaterial(base, null, VISUAL.postBase, [2.2, 0.35, VISUAL.postArrows]);
  const ringMat = holoMaterial(0xffffff, null, 0.7);
  const padMat = new THREE.MeshBasicMaterial({ color: base });
  const pucks = toon(LOOK.outline);
  const runMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
  const posts: { sway: THREE.Group; run: THREE.Mesh; h: number; x: number; z: number; lean: number }[] = [];
  const holo: THREE.Mesh[] = [];
  for (const p of [a, b]) {
    const h = top + 0.25 - p.y;
    const post = new THREE.Group();
    post.position.set(p.x, p.y, p.z);
    post.rotation.y = heading;
    // Solid emitter on the snow, with a lit lens: the only "real" part.
    post.add(outlined(new THREE.CylinderGeometry(0.55, 0.7, 0.22, 8).translate(0, 0.11, 0), pucks));
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 8).translate(0, 0.24, 0), padMat);
    post.add(lens);
    const sway = new THREE.Group(); // rocks when you go through, on a foot that stays put
    post.add(sway);
    const column = new THREE.Mesh(tube(VISUAL.postRadius * 0.85, VISUAL.postRadius, h, h / 2 + 0.24), postMat);
    sway.add(column);
    holo.push(column);
    // A chunky collar at the foot and one under the banner.
    for (const y of [0.55, h - bannerH - 0.35]) {
      const ring = new THREE.Mesh(tube(VISUAL.postRadius * 1.3, VISUAL.postRadius * 1.3, 0.22, y), ringMat);
      sway.add(ring);
      holo.push(ring);
    }
    const run = new THREE.Mesh(tube(VISUAL.postRadius * 1.6, VISUAL.postRadius * 1.6, 0.34, 0), runMat); // a light that shoots up it
    run.visible = false;
    sway.add(run);
    holo.push(run);
    posts.push({ sway, run, h, x: p.x, z: p.z, lean: 0 });
    group.add(post);
  }

  // Banner: a projected panel with the gate number and chevrons pointing in at the gap.
  const len = gate.width;
  const panelW = len;
  const panelH = bannerH;
  const label = (passed: boolean) =>
    canvasTexture(512, Math.round((512 * panelH) / panelW), (g, w, h) => {
      // A slanted board with a thick dark outline, like the signs and the lettering.
      const lean = h * 0.16, m = h * 0.07;
      g.beginPath();
      g.moveTo(lean + m, m);
      g.lineTo(w - m, m);
      g.lineTo(w - lean - m, h - m);
      g.lineTo(m, h - m);
      g.closePath();
      g.fillStyle = '#00ff00';
      g.fill();
      g.strokeStyle = '#000000';
      g.lineJoin = 'round';
      g.lineWidth = h * 0.1;
      g.stroke();
      g.fillStyle = '#ffffff';
      for (const s of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const x = w / 2 + s * (w / 2 - h * (0.4 + k * 0.45));
          g.beginPath();
          g.moveTo(x - s * h * 0.12, h * 0.2);
          g.lineTo(x + s * h * 0.1, h * 0.2);
          g.lineTo(x - s * h * 0.12, h * 0.5);
          g.lineTo(x + s * h * 0.1, h * 0.8);
          g.lineTo(x - s * h * 0.12, h * 0.8);
          g.lineTo(x - s * h * 0.34, h * 0.5);
          g.fill();
        }
      }
      if (passed) {
        g.strokeStyle = '#ffffff';
        g.lineWidth = h * 0.16;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(w / 2 - h * 0.28, h * 0.52);
        g.lineTo(w / 2 - h * 0.06, h * 0.74);
        g.lineTo(w / 2 + h * 0.32, h * 0.26);
        g.stroke();
      } else {
        g.font = `italic 900 ${h * 0.8}px ${FONT}`;
        const nw = g.measureText(String(number)).width;
        g.font = `italic 900 ${h * 0.38}px ${FONT}`;
        const tw = g.measureText(`/${total}`).width;
        const x0 = w / 2 - (nw + tw + h * 0.06) / 2;
        text(g, String(number), x0, h * 0.55, h * 0.8, w, '#ffffff', 'left');
        text(g, `/${total}`, x0 + nw + h * 0.06, h * 0.66, h * 0.38, w, '#ffffff', 'left');
      }
    });
  const texNum = label(false);
  const texPassed = label(true);
  const panelMat = holoMaterial(base, texNum, 0.5);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(panelW, panelH), panelMat);
  panel.position.set(gate.x, bannerBottom + bannerH / 2, gate.z);
  panel.rotation.y = heading + Math.PI; // readable from up the course; DoubleSide shows it mirrored behind
  group.add(panel);
  holo.push(panel);
  for (const m of holo) m.renderOrder = 2;

  // Next gate only: both posts carry on up as tall beams, so you can see where to go from far away
  // (and through fog), and from the air which gap to come down through.
  const shaftMat = holoMaterial(base, null, VISUAL.beamBase, [VISUAL.beamArrows, 0.25, VISUAL.beamArrowWhite]);
  shaftMat.uniforms.uWiden.value = VISUAL.beamWiden;
  shaftMat.uniforms.uFogScale.value = VISUAL.beamFogScale;
  shaftMat.uniforms.uFadeY.value.set(top + VISUAL.beamHeight * 0.35, top + VISUAL.beamHeight);
  const shaft = new THREE.Group();
  const r = VISUAL.beamRadius;
  for (const p of [a, b]) {
    const m = new THREE.Mesh(tube(r, r, VISUAL.beamHeight, VISUAL.beamHeight / 2), shaftMat);
    m.position.set(p.x, top + 0.49, p.z); // where the post ends
    m.rotation.y = heading;
    m.renderOrder = 2;
    m.frustumCulled = false; // the shader widens it with distance
    shaft.add(m);
  }
  shaft.visible = false;
  group.add(shaft);

  // Dashed line on the snow between the emitters.
  const lineMat = groundMaterial('dash', css(base), 1.2);
  group.add(buildStrip(world, a.x, a.z, b.x, b.z, gate.dx, gate.dz, 0.14, lineMat));

  // (Old tracks only) gates that a shortcut let you skip got orange caps on the emitters.
  if (gate.shortcut !== undefined) {
    const capMat = toon(LOOK.shortcut);
    for (const p of [a, b]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), capMat);
      cap.position.set(p.x, p.y + 0.5, p.z);
      group.add(cap);
    }
  }

  const mats = [postMat, panelMat, shaftMat];
  let passed = false;
  let isNext = false;
  let passedAt = -1;
  let rockedAt = -1; // (−2: starts on the next tick)
  const bannerY = panel.position.y;
  /** The posts and the banner between them, t seconds after you went through. */
  const rock = (t: number) => {
    const G = LIFE.gates, k = t < 0 ? 0 : Math.exp(-G.settle * t) * Math.sin(G.swing * t), up = t < 0 ? 1 : t / G.rings;
    let mid = 0;
    for (const p of posts) {
      const angle = p.lean * k;
      p.sway.rotation.x = angle;
      mid += angle / 2;
      p.run.visible = up < 1;
      p.run.position.y = p.h * (1 - (1 - Math.min(1, up)) ** 2);
    }
    runMat.opacity = 1 - Math.min(1, up) ** 3;
    const high = bannerY - Math.min(a.y, b.y), fwd = Math.sin(mid) * high;
    panel.position.set(gate.x + gate.dx * fwd, bannerY, gate.z + gate.dz * fwd);
    panel.rotation.set(-mid * 1.6, heading + Math.PI, ((posts[0].lean - posts[1].lean) * k) / 3, 'YXZ');
    const pop = t < 0 ? 1 : 1 + 0.16 * Math.exp(-7 * t) * Math.sin(Math.min(Math.PI, t * 16));
    panel.scale.set(1, pop, 1);
  };
  const setColor = (c: number) => {
    for (const m of mats) m.uniforms.uColor.value.set(c);
    padMat.color.set(c);
    lineMat.color.set(c);
  };
  return {
    group,
    setState(r, next, x = NaN, z = NaN) {
      const wasPassed = passed;
      passed = r === GATE_PASSED;
      isNext = next;
      shaft.visible = next && !passed;
      if (passed && !wasPassed) {
        passedAt = rockedAt = -2; // start the flash on the next tick
        for (const p of posts) {
          const far = Math.hypot(p.x - x, p.z - z) / gate.width; // 0 = brushing it … 1 = at the other post
          p.lean = LIFE.gates.lean * (Number.isFinite(far) ? 0.55 + LIFE.gates.near * Math.max(0, 1 - far) ** 2 : 1);
        }
      } else if (!passed && rockedAt !== -1) {
        rockedAt = -1;
        rock(-1);
      }
      setColor(passed ? LOOK.passed : base);
      panelMat.uniforms.uMap.value = passed ? texPassed : texNum;
      ringMat.uniforms.uColor.value.set(next ? LOOK.gateMarker : 0xffffff);
      lineMat.opacity = next ? 1 : 0.55;
      const op = passed ? VISUAL.holoPassedOpacity : VISUAL.holoOpacity;
      for (const m of [...mats, ringMat]) {
        m.uniforms.uOpacity.value = op;
        m.uniforms.uGlow.value = 1;
      }
    },
    tick(now) {
      if (rockedAt === -2) rockedAt = now;
      if (rockedAt >= 0) {
        const t = (now - rockedAt) / 1000, over = t > 1.6 || t < 0;
        rock(over ? -1 : t);
        if (over) rockedAt = -1;
      }
      if (passedAt === -2) passedAt = now;
      if (passed && passedAt >= 0) {
        // Flash bright as you go through, then settle to a faint green ghost.
        const t = (now - passedAt) / 1000 / VISUAL.holoFlashTime;
        const k = t >= 1 ? 0 : 1 - t;
        for (const m of [...mats, ringMat]) {
          m.uniforms.uGlow.value = 1 + 0.8 * k;
          m.uniforms.uOpacity.value = VISUAL.holoPassedOpacity + (1 - VISUAL.holoPassedOpacity) * k;
        }
        if (t >= 1) passedAt = -1;
      } else if (isNext && !passed) {
        const k = 0.5 + 0.5 * Math.sin((now / 1000) * Math.PI * 2 * VISUAL.gatePulseSpeed);
        for (const m of mats) m.uniforms.uGlow.value = 1 + 0.35 * k;
      }
    },
  };
}

// ───────────────────────────── start, splits, finish ─────────────────────────────

/** A leaning tower: the side of the start and finish arches. Inner face carries a light strip. */
function tower(h: number, w: number, color: number, trim: number, lightTex: THREE.Texture | null): THREE.Group {
  const g = new THREE.Group();
  g.add(outlined(taperedBox(w, h, w, 0.72), toon(color)));
  const trimMat = toon(trim);
  for (const y of [0.35, h - 0.6]) {
    const t = 1 - (y / h) * 0.28;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w * t + 0.08, 0.22, w * t + 0.08).translate(0, y, 0), trimMat));
  }
  if (lightTex) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.42, h * 0.72), new THREE.MeshBasicMaterial({ map: lightTex }));
    strip.position.set(0, h * 0.5, w * 0.43 + 0.02); // +z face, turned inward by the caller
    strip.rotation.x = -Math.atan2(w * 0.28 * 0.5, h); // follow the taper
    g.add(strip);
  }
  return g;
}

/** A small pennant on a pole; returns the flag so it can wave. */
function pennant(color: number): { group: THREE.Group; flag: THREE.Mesh } {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 5).translate(0, 1.1, 0), toon(LOOK.outline)));
  const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.6, -0.45), new THREE.Vector2(0, -0.9)]);
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(shape), toon(color, { side: THREE.DoubleSide }));
  flag.position.y = 2.15;
  group.add(flag);
  return { group, flag };
}

export interface ArchView {
  group: THREE.Group;
  tick(now: number): void;
}

interface ArchStyle {
  height: number; // tower height (m)
  towerW: number;
  color: number; // towers and beam
  trim: number;
  beamH: number;
  banner: (g: CanvasRenderingContext2D, w: number, h: number) => void;
  ground: THREE.MeshBasicMaterial;
  groundDepth: number;
  lights: number; // chase lights under the beam (0 = none)
}

function buildArch(world: World, l: Line, st: ArchStyle): ArchView {
  const g = new THREE.Group();
  const hw = halfWidthAt(world, l) + 1.2;
  const heading = Math.atan2(l.dx, l.dz);
  const L = across(world, l, -hw - st.towerW / 2);
  const R = across(world, l, hw + st.towerW / 2);
  const beamTop = Math.max(L.y, R.y) + st.height;
  const span = 2 * hw + st.towerW * 2;
  const lightTex = canvasTexture(16, 128, (c, w, h) => {
    const grd = c.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, css(st.trim));
    grd.addColorStop(1, '#ffffff');
    c.fillStyle = grd;
    c.fillRect(0, 0, w, h);
  });
  for (const [p, side] of [[L, -1], [R, 1]] as const) {
    const t = tower(beamTop - p.y, st.towerW, st.color, st.trim, lightTex);
    t.position.set(p.x, p.y, p.z);
    // Light strip on the +z face: turn it to face the piste centre.
    t.rotation.y = heading + (side < 0 ? Math.PI / 2 : -Math.PI / 2);
    g.add(t);
  }
  // Beam with the banner on both faces.
  const beam = outlined(new THREE.BoxGeometry(span, st.beamH, 1.2), toon(st.color));
  beam.position.set(l.x, beamTop - st.beamH / 2 + 0.3, l.z);
  beam.rotation.y = heading;
  g.add(beam);
  const tex = canvasTexture(1024, Math.round((1024 * st.beamH) / span), st.banner);
  for (const side of [1, -1]) {
    const panel = sign(tex, span - 0.3, st.beamH - 0.2);
    panel.position.set(l.x - l.dx * 0.62 * side, beamTop - st.beamH / 2 + 0.3, l.z - l.dz * 0.62 * side);
    panel.rotation.y = heading + (side > 0 ? Math.PI : 0);
    g.add(panel);
  }
  // Chase lights under the beam.
  const bulbs: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < st.lights; i++) {
    const m = new THREE.MeshBasicMaterial({ color: st.trim });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.5), m);
    const off = -hw + ((i + 0.5) / st.lights) * 2 * hw;
    bulb.position.set(l.x + l.dz * off, beamTop - st.beamH + 0.2, l.z - l.dx * off);
    bulb.rotation.y = heading;
    g.add(bulb);
    bulbs.push(m);
  }
  // Pennants on the tower tops.
  const flags: THREE.Mesh[] = [];
  for (const p of [L, R]) {
    const pn = pennant(st.trim);
    pn.group.scale.setScalar(1.6);
    pn.group.position.set(p.x, beamTop + 0.3, p.z);
    pn.group.rotation.y = heading + Math.PI / 2;
    g.add(pn.group);
    flags.push(pn.flag);
  }
  // Marking on the snow across the whole piste.
  const a = across(world, l, -hw);
  const b = across(world, l, hw);
  g.add(buildStrip(world, a.x, a.z, b.x, b.z, l.dx, l.dz, st.groundDepth, st.ground));

  const on = new THREE.Color(st.trim);
  const off = new THREE.Color(st.trim).multiplyScalar(0.35);
  const white = new THREE.Color(0xffffff);
  return {
    group: g,
    tick(now) {
      const t = now / 1000;
      flags.forEach((f, i) => (f.rotation.y = Math.sin(t * 3.1 + i * 1.7) * 0.35));
      // A bright pair of lights runs outward from the middle, over and over.
      const n = bulbs.length;
      const phase = (t * VISUAL.archChaseSpeed) % 1;
      bulbs.forEach((m, i) => {
        const fromMid = Math.abs(i + 0.5 - n / 2) / (n / 2); // 0 middle … 1 ends
        const d = Math.abs(fromMid - phase);
        m.color.copy(d < 0.12 ? white : (i + Math.floor(t * 2)) % 2 ? on : off);
      });
    },
  };
}

export function buildFinish(world: World, l: Line): ArchView {
  const trim = LOOK.gateMarker;
  return buildArch(world, l, {
    height: VISUAL.finishHeight,
    towerW: 2.8,
    color: LOOK.outline,
    trim,
    beamH: 3.4,
    lights: 14,
    groundDepth: 1.6,
    ground: groundMaterial('checks', INK, 1.8),
    banner(g, w, h) {
      g.fillStyle = INK;
      g.fillRect(0, 0, w, h);
      const c = h * 0.16;
      checks(g, 0, c / 2, w, '#ffffff', INK);
      checks(g, h - c, c / 2, w, '#ffffff', INK);
      // Yellow slashes either side of the word.
      g.fillStyle = css(trim);
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const x = w / 2 + s * (w * 0.19 + k * h * 0.22);
          g.beginPath();
          g.moveTo(x - h * 0.08, h * 0.74);
          g.lineTo(x + h * 0.02, h * 0.74);
          g.lineTo(x + h * 0.12, h * 0.26);
          g.lineTo(x + h * 0.02, h * 0.26);
          g.fill();
        }
      }
      text(g, 'FINISH', w / 2, h / 2 + h * 0.04, h * 0.72, w * 0.3, '#ffffff');
    },
  });
}

export function buildStart(world: World, l: Line, name: string | undefined): ArchView {
  const trim = 0x7fd3ff;
  return buildArch(world, l, {
    height: VISUAL.startHeight,
    towerW: 1.6,
    color: LOOK.gateBlue,
    trim,
    beamH: 1.7,
    lights: 0,
    groundDepth: 0.35,
    ground: groundMaterial('dash', css(LOOK.gateBlue), 1.5),
    banner(g, w, h) {
      g.fillStyle = css(LOOK.gateBlue);
      g.fillRect(0, 0, w, h);
      g.fillStyle = INK;
      g.fillRect(0, 0, h * 1.6, h);
      text(g, 'START', h * 0.8, h / 2 + h * 0.03, h * 0.5, h * 1.4, css(trim));
      text(g, (name ?? '').toUpperCase(), w / 2 + h * 0.8, h / 2 + h * 0.03, h * 0.7, w - h * 2.4, '#ffffff');
    },
  });
}

/** Split checkpoint: two light totems at the piste edges and a dashed line between them. */
export function buildSplit(world: World, l: Line, index: number): THREE.Group {
  const g = new THREE.Group();
  const hw = halfWidthAt(world, l) + 0.8;
  const heading = Math.atan2(l.dx, l.dz);
  const tex = canvasTexture(128, 256, (c, w, h) => {
    c.fillStyle = INK;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#7fd3ff';
    c.fillRect(10, 10, w - 20, 8);
    c.fillRect(10, h - 18, w - 20, 8);
    text(c, 'SPLIT', w / 2, h * 0.3, 44, w - 20, '#7fd3ff');
    text(c, String(index + 1), w / 2, h * 0.62, 120, w - 20, '#ffffff');
  });
  const panelMat = holoMaterial(0x1e8fff, tex);
  const frameMat = holoMaterial(0x1e8fff, null, 0.3);
  const base = toon(LOOK.outline);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x7fd3ff });
  for (const side of [-1, 1]) {
    const p = across(world, l, side * hw);
    const totem = new THREE.Group();
    totem.position.set(p.x, p.y, p.z);
    totem.rotation.y = heading;
    // Solid emitter block on the snow; the sign above it is projected.
    totem.add(outlined(taperedBox(1.4, 0.35, 0.7, 0.9), base));
    totem.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.45).translate(0, 0.37, 0), lensMat));
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.4, 0.5).translate(0, 2.2, 0), frameMat);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.4), panelMat);
    panel.position.set(0, 2.4, 0);
    panel.rotation.y = Math.PI; // faces up the course (towards the skier)
    frame.renderOrder = panel.renderOrder = 2;
    totem.add(frame, panel);
    g.add(totem);
  }
  const a = across(world, l, -hw);
  const b = across(world, l, hw);
  g.add(buildStrip(world, a.x, a.z, b.x, b.z, l.dx, l.dz, 0.3, groundMaterial('dash', '#7fd3ff', 1.5)));
  return g;
}
