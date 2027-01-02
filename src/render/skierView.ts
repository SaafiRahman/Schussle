// The skier: the Blender-built "Classic" pill skier (art/skier, exported to
// public/models/skier/skidle_rig.glb). Every part hangs rigidly off one of 12 bones, so
// cosmetics are just other parts on the same bones. The file carries one-frame poses (Ski,
// Tuck, Tuck_L/R, Brake, Carve_L/R, Air, Crash; L/R = the skier's left/right); each frame we blend
// between them from the skiing state. Materials are swapped for our toon look + outline. Render-only.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { AIR, CRASH, CRASH_LOOK, EMOTE, GHOST, JETS, SIM, SKIER_LIFE, SKIER_POSE, VISUAL } from '../config.ts';
import type { SkierState } from '../sim/skier.ts';
import { animNow } from './clock.ts';
import { EmoteRig, type EmoteState } from './emotes.ts';
import { FlameRigs } from './flameRig.ts';
import { LOOK, outlineGeometry, outlineMaterial, toon } from './look.ts';
import { burning, burningColours, isTrim, markBand, plainColour, setFinish, snowCover, type FinishTint, type LookId } from './finishes.ts';
import { GEAR_CATEGORIES, phoenixColours, takesFinish, type Loadout } from '../cosmetics.ts';

const MODEL_URL = `${import.meta.env.BASE_URL}models/skier/skidle_rig.glb`;
const partUrl = (cat: string, item: string) => `${import.meta.env.BASE_URL}models/skier/${cat}.${item}.glb`;
const partFiles = new Map<string, Promise<THREE.Object3D>>(); // part file → its scene (shared by every skier)
/**
 * Small fixes to part models that don't sit right (by the start of the part's name; three.js drops
 * the dots). offset (m, in the bone's space) moves every piece of the item; scale resizes the named piece.
 */
const PART_FIX: { prefix: string; offset: [number, number, number]; scale?: { piece: string; s: [number, number, number] } }[] = [];
/** Apply PART_FIX to a part mesh (positioned in its bone's space). */
export function fixPart(m: THREE.Object3D): void {
  for (const f of PART_FIX) {
    if (!m.name.startsWith(f.prefix)) continue;
    m.position.x += f.offset[0];
    m.position.y += f.offset[1];
    m.position.z += f.offset[2];
    if (f.scale && m.name === f.scale.piece) m.scale.multiply(new THREE.Vector3(...f.scale.s));
  }
}

/** The skier model, loaded once and copied for every skier (shared geometry: the overlay video has
 * 750+ skiers, 2026-12-21; each loading its own copy stalled the page). */
let baseModel: Promise<GLTF> | null = null;
const loadModel = (): Promise<GLTF> => (baseModel ??= new GLTFLoader().loadAsync(MODEL_URL));
/** Outlines per geometry, shared by every skier wearing it. */
const outlines = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const outlineOf = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  let o = outlines.get(g);
  if (!o) outlines.set(g, (o = outlineGeometry(g)));
  return o;
};

/** A cosmetic part file (helmet.viking.glb …), loaded once. */
export function loadPart(cat: string, item: string): Promise<THREE.Object3D> {
  const url = partUrl(cat, item);
  let p = partFiles.get(url);
  if (!p) {
    p = new GLTFLoader().loadAsync(url).then((g) => g.scene);
    partFiles.set(url, p);
  }
  return p;
}
const POSES = ['Ski', 'Tuck', 'Tuck_L', 'Tuck_R', 'Brake', 'Carve_L', 'Carve_R', 'Air', 'Crash'] as const;
type PoseName = (typeof POSES)[number];
type BonePose = { p: THREE.Vector3; q: THREE.Quaternion };
type Pose = Map<string, BonePose>;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let views = 0; // skiers made so far
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const LEFT = new THREE.Vector3(1, 0, 0); // the skier's left (body space)
const BANK_SIGN = 1; // flips the bank direction if the model's forward axis is reversed
const AIR_LIFT = 0.55; // the Air pose was authored lifted off the snow; the sim already does that

/**
 * Lying in the snow after a crash: flat on your belly, arms thrown out ahead, knees bent and the
 * ski tips resting on the snow behind. Where each bone points: [along the bone, its front], in the
 * model's space (+z ahead, +y up, +x the skier's left). Right-side bones mirror the left.
 */
const BELLY: Record<string, [[number, number, number], [number, number, number]]> = {
  pelvis: [[0, 0.05, 1], [0, -1, 0.05]],
  neck: [[0, 0.34, 1], [0, -1, 0.34]],
  shoulder_L: [[0.75, -0.1, 0.65], [0, 1, 0]],
  elbow_L: [[0.3, -0.12, 0.95], [0, 1, 0]],
  hand_L: [[1, -0.06, 0.12], [0, 1, 0]],
  hip_L: [[0.2, -0.03, -1], [0, 1, 0]],
  knee_L: [[0.1, 0.75, -0.7], [0, 0.7, 0.75]],
  ankle_L: [[0.16, -0.5, -0.86], [0, -0.86, 0.5]],
  knee_R: [[-0.16, 0.95, -0.4], [0, 0.4, 0.95]],
  ankle_R: [[-0.3, -0.3, -0.95], [0, -0.95, 0.3]],
};

/** A material's own colour (the classic pole shafts take theirs from the config). */
export const modelled = (m: THREE.MeshStandardMaterial): number => (m.name === 'pole_shaft' ? SKIER_POSE.poleShaftColor : m.color.getHex());

/** Where a crash is at, for drawing. */
export interface Crash {
  t: number; // seconds since the hit
  up: boolean; // getting back up (you have control again)
  upT: number; // … how far, 0 … 1
  heading: number; // where you were pointing
  dx: number; // which way you were thrown (world)
  dz: number;
  drop?: number; // how high up you were hit (m): you're drawn falling from there
}

/** Hit in the air: how far above the snow to draw them, falling (the sim has them on it at once). */
export function crashFall(c: Crash | null): number {
  if (!c?.drop || c.up) return 0;
  const k = c.t / Math.min(CRASH_LOOK.dropMax, Math.sqrt((2 * c.drop) / AIR.gravity));
  return k >= 1 ? 0 : c.drop * (1 - k * k) * Math.min(1, c.t * SIM.tickRate); // (during the tick of the hit they're still being moved down)
}

/** The crash to draw for a sim state, `a` of the way to the next tick (null = none). */
export function crashOf(s: SkierState, a: number): Crash | null {
  if (s.crashTick < 0 || s.falling > 0) return null;
  const t = Math.max(0, (s.tick - s.crashTick - 1 + a) / SIM.tickRate);
  const upT = (t - CRASH.tumbleTime) / CRASH_LOOK.upTime;
  if (upT >= 1) return null;
  return { t, up: s.tumble === 0, upT: Math.max(0, upT), heading: s.crashHeading, dx: s.crashX, dz: s.crashZ, drop: s.crashDrop };
}

export class SkierView {
  emote: EmoteState | null = null; // what they're doing instead of skiing (set before each update)
  private emoteWeight = 0;
  private lastEmote: EmoteState | null = null; // … still easing out of
  private emoteRig: EmoteRig | null = null;
  readonly root = new THREE.Group(); // on the snow, yawed to the heading
  private readonly spin = new THREE.Group(); // leaning into turns, and thrown over in a crash
  private stars: THREE.Group | null = null; // dizzy stars, made at the first crash
  private readonly shadow: THREE.Mesh;
  private bones: THREE.Object3D[] = [];
  private poses = new Map<PoseName, Pose>();
  /** Part materials by name (jacket, helmet, ski_L…), for recolouring cosmetics later. */
  readonly materials = new Map<string, THREE.MeshToonMaterial>();
  private readonly original = new Map<string, number>(); // modelled colour of each material
  private readonly parts = new Map<string, THREE.Mesh[]>(); // worn part meshes by category (helmet …)
  private readonly wearing = new Map<string, string>(); // category → item worn
  private loadout: Loadout | null = null; // wanted outfit (applied once the model has loaded)
  private ready = false;
  private modelIn!: () => void;
  private readonly model = new Promise<void>((r) => (this.modelIn = r));
  private readonly swaps = new Set<Promise<void>>(); // parts on their way
  // Eased blend weights.
  private w = { tuck: 0, brake: 0, left: 0, right: 0, air: 0, crash: 0, bank: 0 };
  private last = animNow();
  // Life on top of the poses (SKIER_LIFE in config.ts).
  /** 0 … 1: how far into the start crouch (the 3-2-1; main.ts sets it). */
  ready01 = 0;
  /** No idling (still pictures). */
  still = false;
  private crouch = 0; // ready01, eased
  private squat = 0; // + = pressed down by a landing, − = stretched tall; a spring
  private squatV = 0;
  private bankV = 0;
  private airTime = 0;
  private pushT = -1; // seconds into pushing off (−1 = not)
  private wasSpeed = 0;
  private lookYaw = 0; // where the head turns to (radians, + = left)
  private idle = 0; // 0 … 1: standing around
  private readonly phase = (views = (views + 1) % 64) * 1.7; // so a crowd doesn't breathe in step
  private handL: THREE.Object3D | null = null;
  private handR: THREE.Object3D | null = null;
  private shoulderL: THREE.Object3D | null = null;
  private shoulderR: THREE.Object3D | null = null;
  private readonly axis = new THREE.Vector3();
  private readonly axis2 = new THREE.Vector3();
  private neck: THREE.Object3D | null = null;
  private pelvis: THREE.Object3D | null = null;
  private knees: THREE.Object3D[] = [];
  private readonly flames: FlameRigs; // wings, feathers and flames that move by themselves
  private lastHeading = 0;
  private readonly lastAt = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly acc = new THREE.Vector3();
  private readonly newVel = new THREE.Vector3();
  private kick = 0; // crash: how far the shins whip up as you hit the snow (radians)
  private readonly tq1 = new THREE.Quaternion();
  private readonly tq2 = new THREE.Quaternion();
  private readonly tq3 = new THREE.Quaternion();
  private readonly tq4 = new THREE.Quaternion();
  private readonly tq5 = new THREE.Quaternion();

  private readonly ghost: boolean;
  private solid = true;
  /** How much snow is sticking to you, 0 … 1 (only with `snowy`). */
  readonly snowOn = { value: 0 };
  private readonly snowy: boolean;
  private readonly lite: boolean; // solid, but no outline and casts no shadow (a big crowd in the overlay video)
  private readonly height: ((x: number, z: number) => number) | null;
  private pitch = 0; // tilt to the slope under the skis (radians, eased)
  private roll = 0;
  private ghostOpacity = 0; // ghost only: last requested opacity (applied when the model arrives)
  private tint = 0; // ghost only: how far every colour is pulled towards GHOST.color (0 … 1)
  private readonly tintColor = new THREE.Color(GHOST.color);
  private readonly finishTint: FinishTint = { colour: this.tintColor, amount: { value: 0 } };

  /** ghost: see-through, no outline or shadow (a replayed run); wears its run's outfit. */
  /** height: the snow surface, so the skis can lie along the slope instead of cutting into it. */
  /** lite: solid but cheap, no outline and no cast shadow (the overlay video's crowd, 2026-12-21). */
  constructor(scene: THREE.Scene, opts: { ghost?: boolean; lite?: boolean; snowy?: boolean; ghostColor?: number; height?: (x: number, z: number) => number } = {}) {
    this.ghost = opts.ghost ?? false;
    this.lite = opts.lite ?? false;
    this.snowy = opts.snowy ?? false;
    if (opts.ghostColor !== undefined) this.tintColor.set(opts.ghostColor);
    if (this.ghost) this.tint = 1; // all blue until it's told what the run wore
    this.flames = new FlameRigs(this.ghost ? null : scene);
    this.height = opts.height ?? null;
    this.root.rotation.order = 'YXZ'; // heading, then tilt along the skis, then across
    this.root.add(this.spin);
    this.root.scale.setScalar(SKIER_POSE.scale);
    scene.add(this.root);
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.7, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: LOOK.hemiGround, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    if (!this.ghost) scene.add(this.shadow);
    loadModel().then((gltf) => this.setup(cloneSkinned(gltf.scene), gltf.animations), (e) => {
      console.error('skier model', e);
      this.modelIn();
    });
  }

  private setup(model: THREE.Object3D, clips: THREE.AnimationClip[]): void {
    const meshes: THREE.Mesh[] = [];
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    for (const m of meshes) this.dress(m);
    this.setupBones(model, clips);
    // Parts are named category.item.piece (helmet.dome.helmet), but three.js strips the dots when
    // loading (helmetdomehelmet), so match the start of the name against the known items.
    for (const m of meshes) {
      for (const c of GEAR_CATEGORIES) {
        const item = c.items.find((i) => m.name.startsWith(c.id + i.id));
        if (!item) continue;
        if (!this.parts.has(c.id)) this.parts.set(c.id, []);
        this.parts.get(c.id)!.push(m);
        this.wearing.set(c.id, item.id);
        break;
      }
    }
    this.ready = true;
    if (this.loadout) this.wear(this.loadout);
    else this.paint();
    if (this.ghost) this.setOpacity(this.ghostOpacity); // it may have been hidden before the model loaded
    this.modelIn();
  }

  /** Resolves once the model and the parts it wears have loaded (or failed to). */
  async dressed(): Promise<void> {
    await this.model;
    while (this.swaps.size) await Promise.all(this.swaps);
  }

  /** Toon material (shared per material name, so cosmetics can recolour it), shadow, outline. */
  private dress(m: THREE.Mesh): void {
    markBand(m);
    const src = m.material as THREE.MeshStandardMaterial;
    let mat = this.materials.get(src.name);
    if (!mat) {
      // Ghost: see-through. depthWrite stays on so the ghost's own parts hide each other (no
      // inside-out look); it draws after the opaque world, over the snow.
      mat = this.ghost ? toon(0xffffff, { transparent: true, opacity: this.ghostOpacity }) : toon(0xffffff);
      mat.color.copy(src.color);
      mat.name = src.name;
      this.materials.set(src.name, mat);
      this.original.set(src.name, modelled(src));
    }
    m.material = mat;
    if (this.ghost || this.lite) return; // no shadow, no outline
    m.castShadow = true;
    if (m instanceof THREE.SkinnedMesh) {
      const line = new THREE.SkinnedMesh(outlineOf(m.geometry), outlineMaterial(LOOK.outlineThin, LOOK.outline, true));
      line.bind(m.skeleton, m.bindMatrix);
      line.frustumCulled = false;
      line.userData.outline = true;
      m.add(line);
    } else {
      const line = new THREE.Mesh(outlineOf(m.geometry), outlineMaterial(LOOK.outlineThin));
      line.userData.outline = true;
      m.add(line);
    }
  }

  /** Put on an outfit: swaps part models (loaded on demand) and paints the colours. */
  wear(loadout: Loadout): void {
    this.loadout = structuredClone(loadout);
    if (!this.ready) return;
    for (const c of GEAR_CATEGORIES) {
      if (this.wearing.get(c.id) === loadout[c.id].item) continue;
      const p: Promise<void> = this.swap(c.id, loadout[c.id].item).finally(() => this.swaps.delete(p));
      this.swaps.add(p);
    }
    this.paint();
  }

  /** Ghost only: pull every colour towards the ghost blue (1 = all blue, the look of a run
   * without a saved outfit; small = the run's own colours, still clearly a ghost). */
  setTint(t: number): void {
    this.tint = t;
    if (this.ready) this.paint();
  }

  /** Colour every material: modelled colour, the outfit's colour on top, a finish on the trim, then the ghost tint. */
  private paint(): void {
    this.cover();
    for (const [name, mat] of this.materials) mat.color.setHex(this.original.get(name) ?? 0xffffff);
    const finishes = new Map<string, { id: LookId; band: boolean }>(); // by material
    const palettes = new Map<string, number[]>(); // Phoenix fire in another colour, by material
    if (this.loadout) {
      for (const c of GEAR_CATEGORIES) {
        const { item, colour, finish } = this.loadout[c.id];
        if (colour !== null) {
          const worn = new Set([...c.materials, ...(this.parts.get(c.id) ?? []).map((m) => (m.material as THREE.Material).name)]);
          for (const name of worn) {
            const look = burning(name);
            const own = look ? burningColours(look, item, colour) : undefined;
            if (own) palettes.set(name, own);
            const plain = plainColour(name, item, colour, c.materials.includes(name));
            if (plain !== null) this.materials.get(name)?.color.setHex(plain);
          }
        }
        if (c.id === 'jacket') this.flames.setEmbers(item === 'grim' ? colour : null);
        if (c.id === 'jacket') this.flames.setSparks(item === 'kraken' ? [LOOK.finishes.abyss[1], LOOK.finishes.abyss[2]] : colour === null ? null : phoenixColours(colour).sparks);
        if (!finish || !takesFinish(c.id, item)) continue;
        const trim = (this.parts.get(c.id) ?? []).map((m) => (m.material as THREE.Material).name).filter((n) => isTrim(n, c.materials));
        for (const name of trim.length ? trim : c.materials) finishes.set(name, { id: finish, band: trim.length === 0 });
      }
    }
    for (const [name, mat] of this.materials) {
      const fire = burning(name);
      const f = finishes.get(name) ?? (fire ? { id: fire, band: false } : null);
      setFinish(mat, f?.id ?? null, f?.band, this.ghost ? this.finishTint : undefined, palettes.get(name));
      if (f && !f.band) mat.color.setHex(0xffffff); // the finish reads the plain light off it
      if (this.snowy && !fire) snowCover(mat, this.snowOn);
    }
    this.finishTint.amount.value = this.tint;
    if (this.ghost && this.tint > 0) for (const mat of this.materials.values()) mat.color.lerp(this.tintColor, this.tint);
  }

  /** How many ghosts circle this skier, if they wear the Grim jacket. */
  setSouls(n: number): void {
    this.flames.souls = n;
  }

  /** A helmet that's closed all round hides your goggles and hair. */
  private cover(): void {
    const helmet = GEAR_CATEGORIES.find((c) => c.id === 'helmet')!.items.find((i) => i.id === this.wearing.get('helmet'));
    for (const m of this.parts.get('goggles') ?? []) m.visible = !helmet?.covers;
    for (const m of this.parts.get('head') ?? []) m.visible = !helmet?.covers || (m.material as THREE.Material).name === 'skin';
  }

  private async swap(cat: string, item: string): Promise<void> {
    this.wearing.set(cat, item);
    let file: THREE.Object3D;
    try {
      file = await loadPart(cat, item);
    } catch (e) {
      console.error(`skier part ${cat}.${item}`, e);
      return;
    }
    if (this.wearing.get(cat) !== item) return; // changed again while loading
    for (const m of this.parts.get(cat) ?? []) m.removeFromParent();
    this.flames.drop(cat);
    const fresh: THREE.Mesh[] = [];
    file.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !o.parent) return;
      const bone = this.bones.find((b) => b.name === o.parent!.name);
      if (!bone) return;
      if ((m.material as THREE.Material).name.endsWith('_jet')) { // a thruster's flame is drawn live (jetFlame.ts); see-through ghosts go without
        if (!this.ghost) this.flames.mesh(cat, m, bone);
        return;
      }
      const copy = this.flames.mesh(cat, m, bone) ?? new THREE.Mesh(m.geometry, m.material);
      copy.name = m.name;
      copy.position.copy(m.position);
      copy.quaternion.copy(m.quaternion);
      copy.scale.copy(m.scale);
      fixPart(copy);
      // The item's own modelled colour is the "original" swatch (not the starter's).
      const src = m.material as THREE.MeshStandardMaterial;
      this.original.set(src.name, modelled(src));
      this.dress(copy);
      bone.add(copy);
      fresh.push(copy);
    });
    this.parts.set(cat, fresh);
    if (this.loadout) this.wear(this.loadout); // paint any new materials (hair, pompom …)
  }

  /** Not drawn until the next update. */
  hide(): void {
    this.root.visible = this.shadow.visible = false;
    this.flames.hide();
  }

  /** You: see-through while you only watch (the way back to a gate), solid when you steer. */
  setSolid(solid: boolean): void {
    if (this.ghost || solid === this.solid || !this.ready) return;
    this.solid = solid;
    for (const mat of this.materials.values()) {
      mat.transparent = !solid;
      mat.opacity = solid ? 1 : VISUAL.watchOpacity;
      mat.needsUpdate = true;
    }
    this.root.traverse((o) => { if (o.userData.outline) o.visible = solid; }); // (it would show right through)
  }

  /** Ghost only: 0 hides it. */
  setOpacity(o: number): void {
    if (!this.ghost) return;
    this.ghostOpacity = o;
    this.root.visible = o > 0.01;
    for (const mat of this.materials.values()) mat.opacity = o;
  }

  private setupBones(model: THREE.Object3D, clips: THREE.AnimationClip[]): void {
    // Bones are the non-mesh nodes under the armature.
    const rig = model.getObjectByName('skidle_rig') ?? model;
    rig.traverse((o) => {
      if (o !== rig && !(o as THREE.Mesh).isMesh && o.parent && !(o.parent as THREE.Mesh).isMesh) this.bones.push(o);
    });
    // Each clip is a single pose: take the first key of every bone track.
    for (const clip of clips) {
      if (!(POSES as readonly string[]).includes(clip.name)) continue;
      const pose: Pose = new Map();
      for (const b of this.bones) pose.set(b.name, { p: b.position.clone(), q: b.quaternion.clone() });
      for (const t of clip.tracks) {
        const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(t.name);
        const bp = pose.get(nodeName);
        if (!bp) continue;
        if (propertyName === 'position') bp.p.fromArray(t.values, 0);
        if (propertyName === 'quaternion') bp.q.fromArray(t.values, 0);
      }
      if (clip.name === 'Air') {
        const pelvis = pose.get('pelvis');
        if (pelvis) pelvis.p.y -= AIR_LIFT;
      }
      this.poses.set(clip.name as PoseName, pose);
    }
    const ski = this.poses.get('Ski');
    if (ski) this.poses.set('Crash', this.bellyPose(ski)); // (the model's own Crash pose balances on its head)
    this.spin.add(model);
    this.neck = this.bones.find((b) => b.name === 'neck') ?? null;
    this.pelvis = this.bones.find((b) => b.name === 'pelvis') ?? null;
    this.knees = this.bones.filter((b) => b.name.startsWith('knee_'));
    this.handL = this.bones.find((b) => b.name === 'hand_L') ?? null;
    this.handR = this.bones.find((b) => b.name === 'hand_R') ?? null;
    this.shoulderL = this.bones.find((b) => b.name === 'shoulder_L') ?? null;
    this.shoulderR = this.bones.find((b) => b.name === 'shoulder_R') ?? null;
  }

  /** BELLY as bone rotations (same bone lengths as `base`). */
  private bellyPose(base: Pose): Pose {
    const pose: Pose = new Map();
    const world = new Map<string, THREE.Quaternion>();
    const m = new THREE.Matrix4();
    for (const b of this.bones) { // parents come before their children
      const own = BELLY[b.name];
      const aim = own ?? BELLY[b.name.replace(/_R$/, '_L')];
      const s = base.get(b.name)!;
      const parent = world.get(b.parent!.name) ?? new THREE.Quaternion();
      if (!aim) {
        pose.set(b.name, { p: s.p.clone(), q: s.q.clone() });
        world.set(b.name, parent.clone().multiply(s.q));
        continue;
      }
      const mirror = own ? 1 : -1;
      const y = new THREE.Vector3(aim[0][0] * mirror, aim[0][1], aim[0][2]).normalize();
      const x = new THREE.Vector3(aim[1][0] * mirror, aim[1][1], aim[1][2]).cross(y).multiplyScalar(-1).normalize();
      const z = new THREE.Vector3().crossVectors(x, y);
      const q = new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(x, y, z));
      world.set(b.name, q);
      pose.set(b.name, { p: s.p.clone(), q: parent.clone().invert().multiply(q) });
    }
    pose.get('pelvis')?.p.set(0, CRASH_LOOK.bellyHeight, -CRASH_LOOK.bellyBack);
    return pose;
  }

  /** Blend the bones: start from Ski, then lean towards each active pose by its weight. */
  private applyPose(): void {
    const base = this.poses.get('Ski');
    if (!base) return;
    const w = this.w;
    // Holding carve without steering = Brake (snowplow). Turning leans into Carve_L/R when
    // upright (part way for a plain turn, fully when carving) and into Tuck_L/R when tucked,
    // past the authored pose if tuckTurnLean > 1 (slerp/lerp extrapolate).
    const upright = (1 - w.tuck) * (SKIER_POSE.steerLean + (1 - SKIER_POSE.steerLean) * w.brake);
    const tucked = w.tuck * SKIER_POSE.tuckTurnLean;
    // A landing, the start crouch and a stretch are all some way towards (or away from) the tuck.
    const breath = this.idle * (1 - this.emoteWeight) * SKIER_LIFE.breathBob * (1 + Math.sin((animNow() / 1000 + this.phase) * SKIER_LIFE.breath * Math.PI * 2));
    const low = THREE.MathUtils.clamp(this.squat + this.crouch * SKIER_LIFE.readyCrouch + breath, -SKIER_LIFE.stretchMax, 1);
    // Pushing off, you stay up until the poles have done their work, sinking a little into the push.
    const up = this.pushT >= 0 ? 1 - THREE.MathUtils.smoothstep(this.pushT, SKIER_LIFE.pushHold * 0.65, SKIER_LIFE.pushHold) : 0;
    const bob = up * 0.3 * Math.max(0, Math.sin((this.pushT / SKIER_LIFE.push) * Math.PI * 2 - 1.2));
    const tuck = w.tuck * (1 - up) + bob + low * (w.tuck > 0.5 ? SKIER_LIFE.landTucked * w.tuck : 1 - w.tuck) * (1 - w.crash);
    const layers: [PoseName, number][] = [
      ['Tuck', tuck],
      ['Brake', w.brake],
      ['Carve_L', w.left * upright], ['Carve_R', w.right * upright],
      ['Tuck_L', w.left * tucked], ['Tuck_R', w.right * tucked],
      ['Air', w.air * (1 - SKIER_POSE.airTuckKeep * w.tuck)], ['Crash', w.crash],
    ];
    for (const b of this.bones) {
      const s = base.get(b.name);
      if (!s) continue;
      b.position.copy(s.p);
      b.quaternion.copy(s.q);
      for (const [name, wt] of layers) {
        if (Math.abs(wt) < 1e-3) continue;
        const t = this.poses.get(name)?.get(b.name);
        if (!t) continue;
        b.position.lerp(t.p, wt);
        b.quaternion.slerp(t.q, wt);
      }
    }
    this.splayPoles(Math.max(0, Math.min(1, tuck)), w.right * w.tuck, w.left * w.tuck);
    this.armsOut(w.air * (1 - w.tuck) * (1 - w.crash));
  }

  /** A fan in the podium's crowd: no skis or poles, each arm raised so many degrees out from hanging. */
  stand(left: number, right: number): void {
    for (const c of ['skis', 'poles']) for (const m of this.parts.get(c) ?? []) m.visible = false;
    for (const k of Object.keys(this.w) as (keyof typeof this.w)[]) this.w[k] = 0;
    this.applyPose();
    this.spin.updateMatrixWorld(true);
    const bodyQ = this.spin.getWorldQuaternion(new THREE.Quaternion()), bodyInv = bodyQ.clone().invert();
    for (const [shoulder, side, up] of [[this.shoulderL, 1, left], [this.shoulderR, -1, right]] as const) {
      if (!shoulder?.parent) continue;
      const parentQ = shoulder.parent.getWorldQuaternion(new THREE.Quaternion());
      const turn = new THREE.Quaternion().setFromAxisAngle(FORWARD, side * THREE.MathUtils.degToRad(up));
      shoulder.quaternion.premultiply(parentQ.clone().invert().multiply(bodyQ).multiply(turn).multiply(bodyInv).multiply(parentQ));
    }
    this.root.updateMatrixWorld(true);
  }

  /** Turn a bone by `rot` as seen from the skier's body (+z forward, +x their left, +y up). */
  private swing(bone: THREE.Object3D | null, rot: THREE.Quaternion): void {
    if (!bone?.parent) return;
    const bodyQ = this.spin.getWorldQuaternion(this.tq1), parentQ = bone.parent.getWorldQuaternion(this.tq4);
    const local = this.tq5.copy(parentQ).invert().multiply(bodyQ).multiply(rot).multiply(this.tq2.copy(bodyQ).invert()).multiply(parentQ);
    bone.quaternion.premultiply(local);
  }

  private boost = 0; // a jump boost, fading (the jets burst)
  private landed: { speed: number; for: number } | null = null; // just now, this fast, this long ago
  /** Springs and timers behind the small movements. */
  private live(dt: number, now: number, steer: number, speed: number, airborne: boolean, crashing: boolean): void {
    const L = SKIER_LIFE, grounded = !airborne && !crashing;
    const t = now / 1000 + this.phase;
    // Landing: the knees take it, the harder the longer you flew. Taking off: a stretch.
    if (airborne) {
      if (this.airTime === 0) this.squatV -= L.takeoff * Math.min(1, speed / 15);
      this.airTime += dt;
    } else {
      if (this.airTime > L.landFrom && !crashing) this.squatV += L.land * (0.35 + 0.65 * Math.min(1, this.airTime / L.landFull));
      if (this.airTime > AIR.boostMinAir * 0.7 && !crashing) this.landed = { speed: this.wasSpeed, for: 0 };
      this.airTime = 0;
    }
    // Faster right after landing: a jump boost (seen here, so replays and other players' skiers have it too).
    this.boost = Math.max(0, this.boost - dt / JETS.burstTime);
    if (this.landed && (airborne || crashing || (this.landed.for += dt) > 0.15)) this.landed = null;
    if (this.landed && speed > this.landed.speed * 1.06 && speed > 5) this.boost = Math.max(this.boost, Math.min(1, 0.5 + (0.5 * (speed / this.landed.speed - 1)) / AIR.maxBoost));
    const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.squatV += (-this.squat * L.spring * L.spring - 2 * L.bounce * L.spring * this.squatV) * h;
      this.squat += this.squatV * h;
    }
    this.crouch += (this.ready01 - this.crouch) * (1 - Math.exp(-dt * 9));
    // Pushing off from a standstill, once, with both poles.
    if (grounded && this.wasSpeed < 0.4 && speed >= 0.4 && speed < 4) this.pushT = 0;
    if (this.pushT >= 0) {
      this.pushT += dt;
      if (this.pushT > Math.max(L.push, L.pushHold) || !grounded || speed < 0.2) this.pushT = -1;
    }
    this.wasSpeed = speed;
    // The head leads the turn; standing around, it looks about.
    const resting = speed < 0.5 && grounded && this.ready01 === 0 && !this.still && !this.ghost && !calm.matches ? 1 : 0;
    this.idle += (resting - this.idle) * (1 - Math.exp(-dt * 3));
    const glance = Math.sin(t * 0.43) + Math.sin(t * 0.71 + 1.3);
    const about = Math.sign(glance) * Math.min(1, Math.max(0, Math.abs(glance) - 0.75) * 2.2) * L.glance * this.idle;
    const yaw = crashing ? 0 : THREE.MathUtils.degToRad(-steer * L.look * Math.min(1, speed / 8) + about);
    this.lookYaw += (yaw - this.lookYaw) * (1 - Math.exp(-dt * 8));
  }

  /** The small movements, over the pose. */
  private enliven(now: number, steer: number): void {
    const L = SKIER_LIFE, rad = THREE.MathUtils.degToRad, w = this.w;
    const t = now / 1000 + this.phase, idle = this.idle * (1 - this.emoteWeight), up = 1 - w.crash;
    if (up < 0.05) return;
    this.spin.updateMatrixWorld(true);
    const rot = this.tq3;
    if (Math.abs(this.lookYaw) > 0.004) this.swing(this.neck, rot.setFromAxisAngle(UP, this.lookYaw * up));
    if (idle > 0.01) { // breathing: shoulders and arms, never the feet
      const b = Math.sin(t * L.breath * Math.PI * 2);
      this.swing(this.neck, rot.setFromAxisAngle(LEFT, rad(-1.6 * b) * idle));
      this.swing(this.shoulderL, rot.setFromAxisAngle(FORWARD, rad(L.breathArms * (0.6 + b)) * idle));
      this.swing(this.shoulderR, rot.setFromAxisAngle(FORWARD, -rad(L.breathArms * (0.6 + b)) * idle));
    }
    const arms = (l: number, r: number, axis: THREE.Vector3) => {
      this.swing(this.shoulderL, rot.setFromAxisAngle(axis, rad(l)));
      this.swing(this.shoulderR, rot.setFromAxisAngle(axis, rad(r)));
    };
    if (this.pushT >= 0) { // reach forward, pull through, let go behind
      const f = Math.min(1, this.pushT / L.push), k = 1 - THREE.MathUtils.smoothstep(this.pushT, L.push * 0.7, L.push);
      const a = f < 0.3 ? -L.pushReach * Math.sin((f / 0.3) * Math.PI * 0.5) : f < 0.75 ? -L.pushReach + (L.pushReach + L.pushBack) * Math.sin(((f - 0.3) / 0.45) * Math.PI * 0.5) : L.pushBack * Math.cos(((f - 0.75) / 0.25) * Math.PI * 0.5);
      arms(a * k, a * k, LEFT);
    }
    const flying = w.air * (1 - w.tuck) * up;
    if (flying > 0.02 && !calm.matches) { // balancing: the arms barely sway, and tip as you steer
      const k = flying * Math.min(1, this.airTime / 0.7), c = Math.sin(this.airTime * L.airCircle * Math.PI * 2);
      arms((c * L.airArms + steer * L.airSteer) * k, (-c * L.airArms + steer * L.airSteer) * k, FORWARD);
    }
    const turning = (w.right + w.left + w.brake * 0.5) * (1 - w.air) * (1 - w.tuck * 0.7) * up;
    if (turning > 0.02 && Math.abs(steer) > 0.05) arms(steer * L.turnArms * turning, steer * L.turnArms * turning, FORWARD);
    if (this.crouch > 0.02) arms(-L.readyArms * this.crouch, -L.readyArms * this.crouch, LEFT); // poles ready to plant
  }

  /** Untucked in the air: swing both arms up and out for balance (weight 0 … 1). */
  private armsOut(weight: number): void {
    if (weight < 1e-3) return;
    this.spin.updateMatrixWorld(true);
    const bodyQ = this.spin.getWorldQuaternion(this.tq1);
    const bodyInv = this.tq2.copy(bodyQ).invert();
    const rad = THREE.MathUtils.degToRad;
    for (const [shoulder, side] of [[this.shoulderL, 1], [this.shoulderR, -1]] as const) {
      if (!shoulder?.parent) continue;
      // Up and out = roll about forward (left +, right −), then a little forward (pitch about the skier's left axis).
      this.tq3.setFromAxisAngle(FORWARD, side * rad(SKIER_POSE.airArmsOut) * weight)
        .multiply(this.tq4.setFromAxisAngle(LEFT, -rad(SKIER_POSE.airArmsForward) * weight));
      const parentQ = shoulder.parent.getWorldQuaternion(this.tq4);
      const local = this.tq5.copy(parentQ).invert().multiply(bodyQ).multiply(this.tq3).multiply(bodyInv).multiply(parentQ);
      shoulder.quaternion.premultiply(local);
    }
  }

  /**
   * Swing both poles outward (rotating the hands, poles pivot at the grip) so they clear the
   * body in a tuck, plus extra on the outside pole of a tucked turn (it otherwise swings in
   * across the body). turnL/turnR: weight of the extra for the left/right pole. The rotation is
   * built in the skier's body space (+z forward, +x = skier's left, +y up) and converted into
   * each hand's parent space.
   */
  private splayPoles(weight: number, turnL: number, turnR: number): void {
    if (weight < 1e-3) return;
    this.spin.updateMatrixWorld(true);
    const bodyQ = this.spin.getWorldQuaternion(this.tq1);
    const bodyInv = this.tq2.copy(bodyQ).invert();
    const rad = THREE.MathUtils.degToRad;
    for (const [hand, side, turn] of [[this.handL, 1, turnL], [this.handR, -1, turnR]] as const) {
      if (!hand?.parent) continue;
      const yaw = rad(SKIER_POSE.poleSplayYaw) * weight + rad(SKIER_POSE.poleTurnSplayYaw) * turn;
      const roll = rad(SKIER_POSE.poleSplayRoll) * weight + rad(SKIER_POSE.poleTurnSplayRoll) * turn;
      // Tail behind the skier moves outward: left pole yaws −, right +; tilt: left +, right −.
      this.tq3.setFromAxisAngle(UP, -side * yaw).multiply(this.tq4.setFromAxisAngle(FORWARD, side * roll));
      const parentQ = hand.parent.getWorldQuaternion(this.tq4);
      // local = parent⁻¹ · body · rot · body⁻¹ · parent
      const local = this.tq5.copy(parentQ).invert().multiply(bodyQ).multiply(this.tq3).multiply(bodyInv).multiply(parentQ);
      hand.quaternion.premultiply(local);
    }
  }

  /**
   * groundY: snow height under the skier (for the shadow). crash: see crashOf (null = upright).
   * steer: −1…1, positive = turning right.
   */
  update(
    x: number, y: number, z: number, groundY: number, heading: number, steer: number, speed: number,
    tuck: boolean, carve: boolean, airborne: boolean, crash: Crash | null, blink: boolean,
  ): void {
    const now = animNow();
    const dt = Math.min(Math.max(0, now - this.last) / 1000, 0.1);
    this.last = now;
    y += crashFall(crash);
    this.root.position.set(x, y, z);
    this.root.rotation.y = heading;
    // Lie along the slope: sample the snow ahead/behind and to each side of the feet. In the air,
    // keep the last tilt (the landing eases it to the new slope).
    if (this.height && !airborne) {
      const d = SKIER_POSE.slopeSample;
      const fx = Math.sin(heading) * d;
      const fz = Math.cos(heading) * d;
      const pitch = Math.atan2(this.height(x - fx, z - fz) - this.height(x + fx, z + fz), 2 * d);
      const roll = Math.atan2(this.height(x + fz, z - fx) - this.height(x - fz, z + fx), 2 * d);
      const ks = 1 - Math.exp(-dt * SKIER_POSE.slopeRate);
      this.pitch += (pitch * SKIER_POSE.slopeTilt - this.pitch) * ks;
      this.roll += (roll * SKIER_POSE.slopeTilt - this.roll) * ks;
    }
    this.root.rotation.x = this.pitch;
    this.root.rotation.z = this.roll;

    // Target weights from the skiing state.
    const speedT = Math.min(speed / VISUAL.leanFullSpeed, 1);
    const crashing = crash !== null && !crash.up;
    // Turn amount 0 … 1: how hard you steer, building with speed; much less in the air.
    const lowT = SKIER_POSE.turnLowSpeed;
    const turnAmt = Math.min(1, Math.abs(steer) * (lowT + (1 - lowT) * speedT) * (airborne ? 0.3 : 1));
    const bankDeg = carve ? SKIER_POSE.bankCarve : tuck ? SKIER_POSE.bankTuck : SKIER_POSE.bankPlain;
    const target = {
      tuck: tuck && !crashing ? 1 : 0,
      brake: carve && !crashing && !airborne ? 1 : 0,
      left: crashing || steer >= 0 ? 0 : turnAmt,
      right: crashing || steer <= 0 ? 0 : turnAmt,
      air: airborne && !crashing ? 1 : 0,
      crash: crashing ? 1 : 0,
      // Whole-body tilt into the turn (positive = lean right), building with speed.
      bank: crashing || airborne ? 0 : Math.sign(steer) * Math.abs(steer) * speedT * bankDeg * (Math.PI / 180),
    };
    const k = 1 - Math.exp(-dt * SKIER_POSE.blendRate);
    for (const key of ['tuck', 'brake', 'left', 'right', 'air', 'crash'] as const) this.w[key] += (target[key] - this.w[key]) * k;
    // The weight swings over into a turn a touch too far and settles.
    const bn = Math.max(1, Math.ceil(dt / 0.01)), bh = dt / bn, B = SKIER_LIFE;
    for (let i = 0; i < bn; i++) {
      this.bankV += ((target.bank - this.w.bank) * B.bankSpring ** 2 - 2 * B.bankBounce * B.bankSpring * this.bankV) * bh;
      this.w.bank += this.bankV * bh;
    }
    this.live(dt, now, steer, speed, airborne, crash !== null);
    this.spin.scale.set(1, 1, 1);
    if (this.stars) this.stars.visible = false;
    if (crash) this.knockedDown(crash, heading, now);
    else {
      this.spin.rotation.x = this.spin.rotation.y = 0;
      this.spin.rotation.z = this.w.bank * BANK_SIGN; // tilt onto the edges, pivoting at the feet
      this.spin.position.y = 0;
    }
    this.applyPose();
    this.enliven(now, steer);
    this.playEmote(dt);
    const turned = Math.atan2(Math.sin(heading - this.lastHeading), Math.cos(heading - this.lastHeading));
    const step = Math.max(dt, 1 / 240);
    const at = this.root.position;
    const jumped = at.distanceTo(this.lastAt) > 6; // put somewhere else, didn't ski there
    if (jumped) {
      this.vel.set(0, 0, 0);
      this.acc.set(0, 0, 0);
      this.flames.settle();
    } else if (dt > 0) {
      this.newVel.subVectors(at, this.lastAt).divideScalar(step);
      this.vel.lerp(this.newVel.clampLength(0, 60), 1 - Math.exp(-dt * 25)); // frames and ticks don't line up: smooth it
      this.acc.lerp(this.newVel.sub(this.vel).multiplyScalar(25), 1 - Math.exp(-dt * 30)).clampLength(0, 60);
    }
    this.lastAt.copy(at);
    this.flames.update({
      dt, t: (now / 1000) % 3600, tuck: this.w.tuck, brake: this.w.brake, left: this.w.left, right: this.w.right, air: this.w.air, crash: this.w.crash,
      speed: Math.min(1, speed / VISUAL.leanFullSpeed), pace: speed, boost: this.boost ** 1.5, turnRate: jumped ? 0 : turned / step, climb: this.vel.y,
      vel: this.vel, acc: this.acc, at,
    });
    this.lastHeading = heading;
    if (crash && this.kick) for (const b of this.knees) b.rotateX(-this.kick);
    this.root.visible = !blink;
    this.shadow.visible = true;
    const h = Math.max(0, y - groundY);
    this.shadow.position.set(x, groundY + 0.03, z);
    this.shadow.rotation.set(this.pitch, heading, this.roll, 'YXZ');
    this.shadow.scale.setScalar(1 / (1 + h * 0.3));
  }

  /** Wears something that moves by itself (drawn more often on the menus). */
  get lively(): boolean {
    return this.flames.lively;
  }

  /** The emote over the skiing pose, eased in and out. */
  private playEmote(dt: number): void {
    if (this.emote && this.ready) this.lastEmote = this.emote;
    const want = this.emote ? 1 : 0;
    this.emoteWeight += (want - this.emoteWeight) * (1 - Math.exp(-dt * EMOTE.blend));
    if (!this.lastEmote || (this.emoteWeight < 0.004 && !want))  return void ((this.emoteWeight = 0), (this.lastEmote = null));
    if (!this.emoteRig) {
      const w = { ...this.w };
      for (const k of Object.keys(this.w) as (keyof typeof w)[]) this.w[k] = 0;
      this.applyPose();
      this.emoteRig = new EmoteRig(this.bones, this.spin);
      Object.assign(this.w, w);
      this.applyPose();
    }
    this.emoteRig.apply(this.lastEmote, this.emoteWeight);
  }

  /** The crash: squash against the obstacle, flat on your belly, a bounce on the snow, dizzy
   * stars, then spring back up. All from the time since the hit, so replays can scrub through it. */
  private knockedDown(c: Crash, heading: number, now: number): void {
    const L = CRASH_LOOK;
    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
    const bump = (from: number, len: number) => Math.sin(Math.PI * clamp01((c.t - from) / len)); // 0 → 1 → 0
    let tip: number; // 0 = standing, 1 = on the snow
    let lift: number;
    let squash: number;
    if (!c.up) {
      const f = clamp01(c.t / L.fallTime);
      tip = f * f * (3 - 2 * f) - 0.09 * bump(L.fallTime, L.bounceTime); // the bounce rocks you up a touch
      lift = L.fallHop * bump(0, L.fallTime) + L.bounceHop * bump(L.fallTime, L.bounceTime);
      squash = L.squash * (bump(0, 0.12) + 0.7 * bump(L.fallTime - 0.03, 0.14));
    } else {
      const f = clamp01(c.upT);
      tip = 1 - (1 - (1 - f) ** 3) * (1 + 0.16 * Math.sin(Math.PI * f)); // a little past upright, and back
      lift = L.upHop * Math.sin(Math.PI * Math.min(1, f * 1.15));
      squash = L.squash * (f < 0.25 ? 0.5 * Math.sin((Math.PI * f) / 0.25) : f > 0.8 ? 0.5 * Math.sin((Math.PI * (f - 0.8)) / 0.2) : 0);
    }
    // The belly pose does the falling; the body only turns, so your head lands beside what you hit
    // instead of in it (side: where the obstacle is, 0 = dead ahead, + = to your left).
    this.w.crash = clamp01(tip);
    const sh = Math.sin(c.heading), ch = Math.cos(c.heading);
    const side = Math.atan2(-(c.dx * ch - c.dz * sh), -(c.dx * sh + c.dz * ch));
    const aside = (side > 0 ? -1 : 1) * Math.max(0, Math.cos(side)) * THREE.MathUtils.degToRad(L.turnAside);
    const turn = c.heading - heading; // while you get up, you turn to where you're going
    const yaw = aside * clamp01(tip) + Math.atan2(Math.sin(turn), Math.cos(turn)) * (c.up ? (1 - clamp01(c.upT)) ** 2 : 1);
    this.spin.rotation.set(0, yaw, 0);
    this.kick = c.up ? 0 : THREE.MathUtils.degToRad(L.legKick) * bump(L.fallTime * 0.75, L.bounceTime * 1.7); // legs whip up as you slam down
    this.spin.position.y = lift;
    this.spin.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    // Stars round the head.
    if (!c.up && c.t > L.fallTime * 0.8) {
      const st = (this.stars ??= this.makeStars());
      st.visible = true;
      // Over the head, wherever the pose has put it.
      if (this.neck && this.pelvis) {
        this.spin.updateWorldMatrix(true, true);
        this.neck.getWorldPosition(this.axis);
        this.pelvis.getWorldPosition(this.axis2);
        this.axis.lerp(this.axis2, -0.45); // on past the neck: the middle of the head
        this.root.worldToLocal(this.axis);
        st.position.set(this.axis.x, Math.max(this.axis.y, 0.1) + 0.42, this.axis.z);
      }
      st.rotation.y = now / 190;
      st.scale.setScalar(clamp01((c.t - L.fallTime * 0.8) / 0.12));
      for (const s of st.children) s.rotation.y = -now / 190 * 2;
    }
  }

  private makeStars(): THREE.Group {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.055 : 0.13;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const geo = new THREE.ShapeGeometry(shape);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc21a, side: THREE.DoubleSide });
    const g = new THREE.Group();
    for (let i = 0; i < CRASH_LOOK.stars; i++) {
      const a = (i / CRASH_LOOK.stars) * Math.PI * 2;
      const m = new THREE.Mesh(geo, mat);
      m.position.set(Math.cos(a) * 0.42, 0.06 * (i % 2 ? 1 : -1), Math.sin(a) * 0.42);
      g.add(m);
    }
    this.root.add(g);
    return g;
  }
}
