// Skier simulation: one fixed tick at a time, deterministic, no Three.js.
// Coordinates: x across the slope, z downhill, y up; heading 0 = straight downhill,
// direction = (sin h, cos h). Positive steer means "right on screen" (towards -x).
import { AIR, CRASH, RACE, SIM, SKI, SNOW } from '../config.ts';
import { atan2, clamp, cos, sin, wrapAngle } from './math.ts';
import { crossLine, newHit, polyAt, type World } from './world.ts';
import type { Line } from '../track/types.ts';

export const INPUT = { LEFT: 1, RIGHT: 2, TUCK: 4, CARVE: 8 } as const;

export const DT = 1 / SIM.tickRate;

export const GATE_PASSED = 1;
export const GATE_MISSED = 2;
export const GATE_SKIPPED = 3; // skipped legally by taking a shortcut
export const GATE_PENDING = 4; // missed a shortcut gate before we know if you took the shortcut

export interface SkierState {
  x: number;
  y: number;
  z: number;
  vx: number; // horizontal velocity
  vz: number;
  vy: number; // vertical velocity (follows the ground when grounded)
  heading: number;
  steer: number; // smoothed steering, -1 (left) … 1 (right)
  tuck: boolean;
  carve: boolean;
  carveAmount: number; // 0…1, ramps up while carve is held so taps are gentle
  slide: number; // signed sideways speed relative to the skis (m/s)
  skidding: boolean;
  airborne: boolean;
  airTicks: number; // ticks in the air so far (this jump)
  landGain: number; // speed gained (m/s) by the last landing's boost (0 = none)
  landImpact: number; // impact speed (m/s) of the last landing, for camera shake
  landTick: number; // tick of the last landing
  tumble: number; // ticks of tumbling left (0 = in control)
  immune: number; // ticks of crash immunity left after getting back up
  crashes: number;
  falling: number; // ticks of falling off a cliff left before the respawn (0 = not falling)
  falls: number;
  started: boolean;
  finished: boolean;
  tick: number; // ticks since the start
  finishTime: number; // seconds without penalties, sub-tick precision; -1 until finished
  nextGate: number;
  gateResults: number[]; // per gate: 0 = not reached, GATE_PASSED, GATE_MISSED, GATE_SKIPPED
  shortcutsTaken: number; // bitmask: bit i set = took shortcut i
  missed: number;
  nextCheckpoint: number;
  splits: number[]; // time (s, incl. penalties so far) at each checkpoint
}

export function createState(world: World): SkierState {
  const t = world.track;
  const at = world.routeAt(t.startS - 2, newHit());
  const x = at.x;
  const z = at.z;
  return {
    x,
    y: world.height(x, z),
    z,
    vx: 0,
    vz: 0,
    vy: 0,
    heading: atan2(at.dx, at.dz),
    steer: 0,
    tuck: false,
    carve: false,
    carveAmount: 0,
    slide: 0,
    skidding: false,
    airborne: false,
    airTicks: 0,
    landGain: 0,
    landImpact: 0,
    landTick: -1,
    tumble: 0,
    immune: 0,
    crashes: 0,
    falling: 0,
    falls: 0,
    started: false,
    finished: false,
    tick: 0,
    finishTime: -1,
    nextGate: 0,
    gateResults: t.gates.map(() => 0),
    shortcutsTaken: 0,
    missed: 0,
    nextCheckpoint: 0,
    splits: [],
  };
}

export function copyState(dst: SkierState, src: SkierState): void {
  Object.assign(dst, src);
  dst.gateResults = src.gateResults.slice();
  dst.splits = src.splits.slice();
}

export function speedOf(s: SkierState): number {
  return Math.sqrt(s.vx * s.vx + s.vz * s.vz);
}

/** Current race time in seconds including missed-gate penalties. */
export function raceTime(s: SkierState): number {
  const base = s.finished ? s.finishTime : s.tick * DT;
  return base + s.missed * RACE.missedGatePenalty;
}

/**
 * Full-lock turn rate (rad/s). Turning is defined by radius, which grows with speed²,
 * so rate = speed ÷ radius (kept between a floor and a cap for slow-speed handling).
 * Tuck widens the radius, carve tightens it: both scale the whole speed curve.
 */
export function turnRateFor(speed: number, tuck: boolean, carveAmount: number): number {
  const radius = SKI.radiusMin + SKI.radiusGrowth * speed * speed;
  const base = clamp(speed / radius, SKI.turnRateMin, SKI.turnRateMax);
  const mul = (tuck ? SKI.tuckRadiusMul : 1) * (1 + (SKI.carveRadiusMul - 1) * carveAmount);
  return base / mul;
}

/**
 * Theoretical top speed (m/s) pointing straight down a refGrade slope of groomed snow,
 * where the slope's push equals drag + friction. Real top speed varies with the terrain.
 */
export function topSpeed(tuck: boolean): number {
  const push = SKI.downhillAccel * (tuck ? SKI.tuckAccelMul : 1) - SNOW.groomed.friction;
  return Math.sqrt(push / (SKI.drag * (tuck ? SKI.tuckDragMul : 1)));
}

const grad = { x: 0, z: 0 };
const fenceHit = newHit();
const lineHit = newHit();
const cross = { f: 0, a: 0 };
const gateLine: Line = { x: 0, z: 0, dx: 0, dz: 1, half: 0 };
const GATE_LOOKAHEAD = 8; // gates ahead whose lines count (crossing a later one = the ones before were missed)

export function step(s: SkierState, input: number, world: World): void {
  if (!s.started) {
    if (input === 0) return; // frozen at the start until the first input
    s.started = true;
  }
  s.tick++;
  if (s.finished) input = INPUT.CARVE; // auto-brake after the finish line
  if (s.tumble > 0 || s.falling > 0) input = 0; // no control while tumbling or falling

  const left = (input & INPUT.LEFT) !== 0;
  const right = (input & INPUT.RIGHT) !== 0;
  s.tuck = (input & INPUT.TUCK) !== 0;
  s.carve = (input & INPUT.CARVE) !== 0 && !s.airborne;
  if (s.carve) s.tuck = false;

  // Steering: ramp towards the target so taps give small corrections.
  const target = (right ? 1 : 0) - (left ? 1 : 0);
  const rate = target === 0 ? SKI.steerReturn : SKI.steerRise;
  s.steer += clamp(target - s.steer, -rate * DT, rate * DT);
  // Carve builds up over carveRise seconds and fades over carveRelease.
  const carveRate = s.carve ? 1 / SKI.carveRise : 1 / SKI.carveRelease;
  s.carveAmount += clamp((s.carve ? 1 : 0) - s.carveAmount, -carveRate * DT, carveRate * DT);

  const speed = speedOf(s);
  if (s.tumble > 0) tumbleStep(s, speed);
  else if (s.airborne) airStep(s, speed);
  else groundStep(s, speed, world);

  // Move.
  const prevX = s.x;
  const prevZ = s.z;
  s.x += s.vx * DT;
  s.z += s.vz * DT;
  verticalStep(s, world, speedOf(s));

  if (s.falling > 0) {
    s.falling--;
    if (s.falling === 0) respawn(s, world);
    return; // nothing is judged while falling
  }
  if (world.beyondEdge(s.x, s.z) > CRASH.fallMargin) {
    s.falling = Math.round(CRASH.fallTime * SIM.tickRate);
    s.falls++;
    s.tumble = 0;
    return;
  }

  if (s.tumble > 0) {
    s.tumble--;
    if (s.tumble === 0) getUp(s);
  } else if (s.immune > 0) s.immune--;
  else checkCollisions(s, world);

  // Invisible fence just past the valley walls: pull back towards the route, and drop the
  // part of the velocity heading further away.
  const near = world.nearRoute(s.x, s.z, fenceHit);
  const lim = world.track.terrain.valleyHalfWidth + CRASH.fenceMargin;
  if (near.d > lim) {
    const nx = (s.x - near.x) / near.d;
    const nz = (s.z - near.z) / near.d;
    s.x = near.x + nx * lim;
    s.z = near.z + nz * lim;
    const away = s.vx * nx + s.vz * nz;
    if (away > 0) {
      s.vx -= away * nx;
      s.vz -= away * nz;
    }
  }

  judgeLines(s, world, prevX, prevZ);
}

/** On the snow: slope push, drag, friction, grip and skids. */
function groundStep(s: SkierState, speed: number, world: World): void {
  const carve = s.carveAmount;
  let turn = s.steer * turnRateFor(speed, s.tuck, carve);
  // Slip-angle limit: the skis can't point further than maxSlip away from the direction
  // of travel, so you can't spin on the spot at speed. Steering into the slide fades out.
  if (speed > SKI.pivotSpeed) {
    const c = cos(s.heading);
    const sn = sin(s.heading);
    const slipSin = (s.vx * c - s.vz * sn) / speed; // sine of the slip angle
    const backwards = s.vx * sn + s.vz * c < 0; // skiing backwards flips which way the slide grows
    const maxSin = SKI.maxSlipSin + (SKI.carveMaxSlipSin - SKI.maxSlipSin) * carve;
    if (turn * slipSin * (backwards ? -1 : 1) > 0) turn *= clamp((maxSin - Math.abs(slipSin)) / (maxSin * 0.35), 0, 1);
  }
  s.heading = wrapAngle(s.heading - turn * DT);

  const dx = sin(s.heading);
  const dz = cos(s.heading);
  const nx = dz; // perpendicular to the skis
  const nz = -dx;

  // Split velocity into along-ski (forward, negative = backwards) and across-ski (slide) parts.
  let vf = s.vx * dx + s.vz * dz;
  let vs = s.vx * nx + s.vz * nz;
  const snow = SNOW[world.snowAt(s.x, s.z)];

  // Slope pushes along the skis by how aligned they are with the fall line.
  world.gradient(s.x, s.z, grad);
  const along = -(grad.x * dx + grad.z * dz);
  let push = (SKI.downhillAccel * along) / SKI.refGrade;
  if (s.tuck && push * (vf !== 0 ? vf : 1) > 0) push *= SKI.tuckAccelMul; // tuck helps whichever way you're going
  vf += push * DT;

  // Drag (∝ speed²), snow friction, carve brake.
  const dragK = s.tuck ? SKI.drag * SKI.tuckDragMul : SKI.drag;
  vf -= dragK * speed * vf * DT;
  const decel = snow.friction + SKI.carveBrake * carve;
  vf -= Math.sign(vf) * Math.min(Math.abs(vf), decel * DT);

  // Grip: redirect sideways motion into forward motion, up to the grip limit.
  const absVs = Math.abs(vs);
  const switchMul = vf < 0 ? SKI.switchGripMul : 1;
  const grip = SKI.gripAccel * snow.grip * (1 + (SKI.carveGripMul - 1) * carve) * switchMul * DT;
  let rest = absVs - Math.min(absVs, grip);
  if (vf !== 0) vf = Math.sign(vf) * Math.sqrt(vf * vf + SKI.gripEfficiency * (absVs * absVs - rest * rest));
  // Anything left over is a skid: it bleeds off and drags the skier down.
  if (rest > 0) {
    rest -= Math.min(rest, SKI.skidBrake * DT);
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), SKI.skidDrag * rest * DT);
  }
  vs = vs < 0 ? -rest : rest;
  if (!SKI.allowBackwards && vf < 0) vf = 0; // backwards off: point downhill to get going again

  s.slide = vs;
  s.skidding = rest > SKI.skidThreshold;
  s.vx = vf * dx + vs * nx;
  s.vz = vf * dz + vs * nz;
}

/** In the air: speed is kept; steering turns the skis and your direction of travel. */
function airStep(s: SkierState, speed: number): void {
  const turn = s.steer * turnRateFor(speed, s.tuck, 0) * AIR.steerMul * DT;
  s.heading = wrapAngle(s.heading - turn);
  // Rotate the horizontal velocity by the same angle (heading = atan2(vx, vz), so -turn).
  const c = cos(turn);
  const sn = sin(turn);
  const vx = s.vx;
  s.vx = vx * c - s.vz * sn;
  s.vz = vx * sn + s.vz * c;
  s.slide = 0;
  s.skidding = false;
  s.airTicks++;
}

/** Tumbling after a crash: slide to a stop with no control. */
function tumbleStep(s: SkierState, speed: number): void {
  if (speed > 0) {
    const k = Math.max(0, speed - CRASH.tumbleDecel * DT) / speed;
    s.vx *= k;
    s.vz *= k;
  }
  s.skidding = false;
}

/** Ground following, take-off and landing. */
function verticalStep(s: SkierState, world: World, speed: number): void {
  const ground = world.height(s.x, s.z);
  if (!s.airborne) {
    // Leave the ground only if it falls away faster than gravity would pull us down. Over
    // bumps the legs soak up part of the upward speed (kickers keep their full launch).
    // In mogul fields the take-off speed is capped: a little hop off each crest.
    const m = world.moguls(s.x, s.z);
    let vy = s.vy > 0 && AIR.absorb > 0 && !world.onKicker(s.x, s.z) ? Math.max(0, s.vy - AIR.absorb) : s.vy;
    if (m > 0.5) vy = Math.min(vy, AIR.mogulHop);
    const ballistic = s.y + vy * DT - 0.5 * AIR.gravity * DT * DT;
    if (s.tumble === 0 && ground < ballistic - AIR.stickGap) {
      s.airborne = true;
      s.y = ballistic;
      s.vy = vy - AIR.gravity * DT;
      s.airTicks = 0;
      return;
    }
    s.vy = (ground - s.y) / DT;
    s.y = ground;
    return;
  }
  // Over moguls the legs reach for the snow: pulled down harder, so hops stay little.
  const pull = world.moguls(s.x, s.z) > 0.5 ? AIR.mogulPull : 1;
  s.vy -= AIR.gravity * pull * DT;
  s.y += s.vy * DT;
  if (s.y > ground) return;

  // Landing: every real jump (enough air time) gives a speed boost that grows with air time.
  // No landing losses.
  s.airborne = false;
  s.y = ground;
  world.gradient(s.x, s.z, grad);
  const groundDrop = speed > 0.01 ? -(grad.x * s.vx + grad.z * s.vz) / speed : 0;
  s.landImpact = Math.max(0, -s.vy - groundDrop * speed) / Math.sqrt(1 + groundDrop * groundDrop); // for camera shake
  s.landTick = s.tick;
  const air = s.airTicks / SIM.tickRate;
  const mogul = world.moguls(s.x, s.z) > 0.5; // mogul hops: no boost, soft landings
  if (mogul) s.landImpact *= 0.3;
  const k = !mogul && air >= AIR.boostMinAir ? 1 + Math.min(AIR.maxBoost, AIR.landBoost + AIR.boostPerAirSecond * (air - AIR.boostMinAir)) : 1;
  s.vx *= k;
  s.vz *= k;
  s.vy = groundDrop * -speed * k;
  s.landGain = speed * (k - 1);
}

function checkCollisions(s: SkierState, world: World): void {
  const groundY = world.height(s.x, s.z);
  let hit: { x: number; z: number; r: number } | null = null;
  world.forNearbyObstacles(s.x, s.z, (o) => {
    if (hit) return;
    const dx = s.x - o.x;
    const dz = s.z - o.z;
    const rr = o.r + CRASH.skierRadius;
    if (dx * dx + dz * dz < rr * rr && s.y - groundY < o.h) hit = o;
  });
  if (!hit) return;
  const o: { x: number; z: number; r: number } = hit;
  // Crash: push out of the obstacle, keep a little speed, tumble.
  let dx = s.x - o.x;
  let dz = s.z - o.z;
  let d = Math.sqrt(dx * dx + dz * dz);
  if (d < 1e-6) {
    dx = 0;
    dz = -1;
    d = 1;
  }
  const out = o.r + CRASH.skierRadius + 0.05;
  s.x = o.x + (dx / d) * out;
  s.z = o.z + (dz / d) * out;
  s.vx *= CRASH.keepSpeed;
  s.vz *= CRASH.keepSpeed;
  s.tumble = Math.round(CRASH.tumbleTime * SIM.tickRate);
  s.crashes++;
  s.airborne = false;
  s.y = world.height(s.x, s.z);
}

/** Pop back up facing downhill, keeping what speed is left. */
function getUp(s: SkierState): void {
  const speed = speedOf(s);
  s.heading = 0;
  s.vx = 0;
  s.vz = speed;
  s.steer = 0;
  s.carveAmount = 0;
  s.immune = Math.round(0.6 * SIM.tickRate);
}

/**
 * Back on the course after falling off: just past the last gate reached (on the shortcut's
 * line if you skipped it via the shortcut, or were heading down it), pointing along the line.
 */
function respawn(s: SkierState, world: World): void {
  const t = world.track;
  const i = s.nextGate - 1;
  let x: number;
  let z: number;
  let dx: number;
  let dz: number;
  if (i < 0) {
    const at = world.routeAt(t.startS, lineHit);
    x = at.x;
    z = at.z;
    dx = at.dx;
    dz = at.dz;
  } else {
    const g = t.gates[i];
    x = g.x + g.dx;
    z = g.z + g.dz;
    dx = g.dx;
    dz = g.dz;
    const r = s.gateResults[i];
    if (g.shortcut !== undefined && (r === GATE_SKIPPED || r === GATE_PENDING)) {
      // On the shortcut (or heading down it): back to its line, a little before where we fell.
      const onSc = world.nearShortcut(g.shortcut, s.x, s.z, lineHit).d < world.nearRoute(s.x, s.z, fenceHit).d;
      if (r === GATE_SKIPPED || onSc) {
        const sc = t.shortcuts[g.shortcut];
        const at = polyAt(sc.path, Math.max(0, world.nearShortcut(g.shortcut, s.x, s.z, lineHit).s - 12), lineHit);
        x = at.x;
        z = at.z;
        dx = at.dx;
        dz = at.dz;
      }
    }
  }
  s.x = x;
  s.z = z;
  s.y = world.height(x, z);
  s.heading = atan2(dx, dz);
  s.vx = dx * CRASH.respawnSpeed;
  s.vz = dz * CRASH.respawnSpeed;
  s.vy = 0;
  s.airborne = false;
  s.tumble = 0;
  s.steer = 0;
  s.carveAmount = 0;
  s.slide = 0;
  s.immune = Math.round(0.6 * SIM.tickRate);
}

/** A gate not crossed between its poles: skipped if its shortcut was taken, pending if that's still open, else missed. */
function settleMiss(s: SkierState, world: World, k: number): void {
  const g = world.track.gates[k];
  let r = GATE_MISSED;
  if (g.shortcut !== undefined) r = s.shortcutsTaken & (1 << g.shortcut) ? GATE_SKIPPED : GATE_PENDING;
  s.gateResults[k] = r;
  if (r === GATE_MISSED) s.missed++;
}

/** Pending gates of any shortcut other than `keep` are now behind us: the shortcut wasn't taken. */
function resolvePending(s: SkierState, world: World, keep: number | undefined): void {
  const gates = world.track.gates;
  for (let k = 0; k < s.nextGate; k++) {
    if (s.gateResults[k] !== GATE_PENDING || gates[k].shortcut === keep) continue;
    s.gateResults[k] = GATE_MISSED;
    s.missed++;
  }
}

/** Gates, shortcuts, split checkpoints and the finish line, judged where the move crosses each line. */
function judgeLines(s: SkierState, world: World, prevX: number, prevZ: number): void {
  const t = world.track;

  // Gates: the first line crossed (forwards, near its centre) among the next few gates.
  const last = Math.min(t.gates.length, s.nextGate + GATE_LOOKAHEAD);
  for (let k = s.nextGate; k < last; k++) {
    const g = t.gates[k];
    gateLine.x = g.x;
    gateLine.z = g.z;
    gateLine.dx = g.dx;
    gateLine.dz = g.dz;
    gateLine.half = world.zones.halfWidth(g.s) + 12;
    if (!crossLine(gateLine, prevX, prevZ, s.x, s.z, cross)) continue;
    for (let j = s.nextGate; j < k; j++) settleMiss(s, world, j); // never reached those
    if (Math.abs(cross.a) <= g.width / 2) s.gateResults[k] = GATE_PASSED;
    else settleMiss(s, world, k);
    s.nextGate = k + 1;
    resolvePending(s, world, g.shortcut);
    break;
  }

  // Shortcuts: crossing the decision line inside a shortcut means you took it.
  for (let i = 0; i < t.shortcuts.length; i++) {
    if (s.shortcutsTaken & (1 << i)) continue;
    if (!crossLine(t.shortcuts[i].decide, prevX, prevZ, s.x, s.z, cross)) continue;
    s.shortcutsTaken |= 1 << i;
    for (let k = 0; k < t.gates.length; k++) {
      if (t.gates[k].shortcut === i && s.gateResults[k] === GATE_PENDING) s.gateResults[k] = GATE_SKIPPED;
    }
  }

  if (s.nextCheckpoint < t.checkpoints.length && crossLine(t.checkpoints[s.nextCheckpoint], prevX, prevZ, s.x, s.z, cross)) {
    s.splits.push((s.tick - 1 + cross.f) * DT + s.missed * RACE.missedGatePenalty);
    s.nextCheckpoint++;
  }

  if (!s.finished && crossLine(t.finish, prevX, prevZ, s.x, s.z, cross)) {
    // Gates never reached count as missed (or skipped via a taken shortcut).
    while (s.nextGate < t.gates.length) settleMiss(s, world, s.nextGate++);
    resolvePending(s, world, undefined);
    s.finished = true;
    s.finishTime = (s.tick - 1 + cross.f) * DT;
  }
}
