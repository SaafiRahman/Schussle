// The skier: the Blender-built "Classic" pill skier (art/skier, exported to
// public/models/skier/skidle_rig.glb). Every part hangs rigidly off one of 12 bones, so
// cosmetics are just other parts on the same bones. The file carries one-frame poses (Ski,
// Tuck, Tuck_L/R, Brake, Carve_L/R, Air, Crash; L/R = the skier's left/right); each frame we blend
// between them from the skiing state. Materials are swapped for our toon look + outline. Render-only.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GHOST, SKIER_POSE, VISUAL } from '../config.ts';
import { LOOK, outlineGeometry, outlineMaterial, toon } from './look.ts';
import { isTrim, markBand, setFinish, type FinishTint } from './finishes.ts';
import { GEAR_CATEGORIES, takesFinish, type FinishId, type Loadout } from '../cosmetics.ts';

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
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const BANK_SIGN = 1; // flips the bank direction if the model's forward axis is reversed
const AIR_LIFT = 0.55; // the Air pose was authored lifted off the snow; the sim already does that

/** A material's own colour (the classic pole shafts take theirs from the config). */
export const modelled = (m: THREE.MeshStandardMaterial): number => (m.name === 'pole_shaft' ? SKIER_POSE.poleShaftColor : m.color.getHex());

export class SkierView {
  readonly root = new THREE.Group(); // on the snow, yawed to the heading
  private readonly spin = new THREE.Group(); // crash cartwheel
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
  // Eased blend weights.
  private w = { tuck: 0, brake: 0, left: 0, right: 0, air: 0, crash: 0, bank: 0 };
  private last = performance.now();
  private handL: THREE.Object3D | null = null;
  private handR: THREE.Object3D | null = null;
  private readonly tq1 = new THREE.Quaternion();
  private readonly tq2 = new THREE.Quaternion();
  private readonly tq3 = new THREE.Quaternion();
  private readonly tq4 = new THREE.Quaternion();
  private readonly tq5 = new THREE.Quaternion();

  private readonly ghost: boolean;
  private readonly height: ((x: number, z: number) => number) | null;
  private pitch = 0; // tilt to the slope under the skis (radians, eased)
  private roll = 0;
  private ghostOpacity = 0; // ghost only: last requested opacity (applied when the model arrives)
  private tint = 0; // ghost only: how far every colour is pulled towards GHOST.color (0 … 1)
  private readonly tintColor = new THREE.Color(GHOST.color);
  private readonly finishTint: FinishTint = { colour: this.tintColor, amount: { value: 0 } };

  /** ghost: see-through, no outline or shadow (a replayed run); wears its run's outfit. */
  /** height: the snow surface, so the skis can lie along the slope instead of cutting into it. */
  constructor(scene: THREE.Scene, opts: { ghost?: boolean; ghostColor?: number; height?: (x: number, z: number) => number } = {}) {
    this.ghost = opts.ghost ?? false;
    if (opts.ghostColor !== undefined) this.tintColor.set(opts.ghostColor);
    if (this.ghost) this.tint = 1; // all blue until it's told what the run wore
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
    new GLTFLoader().load(MODEL_URL, (gltf) => this.setup(gltf.scene, gltf.animations), undefined, (e) => console.error('skier model', e));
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
    if (this.ghost) return; // no shadow, no outline
    m.castShadow = true;
    m.add(new THREE.Mesh(outlineGeometry(m.geometry), outlineMaterial(LOOK.outlineThin)));
  }

  /** Put on an outfit: swaps part models (loaded on demand) and paints the colours. */
  wear(loadout: Loadout): void {
    this.loadout = structuredClone(loadout);
    if (!this.ready) return;
    for (const c of GEAR_CATEGORIES) if (this.wearing.get(c.id) !== loadout[c.id].item) void this.swap(c.id, loadout[c.id].item);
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
    for (const [name, mat] of this.materials) mat.color.setHex(this.original.get(name) ?? 0xffffff);
    const finishes = new Map<string, { id: FinishId; band: boolean }>(); // by material
    if (this.loadout) {
      for (const c of GEAR_CATEGORIES) {
        const { item, colour, finish } = this.loadout[c.id];
        if (colour !== null) for (const name of c.materials) this.materials.get(name)?.color.setHex(colour);
        if (!finish || !takesFinish(c.id, item)) continue;
        const trim = (this.parts.get(c.id) ?? []).map((m) => (m.material as THREE.Material).name).filter((n) => isTrim(n, c.materials));
        for (const name of trim.length ? trim : c.materials) finishes.set(name, { id: finish, band: trim.length === 0 });
      }
    }
    for (const [name, mat] of this.materials) {
      const f = finishes.get(name) ?? null;
      setFinish(mat, f?.id ?? null, f?.band, this.ghost ? this.finishTint : undefined);
      if (f && !f.band) mat.color.setHex(0xffffff); // the finish reads the plain light off it
    }
    this.finishTint.amount.value = this.tint;
    if (this.ghost && this.tint > 0) for (const mat of this.materials.values()) mat.color.lerp(this.tintColor, this.tint);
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
    const fresh: THREE.Mesh[] = [];
    file.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !o.parent) return;
      const bone = this.bones.find((b) => b.name === o.parent!.name);
      if (!bone) return;
      const copy = new THREE.Mesh(m.geometry, m.material);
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
    this.spin.add(model);
    this.handL = this.bones.find((b) => b.name === 'hand_L') ?? null;
    this.handR = this.bones.find((b) => b.name === 'hand_R') ?? null;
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
    const layers: [PoseName, number][] = [
      ['Tuck', w.tuck],
      ['Brake', w.brake],
      ['Carve_L', w.left * upright], ['Carve_R', w.right * upright],
      ['Tuck_L', w.left * tucked], ['Tuck_R', w.right * tucked],
      ['Air', w.air], ['Crash', w.crash],
    ];
    for (const b of this.bones) {
      const s = base.get(b.name);
      if (!s) continue;
      b.position.copy(s.p);
      b.quaternion.copy(s.q);
      for (const [name, wt] of layers) {
        if (wt < 1e-3) continue;
        const t = this.poses.get(name)?.get(b.name);
        if (!t) continue;
        b.position.lerp(t.p, wt);
        b.quaternion.slerp(t.q, wt);
      }
    }
    this.splayPoles(w.tuck, w.right * w.tuck, w.left * w.tuck);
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
   * groundY: snow height under the skier (for the shadow). tumble: 0…1 progress of a crash
   * tumble (0 = upright). steer: −1…1, positive = turning right.
   */
  update(
    x: number, y: number, z: number, groundY: number, heading: number, steer: number, speed: number,
    tuck: boolean, carve: boolean, airborne: boolean, tumble: number, blink: boolean,
  ): void {
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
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
    this.root.rotation.x = tumble > 0 ? 0 : this.pitch;
    this.root.rotation.z = tumble > 0 ? 0 : this.roll;

    // Target weights from the skiing state.
    const speedT = Math.min(speed / VISUAL.leanFullSpeed, 1);
    const crashing = tumble > 0;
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
    for (const key of ['tuck', 'brake', 'left', 'right', 'air', 'crash', 'bank'] as const) this.w[key] += (target[key] - this.w[key]) * k;
    this.applyPose();

    if (crashing) {
      // Cartoon cartwheel: two full rolls while sliding.
      this.spin.rotation.z = tumble * Math.PI * 4;
      this.spin.position.y = Math.sin(tumble * Math.PI) * 0.6;
    } else {
      this.spin.rotation.z = this.w.bank * BANK_SIGN; // tilt onto the edges, pivoting at the feet
      this.spin.position.y = 0;
    }
    this.root.visible = !blink;
    const h = Math.max(0, y - groundY);
    this.shadow.position.set(x, groundY + 0.03, z);
    this.shadow.rotation.set(this.pitch, heading, this.roll, 'YXZ');
    this.shadow.scale.setScalar(1 / (1 + h * 0.3));
  }
}
