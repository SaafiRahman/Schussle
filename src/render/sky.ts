// What's in the sky: low-poly clouds, far mountain ranges fading into the haze, the sun (or the moon and
// stars). It follows the camera, so it never gets nearer. Looks only.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIFE, SKY } from '../config.ts';
import type { Weather } from '../track/types.ts';
import { mulberry32 } from '../sim/math.ts';
import { weatherLook } from './weather.ts';

export class Sky {
  private readonly group = new THREE.Group();
  private readonly clouds = new THREE.Group();
  private readonly time = { value: 0 };
  private plumes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;

  /** seed: the same sky for everyone that day. */
  constructor(scene: THREE.Scene, w: Weather, seed: number) {
    const look = weatherLook(w), rand = mulberry32(seed ^ 0x51ab), thick = w.fog || w.snowfall !== 'none';
    const [top, mid, low] = look.sky.map((c) => new THREE.Color(c));
    if (!thick) {
      this.ranges(mid, low, w.night, !!w.wind, rand);
      this.group.add(this.clouds);
      this.addClouds(w, mid, low, rand);
      if (!w.rain) this.light(w.night, look.sun);
      if (w.night && !w.rain) {
        this.stars(rand, top);
        this.aurora(rand);
        this.addStreak();
      }
    }
    this.group.renderOrder = -10;
    this.group.traverse((o) => {
      o.renderOrder = -10;
      o.frustumCulled = o instanceof THREE.Mesh && o.parent === this.clouds;
    });
    scene.add(this.group);
  }

  // A shooting star now and then, on nights with a clear sky.
  private streak: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private streakAt = 0; // when the next one starts (s), or the one on now did
  private readonly streakFrom = new THREE.Vector3();
  private readonly streakWay = new THREE.Vector3();
  private addStreak(): void {
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 1.6, 0, 0, -1.6, 0, -1, 0, 0], 3)); // a head, and a tail to a point
    geo.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 0.75, 0.9, 1, 0], 4));
    this.streak = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.streak.visible = false;
    this.group.add(this.streak);
  }
  private shoot(camera: THREE.Camera, t: number): void {
    const S = LIFE.shootingStars, m = this.streak!, every = () => S.every[0] + Math.random() * (S.every[1] - S.every[0]);
    if (!this.streakAt || t < this.streakAt - 60) this.streakAt = t + every();
    const u = (t - this.streakAt) / S.time;
    if (u < 0) return;
    if (!m.visible) { // somewhere in front of you, falling sideways
      const look = camera.getWorldDirection(new THREE.Vector3()), a = Math.atan2(look.x, look.z) + (Math.random() - 0.5) * 1.1, side = Math.random() < 0.5 ? -1 : 1;
      this.streakFrom.set(Math.sin(a) * 1150, 430 + Math.random() * 330, Math.cos(a) * 1150);
      this.streakWay.set(Math.cos(a) * side, -0.3 - Math.random() * 0.35, -Math.sin(a) * side).normalize();
      m.visible = true;
    }
    if (u >= 1) {
      m.visible = false;
      this.streakAt = t + every();
      return;
    }
    m.position.copy(this.streakFrom).addScaledVector(this.streakWay, u * 420);
    const z = m.position.clone().normalize().negate(), x = this.streakWay.clone().addScaledVector(z, -this.streakWay.dot(z)).normalize();
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
    m.scale.set(S.length * Math.min(1, u * 4), 1, 1);
    m.material.opacity = Math.min(1, u * 8) * (1 - u) ** 0.7;
  }

  update(camera: THREE.Camera, now: number): void {
    if (this.streak) this.shoot(camera, now / 1000);
    this.group.position.copy(camera.position);
    this.time.value = now / 1000;
    this.clouds.rotation.y = (now / 1000) * SKY.drift;
    if (this.plumes) this.plumes.material.opacity = 0.75 + 0.25 * Math.sin(now / 900) * Math.sin(now / 370); // gusts
  }

  /** Ridges behind each other, each paler than the one in front, with a lit and a shaded side to every face. */
  private ranges(mid: THREE.Color, low: THREE.Color, night: boolean, windy: boolean, rand: () => number): void {
    const tops: { a: number; r: number; y: number }[] = [];
    SKY.ranges.forEach((r, k) => {
      // The ridge line: big peaks and saddles, broken up twice.
      let h = Array.from({ length: r.peaks * 2 }, (_, i) => (i % 2 ? 0.55 + 0.45 * rand() : 0.2 + 0.3 * rand()));
      for (const rough of [0.2, 0.11]) h = h.flatMap((v, i) => [v, (v + h[(i + 1) % h.length]) / 2 + (rand() - 0.5) * rough]);
      const n = h.length, ROWS = [0, 0.2, 0.48, 1], pos: number[] = [], col: number[] = [];
      const at = ROWS.map((down, j) => h.map((v, i) => {
        const wob = j === 0 || j === 3 ? 0 : 1, a = ((i + wob * (rand() - 0.5) * 0.9) / n) * Math.PI * 2, y = r.height * v;
        const far = r.far - down * 170 - wob * rand() * 70;
        return new THREE.Vector3(Math.sin(a) * far, r.up + (j === 3 ? -r.skirt : y * (1 - down) + wob * (rand() - 0.5) * r.height * 0.1), Math.cos(a) * far);
      }));
      if (k === SKY.ranges.length - 1) h.forEach((v, i) => tops.push({ a: (i / n) * Math.PI * 2, r: r.far, y: r.up + r.height * v }));
      const rock = low.clone().lerp(mid, r.shade), snow = rock.clone().lerp(new THREE.Color(0xffffff), night ? 0.12 : 0.5), dark = rock.clone().lerp(mid, 0.3);
      const foot = low.clone().lerp(mid, r.shade * 0.3), c = new THREE.Color(), u = new THREE.Vector3(), v = new THREE.Vector3();
      const tri = (row: number, ...p: THREE.Vector3[]) => {
        u.subVectors(p[1], p[0]).cross(v.subVectors(p[2], p[0])).normalize();
        if (u.y < 0) u.negate();
        const across = u.x * p[0].z - u.z * p[0].x > 0; // which way round the horizon it faces
        c.copy(row === 2 ? foot : across ? snow : dark).lerp(foot, row === 1 ? 0.45 : 0);
        for (const q of p) {
          pos.push(q.x, q.y, q.z);
          col.push(c.r, c.g, c.b);
        }
      };
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < n; i++) {
          const e = (i + 1) % n;
          tri(j, at[j][i], at[j + 1][i], at[j][e]);
          tri(j, at[j][e], at[j + 1][i], at[j + 1][e]);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      this.group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
    });
    if (windy) this.addPlumes(tops, night);
  }

  /** Snow blowing off the highest peaks: long veils, thin at the far end. */
  private addPlumes(tops: { a: number; r: number; y: number }[], night: boolean): void {
    const P = SKY.plumes, pos: number[] = [], col: number[] = [], idx: number[] = [], SEG = 8;
    const peaks = tops.filter((t, i) => t.y > tops[(i + 1) % tops.length].y && t.y > tops[(i + tops.length - 1) % tops.length].y).sort((p, q) => q.y - p.y).slice(0, P.count);
    for (const t of peaks) {
      const from = pos.length / 3;
      for (let i = 0; i <= SEG; i++) {
        const u = i / SEG, a = t.a + (u * P.length) / t.r, y = t.y - 4 + P.height * 0.5 * Math.sqrt(u), w = P.height * (0.12 + 0.88 * u) * 0.5;
        for (const side of [-1, 1]) {
          pos.push(Math.sin(a) * (t.r - 6), y + side * w, Math.cos(a) * (t.r - 6));
          col.push(1, 1, 1, (night ? 0.35 : 0.85) * (1 - u) ** 1.3 * (side < 0 ? 1 : 0.55));
        }
        if (i < SEG) idx.push(from + i * 2, from + i * 2 + 1, from + i * 2 + 2, from + i * 2 + 2, from + i * 2 + 1, from + i * 2 + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setIndex(idx);
    this.plumes = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.group.add(this.plumes);
  }

  /** Puffs squashed flat underneath, lit from above, all in one mesh per cloud. */
  private addClouds(w: Weather, mid: THREE.Color, low: THREE.Color, rand: () => number): void {
    const C = SKY.clouds, dark = w.rain ? 0.55 : w.night ? 0.8 : 0;
    const white = new THREE.Color(0xffffff).lerp(low, 0.12).lerp(mid, dark), under = low.clone().lerp(mid, 0.45 + dark * 0.4), c = new THREE.Color();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const n = w.rain ? C.rainy : C.count;
    for (let i = 0; i < n; i++) {
      const puffs = C.puffs[0] + Math.floor(rand() * (C.puffs[1] - C.puffs[0] + 1)), size = C.size[0] + rand() * (C.size[1] - C.size[0]);
      const parts: THREE.BufferGeometry[] = [];
      for (let k = 0; k < puffs; k++) {
        const u = puffs === 1 ? 0 : (k / (puffs - 1)) * 2 - 1, s = size * (1 - 0.55 * u * u) * (0.75 + 0.4 * rand());
        const g = new THREE.IcosahedronGeometry(s, 1);
        g.rotateY(rand() * 6);
        g.scale(1.25, 0.8, 1);
        g.translate(u * size * puffs * 0.42, 0, (rand() - 0.5) * size * 0.7);
        parts.push(g);
      }
      const geo = mergeGeometries(parts);
      const p = geo.attributes.position as THREE.BufferAttribute;
      const floor = -size * 0.22;
      for (let k = 0; k < p.count; k++) if (p.getY(k) < floor) p.setY(k, floor + (p.getY(k) - floor) * 0.12);
      geo.computeVertexNormals(); // (not indexed: one per face)
      const nr = geo.attributes.normal as THREE.BufferAttribute, col = new Float32Array(p.count * 3);
      for (let k = 0; k < p.count; k++) {
        const l = nr.getY(k) * 0.8 + nr.getX(k) * -0.35;
        c.copy(under).lerp(white, l > 0.35 ? 1 : l > -0.15 ? 0.72 : 0.2).toArray(col, k * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(geo, mat), a = ((i + rand() * 0.7) / n) * Math.PI * 2, far = C.far[0] + rand() * (C.far[1] - C.far[0]);
      m.position.set(Math.sin(a) * far, C.up[0] + rand() * (C.up[1] - C.up[0]), Math.cos(a) * far);
      m.lookAt(0, m.position.y, 0);
      this.clouds.add(m);
    }
  }

  /** The sun, or the moon at night, where the light really comes from. */
  private light(night: boolean, colour: number): void {
    const S = SKY.sun, cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const g = cv.getContext('2d')!, grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    const disc = night ? 0.2 : 0.17;
    const glow = new THREE.Color(colour), rgb = `${Math.round(glow.r ** (1 / 2.2) * 255)},${Math.round(glow.g ** (1 / 2.2) * 255)},${Math.round(glow.b ** (1 / 2.2) * 255)}`;
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(disc, night ? 'rgba(235,241,255,1)' : 'rgba(255,253,240,1)');
    grad.addColorStop(disc + 0.02, `rgba(${rgb},${night ? 0.3 : 0.6})`);
    grad.addColorStop(0.5, `rgba(${rgb},${night ? 0.07 : 0.2})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const map = new THREE.CanvasTexture(cv);
    map.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false, transparent: true, depthWrite: false }));
    s.position.set(...S.dir).normalize().multiplyScalar(S.far);
    s.scale.setScalar(S.size * (night ? 0.6 : 1));
    this.group.add(s);
  }

  /** Northern lights: tall curtains that fold and shimmer, green at the foot, violet at the top. */
  private aurora(rand: () => number): void {
    const A = SKY.aurora, pos: number[] = [], uv: number[] = [], idx: number[] = [], SEG = 90;
    for (let k = 0; k < A.curtains; k++) {
      const from = -1.15 + 0.55 * k + rand() * 0.3, long = 1.3 + 0.7 * rand(), lift = A.up + 70 * k, tall = A.height * (0.75 + 0.5 * rand()), p1 = rand() * 6, p2 = rand() * 6;
      for (let i = 0; i <= SEG; i++) {
        const u = i / SEG, a = from + long * u, far = A.far - k * 60 + 60 * Math.sin(u * 15 + p1) + 28 * Math.sin(u * 37 + p2), y = lift + 60 * Math.sin(u * 5 + p2);
        for (const v of [0, 1]) {
          pos.push(Math.sin(a) * far, y + v * tall, Math.cos(a) * far);
          uv.push(u * long * 9 + k * 31, v, Math.sin(Math.PI * u));
        }
        const b = (k * (SEG + 1) + i) * 2;
        if (i < SEG) idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('at', new THREE.Float32BufferAttribute(uv, 3));
    geo.setIndex(idx);
    const c = A.colours.map((h) => new THREE.Color(h));
    this.group.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uA: { value: c[0] }, uB: { value: c[1] }, uC: { value: c[2] }, uStrength: { value: A.strength } },
      vertexShader: 'attribute vec3 at; varying vec3 vAt; uniform float uTime; void main() { vAt = at; vec3 p = position; p.x += sin(at.x * 1.3 + uTime * .25) * 22.; p.y += sin(at.x * .7 + uTime * .18) * 16.; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
      fragmentShader: /* glsl */ `
varying vec3 vAt; uniform float uTime, uStrength; uniform vec3 uA, uB, uC;
void main() {
  float rays = .5 + .28 * sin(vAt.x * 5.3 + uTime * .5) + .22 * sin(vAt.x * 13.7 - uTime * .8);
  float slow = .6 + .4 * sin(vAt.x * .9 - uTime * .22);
  float v = vAt.y, body = smoothstep(0., .1, v) * pow(1. - v, 1.5 + 1.2 * (1. - rays));
  vec3 col = v < .35 ? mix(uA, uB, v / .35) : mix(uB, uC, (v - .35) / .65);
  gl_FragColor = vec4(col, body * (.35 + .65 * rays) * slow * smoothstep(0., .25, vAt.z) * uStrength);
  #include <colorspace_fragment>
}`,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    })));
  }

  private stars(rand: () => number, top: THREE.Color): void {
    const n = SKY.stars, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, y = 0.12 + 0.88 * rand(), r = Math.sqrt(1 - y * y * 0.9);
      pos.set([Math.sin(a) * r * 1380, y * 1000, Math.cos(a) * r * 1380], i * 3);
    }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.group.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: new THREE.Color(0xffffff).lerp(top, 0.15), size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false, depthWrite: false })));
  }
}
