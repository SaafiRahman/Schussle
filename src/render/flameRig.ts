// Everything on the skier that moves by itself: capes, coat tails, hair, plumes and pompoms hang on a
// small simulation of gravity, wind and inertia; the Phoenix set's wings and flames are animated.
// Blender marks which vertices belong to which chain (Chains in art/skins_new/skinlib.py); here each
// chain gets joints, and those move.
// Render-only (never touches the simulation).
import * as THREE from 'three';
import { CLOTH, WINGS } from '../config.ts';

type P3 = [number, number, number];
interface Chain {
  /** soft: simulated. spin: turns round `axis`. snap: a claw, opens and shuts round `axis`. bob: a lid
   * that rattles up and down. The rest are the Phoenix set's. */
  role: 'arm' | 'feather' | 'tail' | 'crest' | 'ski' | 'soft' | 'spin' | 'snap' | 'bob';
  i: number; // which one of its kind (they don't all move in step)
  side: number;
  on: string;
  pts: P3[];
  // soft:
  stiff?: number; // how hard it springs back to its modelled shape (radians/s; cloth 3, a pompom 15)
  drag?: number; // how quickly a swing dies down (per second)
  wind?: number; // how much the wind takes it (1 = cloth)
  heavy?: number; // gravity (1 = normal, below 0 rises, like steam)
  limit?: number; // how far a joint can turn from its modelled direction (degrees)
  out?: P3; // away from the body: it never swings further inwards than it's modelled
  over?: number; // hair: in a tuck it lies along the back, at most this steep (sine of the angle)
  cloth?: number; // which piece of cloth this is a strip of; the strips are side by side
  ring?: boolean; // that cloth goes all the way round
  // spin, snap, bob:
  axis?: P3;
  rate?: number; // spin: turns per second; snap: degrees it opens
}

/** What the skier is doing, 0 … 1 each unless noted. */
export interface RigState {
  dt: number;
  t: number; // seconds
  tuck: number;
  brake: number;
  left: number;
  right: number;
  air: number;
  crash: number;
  speed: number;
  turnRate: number; // radians/s, + = turning left
  climb: number; // m/s up
  vel: THREE.Vector3; // how the skier moves through the world (m/s)
  acc: THREE.Vector3; // … and speeds up (m/s²)
  at: THREE.Vector3; // where the skier is
}

const rad = THREE.MathUtils.degToRad;
const clamp = THREE.MathUtils.clamp;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

/** A value that chases a target like a weight on a spring (bounce: 1 = none, lower = more overshoot). */
class Spring {
  v = 0;
  x: number;
  private readonly stiff: number;
  private readonly bounce: number;
  constructor(x: number, stiff: number, bounce = 0.55) {
    this.x = x;
    this.stiff = stiff;
    this.bounce = bounce;
  }
  to(target: number, dt: number): number {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((target - this.x) * this.stiff * this.stiff - 2 * this.bounce * this.stiff * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

/** Where along a chain's points p is: 1.5 = halfway from the second to the third. Below 0: before the start. */
function along(p: THREE.Vector3, pts: THREE.Vector3[]): number {
  let best = Infinity, u = 0;
  const ab = new THREE.Vector3(), ap = new THREE.Vector3();
  for (let k = 0; k < pts.length - 1; k++) {
    ab.subVectors(pts[k + 1], pts[k]);
    const f = ap.subVectors(p, pts[k]).dot(ab) / ab.lengthSq();
    const g = clamp(f, 0, 1);
    const d = ap.addScaledVector(ab, -g).lengthSq();
    if (d < best) {
      best = d;
      u = k + (k === 0 && f < 0 ? f : k === pts.length - 2 ? Math.max(f, 0) : g);
    }
  }
  return u;
}

/** One simulated joint: its far end, seen from the skier (not turning with them). */
interface Bob { bone: THREE.Bone; d: THREE.Vector3; len: number; tip: THREE.Vector3; v: THREE.Vector3; off: THREE.Vector3; mix: THREE.Vector3; mixV: THREE.Vector3 }
/** q, head: where the last joint done so far points and ends; still: where it would be if nothing moved. */
interface Soft { c: Chain; from: THREE.Vector3; joints: Bob[]; out: THREE.Vector3 | null; fresh: boolean; q: THREE.Quaternion; head: THREE.Vector3; still: THREE.Vector3 }

interface Wing { side: number; S: THREE.Bone; E: THREE.Bone; W: THREE.Bone; rest: [number, number]; up: Spring; fore: Spring; fan: Spring; yaw: Spring; pitch: Spring }
interface Moving { c: Chain; joints: THREE.Bone[]; rest: number; wing?: Wing } // rest: a feather's direction in the plane of the wing

/** The joints of all moving parts on one bone of the skier. */
class Rig {
  readonly skeleton: THREE.Skeleton;
  readonly bones: THREE.Bone[] = [];
  readonly first: number[] = []; // first joint of each chain
  readonly points: THREE.Vector3[][];
  readonly chains: Chain[];
  readonly wings: Wing[] = [];
  readonly moving: Moving[] = [];
  private readonly soft: Soft[] = [];
  private readonly lid = new Spring(0, 34, 0.18);
  readonly anchor = new THREE.Group();
  private readonly inverses: THREE.Matrix4[] = [];
  private readonly lift = new Spring(0, 9, 0.5); // tail and crest: up and down …
  private readonly sway = new Spring(0, 8, 0.4); // … and side to side
  private readonly q = new THREE.Quaternion();
  private beat = 0; // where in a wing stroke
  private wasAir = false;
  private flare = 0; // just landed: the wings catch you

  constructor(parent: THREE.Object3D, like: THREE.Mesh, chains: Chain[]) {
    this.chains = chains;
    this.anchor.position.copy(like.position);
    this.anchor.quaternion.copy(like.quaternion);
    this.anchor.scale.copy(like.scale);
    parent.add(this.anchor);
    this.points = chains.map((c) => c.pts.map((p) => new THREE.Vector3(...p)));
    const root = this.bone(null, new THREE.Vector3(), new THREE.Vector3());
    const wing = (side: number) => this.wings.find((w) => w.side === side);
    chains.forEach((c, k) => {
      const p = this.points[k];
      this.first.push(this.bones.length);
      if (c.role === 'arm') {
        const S = this.bone(root, p[0], new THREE.Vector3()), E = this.bone(S, p[1], p[0]), W = this.bone(E, p[2], p[1]);
        const ang = (a: THREE.Vector3, b: THREE.Vector3) => THREE.MathUtils.radToDeg(Math.atan2(b.y - a.y, (b.x - a.x) * c.side));
        const P = WINGS.stand;
        this.wings.push({
          side: c.side, S, E, W, rest: [ang(p[0], p[1]), ang(p[1], p[2])],
          up: new Spring(P.up, WINGS.snap), fore: new Spring(P.fore, WINGS.snap * 0.82, 0.5), fan: new Spring(P.fan, WINGS.snap * 0.75, 0.6),
          yaw: new Spring(P.back, WINGS.snap * 0.8), pitch: new Spring(P.lift, WINGS.snap * 0.8),
        });
        return;
      }
      const w = c.role === 'feather' ? wing(c.side) : undefined;
      const from = !w ? root : c.on === 'hand' ? w.W : c.on === 'fore' ? w.E : w.S;
      const joints: THREE.Bone[] = [];
      for (let j = 0; j < p.length - 1; j++) joints.push(this.bone(j ? joints[j - 1] : from, p[j], j ? p[j - 1] : this.at(from)));
      if (c.role === 'soft') {
        this.soft.push({
          c, from: p[0], fresh: true, q: new THREE.Quaternion(), head: new THREE.Vector3(), still: new THREE.Vector3(), out: c.out ? new THREE.Vector3(...c.out).normalize() : null,
          joints: joints.map((bone, j) => {
            const d = new THREE.Vector3().subVectors(p[j + 1], p[j]);
            const len = d.length();
            return { bone, d: d.normalize(), len, tip: new THREE.Vector3(), v: new THREE.Vector3(), off: new THREE.Vector3(), mix: new THREE.Vector3(), mixV: new THREE.Vector3() };
          }),
        });
        return;
      }
      const tip = p[p.length - 1];
      this.moving.push({ c, joints, wing: w, rest: THREE.MathUtils.radToDeg(Math.atan2(tip.y - p[0].y, (tip.x - p[0].x) * (c.side || 1))) });
    });
    this.skeleton = new THREE.Skeleton(this.bones, this.inverses);
  }

  private readonly where = new Map<THREE.Bone, THREE.Vector3>();
  private at(b: THREE.Bone): THREE.Vector3 {
    return this.where.get(b)!;
  }
  private bone(parent: THREE.Bone | null, p: THREE.Vector3, parentAt: THREE.Vector3): THREE.Bone {
    const b = new THREE.Bone();
    b.position.subVectors(p, parentAt);
    (parent ?? this.anchor).add(b);
    this.where.set(b, p.clone());
    this.bones.push(b);
    this.inverses.push(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    return b;
  }

  /** Which joints pull each vertex, and how hard. */
  skin(geo: THREE.BufferGeometry): THREE.BufferGeometry {
    const g = geo.clone();
    const pos = g.getAttribute('position'), lick = g.getAttribute('_lick');
    const idx = new Uint16Array(pos.count * 4), wt = new Float32Array(pos.count * 4);
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const at = lick.getX(i) - 1; // which chain; between two (cloth) = a bit of both
      wt[i * 4] = 1;
      if (at < -0.5) continue; // stays with the body
      const k0 = Math.floor(at + 1e-3), mix = clamp(at - k0, 0, 1);
      p.fromBufferAttribute(pos, i);
      for (let side = 0; side < (mix > 0.01 ? 2 : 1); side++) {
        const k = k0 + side, share = mix > 0.01 ? (side ? mix : 1 - mix) : 1;
        const pts = this.points[k], u = along(p, pts);
        const soft = this.chains[k].role === 'arm' ? 0.5 : 1; // the bend at a joint: elbows are tighter than feathers
        const joints = this.chains[k].role === 'arm' ? 3 : pts.length - 1;
        let j = 0;
        for (let n = 1; n < joints; n++) j += clamp((u - n) / soft + 0.5, 0, 1);
        const a = Math.min(Math.max(0, joints - 2), Math.floor(j));
        const o = i * 4 + side * 2;
        idx[o] = this.first[k] + a;
        wt[o] = (1 - (j - a)) * share;
        idx[o + 1] = this.first[k] + Math.min(joints - 1, a + 1);
        wt[o + 1] = (j - a) * share;
        if (u < 0 && side === 0 && mix <= 0.01 && this.chains[k].role === 'soft') { // what's before the first joint stays put (the base of a hat)
          wt[o] = 1 - Math.min(1, -u * 3);
          idx[o + 2] = 0;
          wt[o + 2] = 1 - wt[o];
        }
      }
    }
    g.deleteAttribute('_lick');
    g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(wt, 4));
    return g;
  }

  update(s: RigState): void {
    const { dt, t } = s;
    const air = s.air * (1 - s.crash);
    if (this.wings.length) this.flap(s, air);
    if (this.soft.length) this.hang(s);
    const lift = this.lift.to(s.speed * 24 * (1 - s.tuck) - 46 * s.tuck * (1 - air) - clamp(s.climb, -12, 12) * 3.2 * air, dt);
    const sway = this.sway.to(clamp(-s.turnRate * 16, -38, 38), dt);
    for (const m of this.moving) {
      const { c } = m;
      if (c.role === 'feather') this.feather(m, s, air);
      else if (c.role === 'spin') m.joints[0].quaternion.setFromAxisAngle(this.dirAt.set(...c.axis!).normalize(), t * (c.rate ?? 0.3) * Math.PI * 2 * (1 + s.speed));
      else if (c.role === 'bob') {
        // Rattles with speed, jumps when you land.
        const y = this.lid.to(clamp(-s.climb * 0.004 * air, 0, 0.05) + Math.abs(Math.sin(t * 23)) * 0.012 * s.speed, dt);
        m.joints[0].position.copy(this.points[this.chains.indexOf(c)][0]);
        m.joints[0].position.y += Math.max(0, y);
        m.joints[0].rotation.z = Math.sin(t * 19) * 0.05 * s.speed + Math.max(0, y) * 2;
      } else if (c.role === 'snap') {
        // Snip-snip every now and then, wide open while braking.
        const beat = (t * 0.55 + c.i * 0.37 + (c.side > 0 ? 0.5 : 0)) % 1;
        const snip = beat < 0.3 ? Math.abs(Math.sin((beat / 0.3) * Math.PI * 2)) : 0;
        m.joints[0].quaternion.setFromAxisAngle(this.dirAt.set(...c.axis!).normalize(), rad((c.rate ?? 20) * Math.max(snip, s.brake, air * 0.8)));
      }
      else {
        // Flames: a wave that runs out to the tip, streaming back with speed.
        const wild = c.role === 'ski' ? 9 : c.role === 'crest' ? 7 : 8;
        const rate = c.role === 'tail' ? 7 : 10;
        const back = c.role === 'tail' ? lift : c.role === 'crest' ? -s.speed * 17 - lift * 0.3 : -s.speed * 9;
        m.joints.forEach((b, j) => {
          const wave = (f: number, o: number) => Math.sin(t * rate * f - j * 1.25 + c.i * 1.9 + c.side * 0.7 + o) * wild * (0.55 + 0.45 * j) * (0.7 + 0.5 * s.speed);
          b.rotation.set(rad((back * (j ? 0.35 : 0.65)) + wave(1, 0) * 0.6), rad(c.role === 'tail' ? sway * 0.4 : 0), rad((c.role === 'ski' ? 0.2 : 0.42) * sway + wave(0.83, 1.1)));
        });
        const flicker = 1 + 0.09 * Math.sin(t * 17 + c.i * 2.3) + 0.06 * Math.sin(t * 29 + c.i);
        m.joints[0].scale.setScalar(flicker * (c.role === 'ski' ? 0.72 + 0.55 * s.speed : c.role === 'crest' ? 0.94 + 0.16 * s.speed : 1));
      }
    }
  }

  private readonly aPos = new THREE.Vector3();
  private readonly aQuat = new THREE.Quaternion();
  private readonly aScale = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly dirAt = new THREE.Vector3();
  private readonly force = new THREE.Vector3();
  private readonly air = new THREE.Vector3();
  private readonly across = new THREE.Vector3();
  private readonly outW = new THREE.Vector3();

  /** Cloth, hair and other loose things: every joint is a weight on a short string that gravity, wind
   * and the skier's own movement pull on, and that springs back towards its modelled shape. */
  private hang(s: RigState): void {
    const K = CLOTH;
    this.anchor.updateWorldMatrix(true, false);
    this.anchor.matrixWorld.decompose(this.aPos, this.aQuat, this.aScale);
    this.aPos.sub(s.at);
    const scale = this.aScale.y;
    const n = clamp(Math.ceil(s.dt / 0.0085), 1, 12), h = s.dt / n;
    // The wind is what you ski through, plus a light breeze.
    const t = s.t;
    const breeze = K.breeze * (0.6 + 0.4 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1));
    this.air.copy(s.vel).clampLength(0, K.topWind).multiplyScalar(-1);
    this.air.x += breeze;
    this.air.z += breeze * 0.4;
    const gale = this.air.length();
    this.across.crossVectors(this.air, Y).normalize();
    for (let from = 0, to = 0; from < this.soft.length; from = to) {
      // Strips next to each other in one piece of cloth go down together, joint by joint.
      const cloth = this.soft[from].c.cloth;
      to = from + 1;
      while (cloth && to < this.soft.length && this.soft[to].c.cloth === cloth) to++;
      for (let k = from; k < to; k++) {
        const f = this.soft[k];
        f.q.copy(this.aQuat);
        f.head.copy(f.from).multiply(this.aScale).applyQuaternion(this.aQuat).add(this.aPos);
        f.still.copy(f.head);
      }
      for (let j = 0; j < this.soft[from].joints.length; j++) {
        for (let k = from; k < to; k++) this.swing(this.soft[k], j, s, n, h, gale);
        if (to - from > 1) this.weave(from, to, j);
        for (let k = from; k < to; k++) this.bend(this.soft[k], j, scale, s.tuck);
      }
      for (let k = from; k < to; k++) this.soft[k].fresh = false;
    }
  }

  private swing(f: Soft, j: number, s: RigState, n: number, h: number, gale: number): void {
    const K = CLOTH, { c } = f, b = f.joints[j];
    const k = (c.stiff ?? 4) ** 2, drag = Math.exp(-(c.drag ?? 4) * h), len = b.len * this.aScale.y;
    this.goal.copy(f.head).addScaledVector(this.dirAt.copy(b.d).applyQuaternion(f.q), len);
    f.still.addScaledVector(this.dirAt.copy(b.d).applyQuaternion(this.aQuat), len);
    if (f.fresh) {
      b.tip.copy(this.goal);
      b.v.set(0, 0, 0);
    }
    // Gusts run along it towards the free end, so it ripples.
    const at = s.t * (6 + gale * 0.28) - j * 1.15 + c.i * (c.cloth ? 0.4 : 0.8) + c.side * 1.3;
    const g1 = Math.sin(at), g2 = Math.sin(at * 0.73 + 2) * 0.7 + Math.sin(at * 1.9) * 0.3, g3 = Math.sin(at * 1.31 + 4);
    const w = (c.wind ?? 1) * K.wind * (1 + (K.tuckWind - 1) * s.tuck);
    this.force.copy(this.air).multiplyScalar(w * (1 + 0.3 * g1))
      .addScaledVector(this.across, w * gale * K.ripple * g2).addScaledVector(Y, w * gale * K.ripple * g3 - K.gravity * (c.heavy ?? 1))
      .addScaledVector(s.acc, -K.inertia);
    for (let i = 0; i < n; i++) {
      b.v.addScaledVector(this.force, h).addScaledVector(this.s1.subVectors(this.goal, b.tip), k * h).multiplyScalar(drag);
      b.tip.addScaledVector(b.v, h);
    }
  }

  /** Neighbouring strips share how far they've swung, so the cloth stays one sheet and never crumples. */
  private weave(from: number, to: number, j: number): void {
    const last = to - 1, ring = !!this.soft[from].c.ring;
    for (let k = from; k < to; k++) {
      const b = this.soft[k].joints[j];
      b.off.subVectors(b.tip, this.soft[k].still);
    }
    for (let pass = 0; pass < CLOTH.weave; pass++) {
      for (let k = from; k < to; k++) {
        const prev = this.soft[k > from ? k - 1 : ring ? last - 1 : k].joints[j], next = this.soft[k < last ? k + 1 : ring ? from + 1 : k].joints[j];
        const b = this.soft[k].joints[j];
        b.mix.copy(b.off).multiplyScalar(0.4).addScaledVector(prev.off, 0.3).addScaledVector(next.off, 0.3);
        b.mixV.copy(b.v).multiplyScalar(0.4).addScaledVector(prev.v, 0.3).addScaledVector(next.v, 0.3);
      }
      for (let k = from; k < to; k++) {
        const b = this.soft[k].joints[j];
        b.off.copy(b.mix);
        b.v.copy(b.mixV);
      }
    }
    for (let k = from; k < to; k++) {
      const b = this.soft[k].joints[j];
      b.tip.addVectors(this.soft[k].still, b.off);
    }
  }

  private bend(f: Soft, j: number, scale: number, tuck: number): void {
    const { c } = f, b = f.joints[j], cosLimit = Math.cos(rad(c.limit ?? 110));
    const rest = this.dirAt.copy(b.d).applyQuaternion(f.q);
    const d = this.s1.subVectors(b.tip, f.head).normalize();
    const cos = d.dot(rest);
    if (cos < cosLimit) { // turned as far as it goes
      const sideways = this.s2.copy(d).addScaledVector(rest, -cos).normalize();
      d.copy(rest).multiplyScalar(cosLimit).addScaledVector(sideways, Math.sqrt(1 - cosLimit * cosLimit));
    }
    if (f.out) { // never into the body
      this.outW.copy(f.out).applyQuaternion(this.aQuat);
      const least = this.s2.copy(b.d).applyQuaternion(this.aQuat).dot(this.outW) - 0.04;
      const got = d.dot(this.outW);
      if (got < least) d.addScaledVector(this.outW, least - got).normalize();
    }
    if (c.over !== undefined) {
      const floor = -1 + (1 - c.over) * tuck;
      if (d.y < floor) d.addScaledVector(this.outW.set(0, 0, -1).applyQuaternion(this.aQuat), tuck).normalize();
      if (d.y < floor) {
        const flat = Math.sqrt((1 - floor * floor) / Math.max(1e-6, d.x * d.x + d.z * d.z));
        d.set(d.x * flat, floor, d.z * flat);
      }
    }
    b.tip.copy(f.head).addScaledVector(d, b.len * scale);
    b.v.addScaledVector(d, -b.v.dot(d)); // it can't stretch
    const local = this.s2.copy(d).applyQuaternion(this.q.copy(f.q).invert());
    b.bone.quaternion.setFromUnitVectors(b.d, local);
    f.q.multiply(b.bone.quaternion);
    f.head.copy(b.tip);
  }
  private readonly s1 = new THREE.Vector3();
  private readonly s2 = new THREE.Vector3();

  /** The skier is somewhere else now: start hanging straight again. */
  settle(): void {
    for (const f of this.soft) f.fresh = true;
  }

  private flap(s: RigState, air: number): void {
    const { dt, t } = s;
    const P = WINGS;
    const inAir = air > 0.15;
    if (inAir && !this.wasAir) this.beat = 0; // every jump starts with the wings thrown up, then a hard stroke down
    if (!inAir && this.wasAir) this.flare = 1;
    this.wasAir = inAir;
    this.flare = Math.max(0, this.flare - dt / P.landFlare);
    if (inAir) this.beat += dt * P.flapRate * Math.PI * 2;
    const beat = this.beat + 0.4 * Math.sin(this.beat); // quick down, slower up
    const standing = 1 - Math.min(1, s.speed * 5);
    for (const w of this.wings) {
      const pose = { ...P.ski };
      const blend = (q: typeof P.ski, k: number) => {
        for (const n of ['up', 'fore', 'fan', 'dir', 'spread', 'back', 'lift'] as const) pose[n] += (q[n] - pose[n]) * k;
      };
      blend(P.stand, standing);
      blend(P.tuck, s.tuck);
      // Leaning on the outside wing in a turn: it opens, the inner one tucks in.
      const outer = w.side > 0 ? s.right : s.left, inner = w.side > 0 ? s.left : s.right;
      const turn = (1 - s.tuck * 0.65) * (1 - air);
      pose.up += (P.turnOpen * outer - P.turnOpen * 0.5 * inner) * turn;
      pose.fore += P.turnOpen * 2 * outer * turn;
      pose.fan = clamp(pose.fan - 0.5 * outer * turn, 0, 1);
      blend(P.brake, Math.max(s.brake, this.flare * 0.8 * (1 - s.tuck * 0.5)));
      if (standing > 0) pose.up += Math.sin(t * 1.7) * 4 * standing;
      if (inAir || air > 0.01) {
        const a = Math.min(1, air * 2.5);
        blend(P.air, a);
        pose.up += Math.cos(beat) * P.flapUp * a;
        pose.fore += Math.cos(beat - 0.75) * P.flapUp * 1.05 * a; // the hand follows the arm
        pose.fan += Math.max(0, -Math.sin(beat - 0.3)) * 0.38 * a; // half closed on the way up
        pose.back += Math.sin(beat) * 15 * a;
      }
      blend(P.crash, s.crash);
      const up = w.up.to(pose.up, dt), fore = w.fore.to(pose.fore, dt);
      w.fan.to(pose.fan, dt);
      const dUp = up - w.rest[0], dFore = fore - w.rest[1];
      w.S.quaternion.setFromAxisAngle(Y, rad(w.yaw.to(pose.back, dt)) * w.side)
        .multiply(this.q.setFromAxisAngle(X, rad(w.pitch.to(pose.lift, dt))))
        .multiply(this.q.setFromAxisAngle(Z, rad(dUp) * w.side));
      w.E.quaternion.setFromAxisAngle(Z, rad(dFore - dUp) * w.side);
      this.dir = pose.dir;
      this.spread = pose.spread;
    }
  }
  private dir = -80;
  private spread = 4;

  private feather(m: Moving, s: RigState, air: number): void {
    const w = m.wing!, { c } = m, t = s.t;
    const turned = c.on === 'upper' ? w.up.x - w.rest[0] : w.fore.x - w.rest[1]; // how far the arm it sits on has turned
    const shut = this.dir + (4.5 - c.i) * this.spread; // where it points with the wing closed
    const own = (shut - m.rest - turned) * clamp(w.fan.x, -0.15, 1.1);
    // Air resistance bends the tips against the stroke, and they shiver in the wind.
    const drag = clamp(-(c.on === 'upper' ? w.up.v : w.fore.v * 0.7 + w.up.v * 0.3) * WINGS.drag, -24, 24);
    const shiver = WINGS.shiver * (0.25 + s.speed) * (1 - air * 0.5);
    m.joints.forEach((b, j) => {
      const wave = Math.sin(t * (11 + 13 * s.tuck) - j * 1.1 - c.i * 0.75 + c.side) * shiver * (j + 1) * 0.5;
      const z = (j ? 0 : own) + drag * (j ? 0.75 : 0.35) + wave;
      b.rotation.set(0, rad(Math.cos(t * 9 - j - c.i * 0.9) * shiver * 0.8 * (j + 1)) * c.side, rad(z) * c.side);
    });
  }

  /** Where the tip of a wing feather is in the world. */
  tip(side: number, i: number, out: THREE.Vector3): THREE.Vector3 | null {
    const m = this.moving.find((x) => x.c.role === 'feather' && x.c.side === side && x.c.i === i);
    if (!m) return null;
    const p = this.points[this.chains.indexOf(m.c)];
    return m.joints[2].localToWorld(out.subVectors(p[3], p[2]));
  }

  dispose(): void {
    this.anchor.removeFromParent();
    this.skeleton.dispose();
  }
}

interface Spark { p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; size: number; hot: boolean }

/** Everything that moves by itself on one skier. */
export class FlameRigs {
  private readonly rigs = new Map<string, { cat: string; rig: Rig }>(); // by item category and bone
  private sparks: THREE.InstancedMesh | null = null;
  private readonly bits: Spark[] = [];
  private readonly hot = new THREE.Color(0xffe04a);
  private readonly warm = new THREE.Color(0xff7a1a);
  private owed = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly scene: THREE.Scene | null;

  /** scene: where wing sparks fly (null = no sparks). */
  constructor(scene: THREE.Scene | null) {
    this.scene = scene;
  }

  /** The part mesh `m` ready to move on `bone`, or null if it has no moving parts. */
  mesh(cat: string, m: THREE.Mesh, bone: THREE.Object3D): THREE.SkinnedMesh | null {
    if (typeof m.userData.chains !== 'string' || !m.geometry.hasAttribute('_lick')) return null;
    const key = `${cat}/${bone.name}`;
    let r = this.rigs.get(key);
    if (!r) {
      let chains = JSON.parse(m.userData.chains) as Chain[];
      // Pieces made by mirroring the left one carry the left one's chains.
      if (bone.name.endsWith('_R')) chains = chains.map((c) => ({ ...c, side: -c.side, pts: c.pts.map(([x, y, z]) => [-x, y, z]), out: c.out && [-c.out[0], c.out[1], c.out[2]], axis: c.axis && [c.axis[0], -c.axis[1], -c.axis[2]] }));
      r = { cat, rig: new Rig(bone, m, chains) };
      this.rigs.set(key, r);
    }
    const out = new THREE.SkinnedMesh(r.rig.skin(m.geometry), m.material);
    out.bind(r.rig.skeleton, new THREE.Matrix4());
    out.frustumCulled = false;
    return out;
  }

  /** The wing sparks' colours (null = fire). */
  setSparks(colours: [number, number] | null): void {
    const [hot, warm] = colours ?? SPARKS;
    this.hot.setHex(hot);
    this.warm.setHex(warm);
  }

  /** The skier was put somewhere else. */
  settle(): void {
    for (const { rig } of this.rigs.values()) rig.settle();
  }

  /** The item in this category comes off. */
  drop(cat: string): void {
    for (const [k, r] of this.rigs) if (r.cat === cat) {
      r.rig.dispose();
      this.rigs.delete(k);
    }
    if (cat === 'jacket' && this.sparks) {
      this.bits.length = 0;
      this.sparks.count = 0;
    }
  }

  update(s: RigState): void {
    for (const { rig } of this.rigs.values()) rig.update(s);
    const wings = this.scene && [...this.rigs.values()].find((r) => r.rig.wings.length)?.rig;
    if (wings) this.fly(wings, s);
  }

  /** Sparks off the wing tips: a burst with every stroke, streaks in a fast tuck, a few while standing. */
  private fly(rig: Rig, s: RigState): void {
    const K = WINGS;
    if (!this.sparks) {
      this.sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xffffff }), K.maxSparks);
      this.sparks.frustumCulled = false;
      this.sparks.setColorAt(0, new THREE.Color());
      this.scene!.add(this.sparks);
    }
    const pace = s.crash > 0.5 ? 0 : Math.max(s.air * K.sparksAir, s.tuck * s.speed * K.sparksTuck, s.brake * K.sparksAir * 0.6, K.sparksStanding);
    this.owed = Math.min(6, this.owed + pace * s.dt);
    while (this.owed >= 1) {
      this.owed -= 1;
      const p = rig.tip(Math.random() < 0.5 ? 1 : -1, Math.floor(Math.random() * 5), new THREE.Vector3());
      if (p && this.bits.length < K.maxSparks) this.bits.push({
        p, v: new THREE.Vector3(Math.random() - 0.5, 0.5 + Math.random() * 1.1, Math.random() - 0.5), age: 0,
        life: 0.35 + Math.random() * 0.5, size: 0.018 + Math.random() * 0.022, hot: Math.random() < 0.5,
      });
    }
    let n = 0;
    for (const b of this.bits) {
      b.age += s.dt;
      if (b.age >= b.life) continue;
      b.p.addScaledVector(b.v, s.dt);
      this.bits[n] = b;
      this.m.compose(b.p, this.q, this.s.setScalar(b.size * (1 - (b.age / b.life) ** 2)));
      this.sparks.setMatrixAt(n, this.m);
      this.sparks.setColorAt(n++, b.hot ? this.hot : this.warm);
    }
    this.bits.length = n;
    this.sparks.count = n;
    this.sparks.instanceMatrix.needsUpdate = true;
    this.sparks.instanceColor!.needsUpdate = true;
  }
}
const SPARKS: [number, number] = [0xffe04a, 0xff7a1a]; // hot, warm
