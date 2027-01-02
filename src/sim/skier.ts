// Skier simulation: one fixed tick at a time, deterministic, no Three.js.
// Coordinates: x across the slope, z downhill, y up; heading 0 = straight downhill,
// direction = (sin h, cos h). Positive steer means "right on screen" (towards -x).
import { AIR, CRASH, FINISH_STOP, GATES, SIM, SKI, SNOW, STORM } from '../config.ts';
import { atan2, clamp, cos, sin, wrapAngle } from './math.ts';
import { crossLine, newHit, type World } from './world.ts';
import type { Line } from '../track/types.ts';

// RESPAWN is sent for one tick when you press 'back to last gate' (recorded like any input).
// FLY the same, for going back at the speed you had there (a player's idea, 2026-12-31): never in a run from before it.
export const INPUT = { LEFT: 1, RIGHT: 2, TUCK: 4, CARVE: 8, RESPAWN: 16, FLY: 32 } as const;

export const DT = 1 / SIM.tickRate;

export const GATE_PASSED = 1;

/** One moment of your run. Never changed once made (states share them). */
type Moment = Readonly<Pick<SkierState, 'x' | 'y' | 'z' | 'vx' | 'vz' | 'vy' | 'heading' | 'steer' | 'carveAmount' | 'slide' | 'airborne' | 'airTicks' | 'boostTicks' | 'landGain' | 'immune' | 'tuck' | 'carve' | 'skidding'>>;
/** Your last moments, newest first. A list, so that copies of a state can each go on from the same past. */
type Trail = { at: Moment; before: Trail | null; n: number };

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
  boostTicks: number; // ticks of boost carry left after a boosted landing (drag reduced, fading out)
  landImpact: number; // impact speed (m/s) of the last landing, for camera shake
  landTick: number; // tick of the last landing
  tumble: number; // ticks of tumbling left (0 = in control)
  immune: number; // ticks of crash immunity left after getting back up
  crashes: number;
  crashTick: number; // tick of the last crash (−1 = none since the start or a respawn), and for drawing it:
  crashHeading: number; // where you were pointing
  crashX: number; // which way you were thrown (world, unit length)
  crashZ: number;
  crashDrop: number; // how high above the snow you were (m)
  zaps: number; // times struck by lightning (each one also counts as a crash)
  charge: number; // ticks of lightning built up in the air (Track.lightning)
  falling: number; // ticks of falling off a cliff left before the respawn (0 = not falling)
  falls: number;
  pits: number; // hard landings in a gap jump's pit (generator 16 tracks)
  started: boolean;
  finished: boolean;
  tick: number; // ticks since the start
  finishTime: number; // seconds without penalties, sub-tick precision; -1 until finished
  nextGate: number;
  gateResults: number[]; // per gate: 0 = not passed yet, GATE_PASSED
  shortcutsTaken: number; // bitmask: bit i set = took shortcut i
  missed: number; // gates missed this run (each one voided the run until you went back)
  voided: boolean; // missed a gate and haven't gone back yet: the run won't count
  respawns: number; // times you went back to the last gate
  trail: Trail | null;
  runUp: readonly Moment[] | null; // the last second up to the last gate, ending as you went through it
  hold: number; // ticks of that still to watch after flying back, before you steer (the clock runs: that's the penalty)
  nextCheckpoint: number;
  splits: number[]; // time (s) at each checkpoint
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
    boostTicks: 0,
    landImpact: 0,
    landTick: -1,
    tumble: 0,
    immune: 0,
    crashes: 0,
    crashTick: -1,
    crashHeading: 0,
    crashX: 0,
    crashZ: -1,
    crashDrop: 0,
    zaps: 0,
    charge: 0,
    falling: 0,
    falls: 0,
    pits: 0,
    started: false,
    finished: false,
    tick: 0,
    finishTime: -1,
    nextGate: 0,
    gateResults: t.gates.map(() => 0),
    shortcutsTaken: 0,
    missed: 0,
    voided: false,
    respawns: 0,
    trail: null,
    runUp: null,
    hold: 0,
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

/** Current race time in seconds (sub-tick precise once finished). No penalties: every gate is mandatory. */
export function raceTime(s: SkierState): number {
  return s.finished ? s.finishTime : s.tick * DT;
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
const GATE_LOOKAHEAD = 8; // later gates whose lines count: crossing one before passing the next gate = you missed it

export function step(s: SkierState, input: number, world: World): void {
  if (!s.started) {
    if ((input & ~(INPUT.RESPAWN | INPUT.FLY)) === 0) return; // frozen at the start until the first real input
    s.started = true;
  }
  s.tick++;
  if (s.hold > 0 && !(input & INPUT.RESPAWN)) {
    s.hold--;
    showRunUp(s);
    return;
  }
  if (input & (INPUT.RESPAWN | INPUT.FLY) && !s.finished) {
    // Back to the last gate passed (clock keeps running); a missed gate is ahead of you again.
    s.falling = 0;
    s.hold = 0;
    s.respawns++;
    s.voided = false;
    respawn(s, world);
    if (!(input & INPUT.RESPAWN) && s.runUp) { // … as you went through it, after watching how you got there
      s.hold = Math.round(CRASH.flyHold * SIM.tickRate);
      for (const m of s.runUp) note(s, m); // (the next gate may be less than a second away)
      showRunUp(s);
    }
    return;
  }
  if (s.finished) input = speedOf(s) > 0.5 ? INPUT.CARVE : 0; // pulling up (finishStep)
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
  else if (s.finished) finishStep(s, speed, world);
  else if (s.airborne) airStep(s, speed);
  else groundStep(s, speed, world);

  // Move.
  const prevX = s.x;
  const prevZ = s.z;
  s.x += s.vx * DT;
  s.z += s.vz * DT;
  // Sunday storms: wind carries you sideways, or speeds you up or slows you down along the course.
  // A tuck cuts through it (stand up to catch one from behind), a jump hands you over to it.
  if (!s.finished && s.falling === 0 && world.windAt(s.x, s.z, wind)) {
    const k = (s.airborne ? STORM.windAir : 1) * (s.tuck ? STORM.windTuck : 1) * DT;
    s.x += wind.x * k;
    s.z += wind.z * k;
    if (s.tumble === 0) {
      // In your face: weaker the slower you go, so it never stops you or blows you back up the hill.
      const helped = s.vx * wind.ax + s.vz * wind.az;
      const f = helped >= 0 ? k : k * Math.min(1, speedOf(s) / STORM.headwindFull);
      s.vx += wind.ax * f;
      s.vz += wind.az * f;
    }
  }
  verticalStep(s, world, speedOf(s), prevX, prevZ);

  if (s.falling > 0) {
    s.falling--;
    if (s.falling === 0) respawn(s, world);
    return; // nothing is judged while falling
  }
  // Past a cliff edge = falling off, but only over a real hole: ground more than dropDepth below the
  // nearest piste. (Behind some edges the valley wall rises again: landing there isn't a fall.)
  // In the air: once you've sunk below the nearest piste (minus airFallDepth), your flight is
  // projected ahead, and you only fall if you'd land in a hole (or not within maxAirLook). So a
  // jump across a gap, or across the inside of a bend onto the next part of the course, isn't reset.
  if (world.beyondEdge(s.x, s.z) > CRASH.fallMargin) {
    const piste = pisteLevel(s, world);
    const off = s.airborne
      ? s.y < piste - CRASH.airFallDepth && landsInHole(s, world)
      : world.height(s.x, s.z) < piste - CRASH.dropDepth;
    if (off) {
      s.falling = Math.round(CRASH.fallTime * SIM.tickRate);
      s.falls++;
      s.tumble = 0;
      return;
    }
  }

  if (s.tumble > 0) {
    s.tumble--;
    if (s.tumble === 0) getUp(s, world);
  } else if (s.immune > 0) s.immune--;
  else checkCollisions(s, world);
  if (world.track.lightning) stormCharge(s, world.track.lightning.air, world);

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

const wind = { x: 0, z: 0, ax: 0, az: 0 };

/** Lightning finds whoever stays in the air: the charge builds up while you fly and drains fast on the snow
 * (a quick touch-down between two flights isn't enough). Full: struck, and down you go like any other crash. */
function stormCharge(s: SkierState, limit: number, world: World): void {
  if (s.finished || s.tumble > 0) s.charge = 0;
  else if (s.airborne) s.charge++;
  else s.charge = Math.max(0, s.charge - STORM.chargeDrain);
  if (s.charge < limit) return;
  const speed = speedOf(s);
  s.charge = 0;
  s.zaps++;
  s.crashes++;
  s.crashTick = s.tick;
  s.crashHeading = s.heading;
  s.crashX = speed > 0 ? s.vx / speed : 0;
  s.crashZ = speed > 0 ? s.vz / speed : 1;
  s.vx *= STORM.strikeKeep;
  s.vz *= STORM.strikeKeep;
  s.tumble = Math.round(CRASH.tumbleTime * SIM.tickRate);
  s.airborne = false;
  const ground = world.height(s.x, s.z);
  s.crashDrop = Math.max(0, s.y - ground);
  s.y = ground;
}

const pisteHit = newHit();
/** Height of the course centre nearest to the skier (the level a jump across a gap must hold). */
/** Off the mountain at (x, z): past an edge, over ground well below the nearest piste. */
function isHole(x: number, z: number, world: World): boolean {
  if (world.beyondEdge(x, z) <= CRASH.fallMargin) return false;
  const near = world.nearRoute(x, z, pisteHit);
  return world.height(x, z) < world.height(near.x, near.z) - CRASH.dropDepth;
}

/** Follows your flight (no air drag, so it's exact unless you steer) to where you'd land: true if
 * that's a hole, or you wouldn't land within CRASH.maxAirLook seconds. */
function landsInHole(s: SkierState, world: World): boolean {
  let x = s.x, z = s.z, y = s.y, vy = s.vy;
  const n = Math.round(CRASH.maxAirLook * SIM.tickRate);
  for (let k = 0; k < n; k++) {
    x += s.vx * DT;
    z += s.vz * DT;
    vy -= AIR.gravity * DT;
    y += vy * DT;
    if (y <= world.height(x, z)) return isHole(x, z, world);
  }
  return true;
}

function pisteLevel(s: SkierState, world: World): number {
  const near = world.nearRoute(s.x, s.z, pisteHit);
  return world.height(near.x, near.z);
}

/** On the snow: slope push, drag, friction, grip and skids. */
function groundStep(s: SkierState, speed: number, world: World): void {
  const carve = s.carveAmount;
  // Banked corners (generator 16): the berm holds you, so you can turn tighter and grip harder.
  const bank = world.bank(s.x, s.z);
  let turn = s.steer * turnRateFor(speed, s.tuck, carve) * (bank > 0 ? 1 + (SKI.bermTurnMul - 1) * bank : 1);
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

  // Slope pushes along the skis by how aligned they are with the fall line. Capped at
  // SKI.maxPushGrade: at a cliff lip the slope under you is the cliff face (dozens of times
  // steeper than any piste), which would add 100+ m/s in one tick and catapult you.
  world.gradient(s.x, s.z, grad);
  const along = clamp(-(grad.x * dx + grad.z * dz), -SKI.maxPushGrade, SKI.maxPushGrade);
  let push = (SKI.downhillAccel * along) / SKI.refGrade;
  if (s.tuck && push * (vf !== 0 ? vf : 1) > 0) push *= SKI.tuckAccelMul; // tuck helps whichever way you're going
  vf += push * DT;

  // Drag (∝ speed²), snow friction, carve brake.
  let dragK = (s.tuck ? SKI.drag * SKI.tuckDragMul : SKI.drag) * snow.drag;
  if (s.boostTicks > 0) {
    // Boost carry after a jump: less drag, fading back to normal, so the landing boost lasts.
    const left = s.boostTicks / (AIR.boostCarry * SIM.tickRate);
    dragK *= 1 - (1 - AIR.boostDragMul) * left;
    s.boostTicks--;
  }
  vf -= dragK * speed * vf * DT;
  const decel = snow.friction + SKI.carveBrake * carve;
  vf -= Math.sign(vf) * Math.min(Math.abs(vf), decel * DT);

  // Grip: redirect sideways motion into forward motion, up to the grip limit.
  const absVs = Math.abs(vs);
  const switchMul = vf < 0 ? SKI.switchGripMul : 1;
  let grip = SKI.gripAccel * snow.grip * (1 + (SKI.carveGripMul - 1) * carve) * switchMul * DT;
  if (bank > 0) grip *= 1 + (SKI.bermGripMul - 1) * bank;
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

/** Past the finish line: steer for the middle of the piste and pull up with a hockey stop, then stand there. */
function finishStep(s: SkierState, speed: number, world: World): void {
  // Braking harder if there isn't room to stop before a tree or an edge (v² = 2 × brake × distance).
  const room = speed > 0 ? Math.max(0.5, clearAhead(s, s.vx / speed, s.vz / speed, world) - 1) : 1;
  const left = Math.max(0, speed - clamp((speed * speed) / (2 * room), FINISH_STOP.brake, FINISH_STOP.hardBrake) * DT);
  if (s.airborne) s.airTicks++;
  s.boostTicks = 0;
  s.slide = 0;
  s.skidding = false;
  if (left === 0) {
    s.vx = s.vz = 0;
    s.steer = 0;
    return;
  }
  const near = world.nearRoute(s.x, s.z, fenceHit);
  const aim = world.routeAt(near.s + FINISH_STOP.aimAhead, lineHit);
  const dir = turnTowards(atan2(s.vx, s.vz), atan2(aim.x - s.x, aim.z - s.z), FINISH_STOP.aimTurn * DT);
  s.vx = sin(dir) * left;
  s.vz = cos(dir) * left;
  // Skis along the way you're going, then swung across it (to the side they already lean to).
  const side = wrapAngle(s.heading - dir) >= 0 ? 1 : -1;
  const across = left < FINISH_STOP.sideFrom;
  s.heading = turnTowards(s.heading, across ? dir + side * FINISH_STOP.sideAngle : dir, FINISH_STOP.sideTurn * DT);
  s.steer = across ? -side * Math.min(1, left / 4) : 0;
  s.slide = s.vx * cos(s.heading) - s.vz * sin(s.heading);
  s.skidding = !s.airborne && Math.abs(s.slide) > SKI.skidThreshold;
}

/** Metres of clear snow ahead in direction (dx, dz), up to FINISH_STOP.lookAhead: no trees, rocks or edges. */
function clearAhead(s: SkierState, dx: number, dz: number, world: World): number {
  for (let d = 1.5; d < FINISH_STOP.lookAhead; d += 1.5) {
    const x = s.x + dx * d;
    const z = s.z + dz * d;
    let hit = world.beyondEdge(x, z) > 0;
    world.forNearbyObstacles(x, z, (o) => {
      const r = o.r + CRASH.skierRadius + 0.6;
      if ((o.x - x) ** 2 + (o.z - z) ** 2 < r * r) hit = true;
    });
    if (hit) return d - 1.5;
  }
  return FINISH_STOP.lookAhead;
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
function verticalStep(s: SkierState, world: World, speed: number, prevX: number, prevZ: number): void {
  const ground = world.height(s.x, s.z);
  if (!s.airborne) {
    // Leave the ground only if it falls away faster than gravity would pull us down. Over
    // bumps the legs soak up part of the upward speed (kickers keep their full launch).
    // In mogul fields the take-off speed is capped: a little hop off each crest.
    // Off anything but a kicker, the launch is capped at AIR.maxNaturalLaunch: cresting a steep
    // wall or landing on rising ground beside a cliff mustn't throw you into the sky.
    const m = world.moguls(s.x, s.z);
    const kicker = world.onKicker(s.x, s.z);
    let vy = s.vy > 0 && AIR.absorb > 0 && !kicker ? Math.max(0, s.vy - AIR.absorb) : s.vy;
    if (!kicker) vy = Math.min(vy, AIR.maxNaturalLaunch);
    if (m > 0.5) vy = Math.min(vy, AIR.mogulHop);
    else if (vy > AIR.rollerHop && world.rollers(s.x, s.z) > 0.5) vy = AIR.rollerHop;
    const ballistic = s.y + vy * DT - 0.5 * AIR.gravity * DT * DT;
    if (s.tumble === 0 && ground < ballistic - AIR.stickGap) {
      s.airborne = true;
      s.y = ballistic;
      s.vy = vy - AIR.gravity * DT;
      s.airTicks = 0;
      return;
    }
    // Following the ground: vertical speed is how fast the ground rose under us this tick. A
    // sudden step (a kicker's back face, a drop's edge, a steep valley wall, being pushed back
    // by the fence) would turn into a huge upward speed and fling you into the sky on the next
    // take-off. So it can't be more than the slope under you gives at your speed (capped at
    // AIR.maxClimbSlope), plus a little slack. Steps are still climbed, just without the launch.
    // The slope is taken at both ends of this tick's move (the steeper one), so smooth bumps
    // and ramps are never cut short; only steps steeper than any slope around them are.
    let vyGround = (ground - s.y) / DT;
    if (vyGround > AIR.climbSlack) {
      world.gradient(s.x, s.z, grad);
      let climb = grad.x * s.vx + grad.z * s.vz; // dh/dt from the slope along the direction of travel
      world.gradient(prevX, prevZ, grad);
      climb = Math.max(climb, grad.x * s.vx + grad.z * s.vz);
      vyGround = Math.min(vyGround, clamp(climb, 0, speed * AIR.maxClimbSlope) + AIR.climbSlack);
    }
    s.vy = vyGround;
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
  const mogul = world.moguls(s.x, s.z) > 0.5 || world.rollers(s.x, s.z) > 0.5; // mogul and roller hops: no boost, soft landings
  if (mogul) s.landImpact *= 0.3;
  const pit = world.inPit(s.x, s.z); // came up short on a gap jump: a hard landing in the pit
  if (pit) s.pits++;
  const k = pit ? AIR.pitLandMul : !mogul && air >= AIR.boostMinAir ? 1 + Math.min(AIR.maxBoost, AIR.landBoost + AIR.boostPerAirSecond * (air - AIR.boostMinAir)) : 1;
  s.vx *= k;
  s.vz *= k;
  // Landing on rising ground (a wall) mustn't bounce you back up: you keep at most a small hop.
  s.vy = Math.min(groundDrop * -speed * k, AIR.maxNaturalLaunch);
  s.landGain = speed * (k - 1);
  s.boostTicks = k > 1 ? Math.round(AIR.boostCarry * SIM.tickRate) : 0;
}

function checkCollisions(s: SkierState, world: World): void {
  let hit: { x: number; z: number; r: number } | null = null;
  world.forNearbyObstacles(s.x, s.z, (o) => {
    if (hit) return;
    const dx = s.x - o.x;
    const dz = s.z - o.z;
    let rr = o.r + CRASH.skierRadius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return;
    // Height of your skis above the obstacle's own base (not the snow under you, which can be
    // far lower over a drop or higher on a slope).
    const above = s.y - world.height(o.x, o.z);
    const tall = o.top ?? o.h;
    if (above >= tall) return; // cleared it
    if (o.kind === 'rock' && o.top !== undefined && above > 0) {
      // Rocks are domes: rounded off towards the top, as they're drawn.
      const k = above / tall;
      rr = o.r * Math.sqrt(1 - k * k) + CRASH.skierRadius * (1 - CRASH.treeTipShrink * k);
      if (d2 >= rr * rr) return;
    }
    if (o.kind === 'tree' && above > 0) {
      // Trees are cones: the hitbox narrows towards the top, so you can skim past a tree in the air.
      const top = tall * CRASH.treeHitHeight;
      if (above >= top) return;
      rr = o.r * (1 - above / top) + CRASH.skierRadius * (1 - (CRASH.treeTipShrink * above) / top);
      if (d2 >= rr * rr) return;
    }
    hit = o;
  });
  if (!hit) return;
  const o: { x: number; z: number; r: number } = hit;
  // Push out of the obstacle.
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
  const nx = dx / d;
  const nz = dz / d;
  const speed = speedOf(s);
  // Velocity along the side of the obstacle (what's left once the part going into it is gone).
  let side = s.vx * nz - s.vz * nx;
  if (speed < CRASH.minSpeed) {
    // Slow: no crash. Slide round it, on the side you're already heading for (or steering to).
    const dir = side > 0.05 ? 1 : side < -0.05 ? -1 : s.steer * nz < 0 ? 1 : s.steer * nz > 0 ? -1 : 1;
    side = dir * Math.max(Math.abs(side), CRASH.nudgeSpeed);
    s.vx = nz * side;
    s.vz = -nx * side;
    s.heading = turnTowards(s.heading, atan2(s.vx, s.vz), CRASH.nudgeTurn * DT);
    if (!s.airborne) s.y = world.height(s.x, s.z);
    return;
  }
  // Crash: thrown back off it, sliding a little along its side, and down you go.
  side *= CRASH.keepSpeed;
  const back = Math.max(CRASH.bounceMin, speed * CRASH.bounce);
  s.vx = nz * side + nx * back;
  s.vz = -nx * side + nz * back;
  s.crashTick = s.tick;
  s.crashHeading = s.heading;
  s.crashX = nx;
  s.crashZ = nz;
  s.tumble = Math.round(CRASH.tumbleTime * SIM.tickRate);
  s.crashes++;
  s.airborne = false;
  const ground = world.height(s.x, s.z);
  s.crashDrop = Math.max(0, s.y - ground);
  s.y = ground;
}

function turnTowards(from: number, to: number, most: number): number {
  return wrapAngle(from + clamp(wrapAngle(to - from), -most, most));
}

/** Pop back up facing downhill (the snow under you, leaning towards the course), and push off. */
function getUp(s: SkierState, world: World): void {
  const speed = Math.max(speedOf(s), CRASH.getUpSpeed);
  const near = world.nearRoute(s.x, s.z, fenceHit);
  const course = world.routeAt(near.s, lineHit);
  world.gradient(s.x, s.z, grad);
  const steep = Math.sqrt(grad.x * grad.x + grad.z * grad.z);
  const k = steep > 1e-6 ? Math.min(1, steep / SKI.refGrade) / steep : 0; // the flatter it is, the more the course decides
  s.heading = atan2(course.dx * 0.7 - grad.x * k, course.dz * 0.7 - grad.z * k);
  s.vx = sin(s.heading) * speed;
  s.vz = cos(s.heading) * speed;
  s.steer = 0;
  s.carveAmount = 0;
  s.immune = Math.round(0.6 * SIM.tickRate);
}

function note(s: SkierState, at: Moment): void {
  s.trail = { at, before: s.trail, n: (s.trail?.n ?? 0) + 1 };
  if (s.trail.n % 64) return;
  let t: Trail | null = s.trail; // now and then: forget what's long gone
  for (let i = 0; i < 300 && t; i++) t = t.before;
  if (t) t.before = null;
}
/** Flying back: where you were, `hold` ticks before the gate. The last one is the gate itself, and from there you ski. */
function showRunUp(s: SkierState): void {
  const r = s.runUp!;
  Object.assign(s, r[Math.max(0, r.length - 1 - s.hold)]);
}

/** Back on the course after falling off: just past the last gate passed, pointing along the course. */
function respawn(s: SkierState, world: World): void {
  s.trail = null; // (you jump: what was before doesn't lead here)
  const t = world.track;
  const i = s.nextGate - 1;
  if (i < 0) {
    const at = world.routeAt(t.startS, lineHit);
    placeAt(s, world, at.x, at.z, at.dx, at.dz);
  } else {
    const g = t.gates[i];
    placeAt(s, world, g.x + g.dx, g.z + g.dz, g.dx, g.dz);
  }
}

function placeAt(s: SkierState, world: World, x: number, z: number, dx: number, dz: number): void {
  s.x = x;
  s.z = z;
  s.y = world.height(x, z);
  s.heading = atan2(dx, dz);
  s.vx = dx * CRASH.respawnSpeed;
  s.vz = dz * CRASH.respawnSpeed;
  s.vy = 0;
  s.airborne = false;
  s.airTicks = 0;
  s.charge = 0;
  s.tumble = 0;
  s.crashTick = -1;
  s.steer = 0;
  s.carveAmount = 0;
  s.slide = 0;
  s.boostTicks = 0;
  s.immune = Math.round(0.6 * SIM.tickRate);
}

/** Gates, shortcuts, split checkpoints and the finish line, judged where the move crosses each line. */
function judgeLines(s: SkierState, world: World, prevX: number, prevZ: number): void {
  const t = world.track;
  const { x, y, z, vx, vz, vy, heading, steer, carveAmount, slide, airborne, airTicks, boostTicks, landGain, immune, tuck, carve, skidding } = s;
  note(s, { x, y, z, vx, vz, vy, heading, steer, carveAmount, slide, airborne, airTicks, boostTicks, landGain, immune, tuck, carve, skidding });

  // Gates, in order: the next gate's line crossed between its poles = passed. Crossing it outside
  // the poles, or crossing a later gate's line first, = missed: the run is void until you go back
  // to the last gate (nothing is judged meanwhile).
  const last = s.voided ? 0 : Math.min(t.gates.length, s.nextGate + GATE_LOOKAHEAD);
  for (let k = s.nextGate; k < last; k++) {
    const g = t.gates[k];
    gateLine.x = g.x;
    gateLine.z = g.z;
    gateLine.dx = g.dx;
    gateLine.dz = g.dz;
    gateLine.half = world.zones.halfWidth(g.s) + 12;
    if (!crossLine(gateLine, prevX, prevZ, s.x, s.z, cross)) continue;
    if (k === s.nextGate && Math.abs(cross.a) <= g.width / 2 + GATES.grace) {
      s.gateResults[k] = GATE_PASSED;
      s.nextGate++;
      s.runUp = null;
      if (s.tumble === 0) { // (not into a crash again)
        const run: Moment[] = [];
        for (let m = s.trail; m && run.length <= CRASH.flyHold * SIM.tickRate; m = m.before) run.push(m.at);
        s.runUp = run.reverse();
      }
    } else {
      s.missed++;
      s.voided = true;
      return; // nothing else counts on the move that missed
    }
    break;
  }

  // Shortcuts: crossing the decision line inside a shortcut means you took it (for the HUD).
  for (let i = 0; i < t.shortcuts.length; i++) {
    if (s.shortcutsTaken & (1 << i)) continue;
    if (crossLine(t.shortcuts[i].decide, prevX, prevZ, s.x, s.z, cross)) s.shortcutsTaken |= 1 << i;
  }

  if (!s.voided && s.nextCheckpoint < t.checkpoints.length && crossLine(t.checkpoints[s.nextCheckpoint], prevX, prevZ, s.x, s.z, cross)) {
    s.splits.push((s.tick - 1 + cross.f) * DT);
    s.nextCheckpoint++;
  }

  if (!s.finished && crossLine(t.finish, prevX, prevZ, s.x, s.z, cross)) {
    if (s.nextGate < t.gates.length && !s.voided) {
      s.missed++; // a gate still to pass: the run is void
      s.voided = true;
    }
    s.finished = true;
    s.finishTime = (s.tick - 1 + cross.f) * DT;
  }
}
