// Mountain view for replays: the camera hangs high above the slope and follows the run from
// uphill, the whole run's line is drawn as a bold ribbon in the skier's trail colour, and a marker
// floats over the skier so they can be found from far away. This is the look the daily overlay
// video will use (many runs at once), so it takes plain paths, not a live skier.
// Render-only: any Math is fine here.
import * as THREE from 'three';
import { OVERVIEW, SIM } from '../config.ts';
import type { Paint } from '../cosmetics.ts';
import type { World } from '../sim/world.ts';

/** A run's position at every tick (from replaying its inputs). */
export interface RunPath { x: Float32Array; z: Float32Array; air: Uint8Array; length: number }

export function newRunPath(ticks: number): RunPath {
  return { x: new Float32Array(ticks), z: new Float32Array(ticks), air: new Uint8Array(ticks), length: 0 };
}

/** The ribbon of one run, drawn up to any tick (setDrawRange, so scrubbing is free). */
export class OverviewTrail {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private segEnd = new Int32Array(0); // vertices drawn once the run has reached tick i
  private readonly scene: THREE.Scene;
  private readonly world: World;
  private readonly width: number;

  /** width (m), opacity and draw order can be set per ribbon (the overlay video: the winner's glow). */
  constructor(scene: THREE.Scene, world: World, opts: { width?: number; opacity?: number; order?: number } = {}) {
    this.scene = scene;
    this.world = world;
    this.width = opts.width ?? OVERVIEW.trailWidth;
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: opts.opacity ?? OVERVIEW.trailOpacity, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = opts.order ?? 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Build the ribbon for a whole run. Breaks where the skier was in the air or jumped (respawn). */
  build(path: RunPath, paint: Paint): void {
    const n = path.length;
    const pos = new Float32Array(Math.max(1, n) * 18);
    const col = new Float32Array(Math.max(1, n) * 18);
    this.segEnd = new Int32Array(n + 1);
    const half = this.width / 2, lift = OVERVIEW.trailLift;
    const c = [0, 0, 0];
    let v = 0, d = 0;
    // Corners of the last segment's far end, so neighbouring quads share an edge (no cracks).
    let haveLast = false, lx0 = 0, ly0 = 0, lz0 = 0, lx1 = 0, ly1 = 0, lz1 = 0;
    // Only long flights break the line: mark the ticks of air stretches longer than breakAir.
    const longAir = new Uint8Array(n);
    const minTicks = Math.round(OVERVIEW.breakAir * SIM.tickRate);
    for (let i = 0; i < n;) {
      if (!path.air[i]) { i++; continue; }
      let j = i;
      while (j < n && path.air[j]) j++;
      if (j - i >= minTicks) longAir.fill(1, i, j);
      i = j;
    }
    for (let i = 1; i < n; i++) {
      const ax = path.x[i - 1], az = path.z[i - 1], bx = path.x[i], bz = path.z[i];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      const gap = longAir[i] || longAir[i - 1] || len > OVERVIEW.breakDistance || len < 1e-6;
      if (!gap) {
        d += len;
        const nx = -dz / len * half, nz = dx / len * half;
        const a0x = haveLast ? lx0 : ax + nx, a0z = haveLast ? lz0 : az + nz;
        const a1x = haveLast ? lx1 : ax - nx, a1z = haveLast ? lz1 : az - nz;
        const b0x = bx + nx, b0z = bz + nz, b1x = bx - nx, b1z = bz - nz;
        paint(d, c);
        const b0y = this.world.height(b0x, b0z) + lift, b1y = this.world.height(b1x, b1z) + lift;
        const a0y = haveLast ? ly0 : this.world.height(a0x, a0z) + lift, a1y = haveLast ? ly1 : this.world.height(a1x, a1z) + lift;
        const quad = [a0x, a0y, a0z, a1x, a1y, a1z, b0x, b0y, b0z, b1x, b1y, b1z];
        for (const k of [0, 1, 2, 2, 1, 3]) {
          pos[v * 3] = quad[k * 3];
          pos[v * 3 + 1] = quad[k * 3 + 1];
          pos[v * 3 + 2] = quad[k * 3 + 2];
          col[v * 3] = c[0];
          col[v * 3 + 1] = c[1];
          col[v * 3 + 2] = c[2];
          v++;
        }
        haveLast = true;
        lx0 = b0x; ly0 = b0y; lz0 = b0z; lx1 = b1x; ly1 = b1y; lz1 = b1z;
      } else haveLast = false;
      this.segEnd[i + 1] = v;
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geo.setDrawRange(0, 0);
  }

  /** Show the ribbon up to `tick`. */
  showTo(tick: number): void {
    const i = Math.max(0, Math.min(this.segEnd.length - 1, Math.floor(tick)));
    this.geo.setDrawRange(0, this.segEnd[i] ?? 0);
  }

  set visible(on: boolean) {
    this.mesh.visible = on;
  }

  /** Change how see-through it is (0 = gone). */
  fade(opacity: number): void {
    (this.mesh.material as THREE.Material).opacity = opacity;
    this.mesh.visible = opacity > 0.01;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** A dot in a ring, floating over a skier, the same size on screen at any distance. */
export class OverviewMarker {
  readonly sprite: THREE.Sprite;

  constructor(scene: THREE.Scene) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d')!;
    g.fillStyle = 'rgba(20,33,61,0.35)'; // soft shadow so it reads on white snow
    g.beginPath(); g.arc(64, 68, 50, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(64, 62, 48, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#000000'; // replaced by the trail colour through the material's colour
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(64, 62, 38, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(64, 62, 26, 0, Math.PI * 2); g.fill();
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false });
    this.sprite = new THREE.Sprite(mat);
    this.sprite.renderOrder = 10;
    this.sprite.center.set(0.5, 0);
    this.sprite.visible = false;
    scene.add(this.sprite);
  }

  /** Marker colour (the run's trail colour, full strength). */
  setColour(r: number, g: number, b: number): void {
    (this.sprite.material as THREE.SpriteMaterial).color.setRGB(r, g, b, THREE.SRGBColorSpace);
  }

  place(x: number, y: number, z: number, screenHeight: number): void {
    this.sprite.position.set(x, y + OVERVIEW.markerLift, z);
    const s = OVERVIEW.markerPx / Math.max(1, screenHeight);
    this.sprite.scale.set(s, s, 1);
  }

  set visible(on: boolean) {
    this.sprite.visible = on;
  }
}
