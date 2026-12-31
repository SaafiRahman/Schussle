// Weather you can see: sky, light and fog for any combination (snow / blizzard, fog, night),
// and falling snow around the camera. Purely visual: the weather never changes the handling.
import * as THREE from 'three';
import { LOOK } from './look.ts';
import type { Weather } from '../track/types.ts';

export interface WeatherLook {
  sky: [string, string, string]; // top, middle, horizon (the horizon colour is also the fog colour)
  fogRange: [number, number];
  sun: number;
  sunIntensity: number;
  hemiIntensity: number;
}

/** Sky, fog and light for a day's weather. Night sets the colours; the thickest of snow / fog
 * sets how far you can see. */
export function weatherLook(w: Weather): WeatherLook {
  const L = LOOK;
  const out: WeatherLook = { sky: L.sky, fogRange: L.fogRange, sun: L.sun, sunIntensity: L.sunIntensity, hemiIntensity: L.hemiIntensity };
  const near = (r: [number, number]) => {
    if (r[1] < out.fogRange[1]) out.fogRange = r;
  };
  const light = w.sky ? L.skies[w.sky] : undefined;
  if (light) Object.assign(out, light);
  if (w.rain) {
    out.sky = L.rain.sky;
    out.sunIntensity = L.rain.sunIntensity;
    out.hemiIntensity = L.rain.hemiIntensity;
    near(L.rain.fogRange);
  }
  if (w.snowfall !== 'none') {
    const s = w.snowfall === 'blizzard' ? L.blizzard : L.snowing;
    out.sky = s.sky;
    out.sunIntensity = s.sunIntensity;
    out.hemiIntensity = s.hemiIntensity;
    near(s.fogRange);
  }
  if (w.fog) {
    if (w.snowfall !== 'blizzard') out.sky = L.fog.sky;
    near(L.fog.fogRange);
  }
  if (w.night) {
    out.sky = L.night.sky;
    out.sun = L.night.sun;
    out.sunIntensity = L.night.sunIntensity * (w.snowfall === 'none' ? 1 : 0.8);
    out.hemiIntensity = L.night.hemiIntensity;
    near(L.night.fogRange);
  }
  return out;
}

let flake: THREE.Texture | null = null;
/** A soft round dot. */
function flakeTexture(): THREE.Texture {
  if (flake) return flake;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  flake = new THREE.CanvasTexture(c);
  return flake;
}

/** Falling snow in a box that follows the camera (flakes wrap around its edges). */
export class Snowfall {
  private readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly phase: Float32Array;
  private readonly cfg: (typeof LOOK.snowfall)['snow'];
  private readonly windX: number;
  private readonly windZ: number;
  private time = 0;

  constructor(scene: THREE.Scene, kind: 'snow' | 'blizzard', night: boolean, coarse: boolean) {
    this.cfg = LOOK.snowfall[kind];
    const n = Math.round(this.cfg.count * (coarse ? LOOK.snowfall.phoneShare : 1));
    this.pos = new Float32Array(n * 3);
    this.phase = new Float32Array(n);
    const [bx, by] = this.cfg.box;
    for (let i = 0; i < n; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * bx;
      this.pos[i * 3 + 1] = (Math.random() - 0.5) * by;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * bx;
      this.phase[i] = Math.random() * Math.PI * 2;
    }
    // Wind blows across the slope (the course runs roughly along +z), one way per day.
    const dir = Math.random() < 0.5 ? -1 : 1;
    this.windX = dir * this.cfg.wind;
    this.windZ = this.cfg.wind * 0.25;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.PointsMaterial({
      map: flakeTexture(),
      size: this.cfg.size,
      color: night ? 0xc9d6ff : 0xffffff,
      transparent: true,
      opacity: this.cfg.opacity,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  /** Every frame: fall, drift and wrap around the camera. */
  update(camera: THREE.Camera, dt: number): void {
    this.time += dt;
    const p = this.pos;
    const [bx, by] = this.cfg.box;
    const hx = bx / 2;
    const hy = by / 2;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const fall = this.cfg.fall * dt;
    const sway = this.cfg.sway * dt;
    const wx = this.windX * dt;
    const wz = this.windZ * dt;
    // Gusts: the wind swells and drops every few seconds.
    const gust = 1 + this.cfg.gust * Math.sin(this.time * 0.7) * Math.sin(this.time * 1.9 + 1);
    for (let i = 0, j = 0; i < this.phase.length; i++, j += 3) {
      const ph = this.phase[i];
      let x = p[j] + wx * gust + Math.sin(this.time * 1.3 + ph) * sway;
      let y = p[j + 1] - fall * (0.75 + 0.5 * ((ph * 7) % 1));
      let z = p[j + 2] + wz * gust + Math.cos(this.time * 1.1 + ph) * sway;
      // Wrap into the box around the camera.
      while (x - cx > hx) x -= bx;
      while (x - cx < -hx) x += bx;
      while (y - cy > hy) y -= by;
      while (y - cy < -hy) y += by;
      while (z - cz > hx) z -= bx;
      while (z - cz < -hx) z += bx;
      p[j] = x;
      p[j + 1] = y;
      p[j + 2] = z;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
