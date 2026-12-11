// Ski tracks: two thin grooves pressed into the snow behind the skier, which widen into one
// smeared band when carving or skidding. One mesh of quads in a ring buffer: each new piece
// joins the last one, and when the buffer is full the oldest pieces are reused.
// Render-only (never touches the simulation).
import * as THREE from 'three';
import { GHOST, TRACKS } from '../config.ts';
import type { World } from '../sim/world.ts';
import type { Paint } from '../cosmetics.ts';
import { terrainSurface } from './world.ts';

export interface TrackInput {
  x: number; z: number; // skier feet
  heading: number;
  carve: number; // 0 … 1
  slide: number; // sideways speed relative to the skis (m/s)
  grounded: boolean; // false in the air, tumbling, before the start: the tracks break
}

interface Edge { lx: number; ly: number; lz: number; rx: number; ry: number; rz: number }

/** How a set of tracks looks: grooves darkening snow, or light scratches drawn over ice. */
export interface TrackStyle {
  kind: 'groove' | 'scratch';
  width: number; // each ski's line (m)
  smearWidth: number; // total width at full carve/skid (m)
  color?: number; // scratch colour (default TRACKS.iceColor)
  opacity?: number; // scratch opacity (default TRACKS.iceOpacity)
  single?: boolean; // one centred line instead of one per ski (the ghost's trail)
}

export const SNOW_TRACKS: TrackStyle = { kind: 'groove', width: TRACKS.width, smearWidth: TRACKS.smearWidth };
export const ICE_TRACKS: TrackStyle = { kind: 'scratch', width: TRACKS.iceWidth, smearWidth: TRACKS.iceSmearWidth };
export const GHOST_TRACKS: TrackStyle = {
  kind: 'scratch', width: GHOST.trailWidth, smearWidth: GHOST.trailWidth, color: GHOST.color, opacity: GHOST.trailOpacity, single: true,
};

export class SkiTracks {
  private readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly attr: THREE.BufferAttribute;
  private readonly col: Float32Array; // per-vertex colour (trail cosmetics)
  private readonly colAttr: THREE.BufferAttribute;
  private paint: Paint | null = null;
  private readonly base: number[];
  private dist = 0; // metres of track laid (where along a paint pattern we are)
  private lastDist = 0;
  private readonly ca = [0, 0, 0];
  private readonly cb = [0, 0, 0];
  private readonly surface: (x: number, z: number) => number;
  private next = 0; // next quad slot
  private used = 0; // quads drawn
  private last: [Edge, Edge] | null = null; // last edge of each ski, null = start a new strip
  private lastX = 0;
  private lastZ = 0;
  private dirtyFrom = Infinity;
  private dirtyTo = -1;

  private readonly style: TrackStyle;

  constructor(scene: THREE.Scene, world: World, style: TrackStyle = SNOW_TRACKS) {
    this.style = style;
    this.surface = terrainSurface(world);
    const quads = TRACKS.maxPieces * 2;
    this.pos = new Float32Array(quads * 4 * 3);
    const idx = new Uint32Array(quads * 6);
    for (let q = 0; q < quads; q++) {
      const v = q * 4;
      idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], q * 6);
    }
    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.attr);
    this.col = new Float32Array(quads * 4 * 3);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', this.colAttr);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    // Grooves: multiply blending darkens whatever snow is underneath, so they look right in sun
    // and in shadow, on groomed snow and on powder. Scratches: faint light lines over the ice.
    const groove = style.kind === 'groove';
    const c = new THREE.Color(groove ? TRACKS.color : style.color ?? TRACKS.iceColor);
    this.base = [c.r, c.g, c.b];
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true, // the colour lives per vertex, so trail cosmetics can vary it along the track
      blending: groove ? THREE.MultiplyBlending : THREE.NormalBlending,
      premultipliedAlpha: groove,
      opacity: groove ? 1 : style.opacity ?? TRACKS.iceOpacity,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  /** Trail cosmetic: colour along the track (null = the plain look). Applies to new track only. */
  setPaint(paint: Paint | null): void {
    this.paint = paint;
  }

  setVisible(v: boolean): void {
    this.mesh.visible = v;
  }

  clear(): void {
    this.next = 0;
    this.used = 0;
    this.last = null;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  update(k: TrackInput): void {
    if (!k.grounded) {
      this.last = null;
      return;
    }
    const moved = Math.hypot(k.x - this.lastX, k.z - this.lastZ);
    if (this.last && moved < TRACKS.spacing) return;
    if (this.last && moved > TRACKS.spacing * 8) this.last = null; // respawn / teleport: don't bridge
    this.lastX = k.x;
    this.lastZ = k.z;
    this.lastDist = this.dist;
    if (this.last) this.dist += moved;

    // Groove width grows with carving and sideways slide; past `merge` the two skis become one smear.
    const smear = Math.min(1, Math.max(k.carve * TRACKS.carveSmear, Math.abs(k.slide) / TRACKS.slideFull));
    const fx = Math.sin(k.heading);
    const fz = Math.cos(k.heading);
    const rx = -fz;
    const rz = fx;
    // Each groove spans [inner, outer] metres from the centre line. Smearing moves the inner
    // edges together (so the two bands meet without overlapping) and pushes the outer edges out.
    const half = TRACKS.skiGap / 2;
    const { width, smearWidth } = this.style;
    const inner = (half - width / 2) * (1 - smear);
    const outer = half + width / 2 + (smearWidth / 2 - half - width / 2) * smear;
    const edges: [Edge, Edge] = this.style.single
      ? [this.edge(k.x, k.z, rx, rz, -width / 2, width / 2), this.edge(k.x, k.z, rx, rz, -width / 2, width / 2)]
      : [this.edge(k.x, k.z, rx, rz, -outer, -inner), this.edge(k.x, k.z, rx, rz, inner, outer)];
    if (this.last) {
      for (let s = 0; s < (this.style.single ? 1 : 2); s++) this.quad(this.last[s], edges[s]);
    }
    this.last = edges;
  }

  /** Both sides of one groove at the feet, from `a` to `b` metres to the right of centre. */
  private edge(x: number, z: number, rx: number, rz: number, a: number, b: number): Edge {
    const lx = x + rx * a;
    const lz = z + rz * a;
    const rrx = x + rx * b;
    const rrz = z + rz * b;
    const lift = TRACKS.lift;
    return { lx, ly: this.surface(lx, lz) + lift, lz, rx: rrx, ry: this.surface(rrx, rrz) + lift, rz: rrz };
  }

  private quad(a: Edge, b: Edge): void {
    const q = this.next;
    const o = q * 12;
    const p = this.pos;
    p[o] = a.lx; p[o + 1] = a.ly; p[o + 2] = a.lz;
    p[o + 3] = a.rx; p[o + 4] = a.ry; p[o + 5] = a.rz;
    p[o + 6] = b.lx; p[o + 7] = b.ly; p[o + 8] = b.lz;
    p[o + 9] = b.rx; p[o + 10] = b.ry; p[o + 11] = b.rz;
    const ca = this.ca;
    const cb = this.cb;
    if (this.paint) {
      this.paint(this.lastDist, ca);
      this.paint(this.dist, cb);
    } else {
      ca[0] = cb[0] = this.base[0];
      ca[1] = cb[1] = this.base[1];
      ca[2] = cb[2] = this.base[2];
    }
    const c = this.col;
    for (let v = 0; v < 4; v++) {
      const from = v < 2 ? ca : cb;
      c[o + v * 3] = from[0];
      c[o + v * 3 + 1] = from[1];
      c[o + v * 3 + 2] = from[2];
    }
    this.dirtyFrom = Math.min(this.dirtyFrom, o);
    this.dirtyTo = Math.max(this.dirtyTo, o + 12);
    this.next = (q + 1) % (TRACKS.maxPieces * 2);
    this.used = Math.min(this.used + 1, TRACKS.maxPieces * 2);
  }

  /** Once per rendered frame: upload everything added since the last frame. */
  commit(): void {
    if (this.dirtyTo < 0) return;
    this.attr.clearUpdateRanges();
    this.attr.addUpdateRange(this.dirtyFrom, this.dirtyTo - this.dirtyFrom);
    this.attr.needsUpdate = true;
    this.colAttr.clearUpdateRanges();
    this.colAttr.addUpdateRange(this.dirtyFrom, this.dirtyTo - this.dirtyFrom);
    this.colAttr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.used * 6);
    this.dirtyFrom = Infinity;
    this.dirtyTo = -1;
  }
}
