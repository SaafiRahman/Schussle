// Skier simulation: one fixed tick at a time, deterministic, no Three.js.
// Coordinates: x across the slope, z downhill, heading 0 = straight downhill,
// direction = (sin h, cos h). Positive steer means "right on screen" (towards -x).
import { SIM, SKI, TERRAIN } from '../config.ts';
import { clamp, cos, sin, wrapAngle } from './math.ts';
import { gradient } from './terrain.ts';

export const INPUT = { LEFT: 1, RIGHT: 2, TUCK: 4, CARVE: 8 } as const;

export const DT = 1 / SIM.tickRate;

export interface SkierState {
  x: number;
  z: number;
  vx: number; // planar velocity
  vz: number;
  heading: number;
  steer: number; // smoothed steering, -1 (left) … 1 (right)
  tuck: boolean;
  carve: boolean;
  carveAmount: number; // 0…1, ramps up while carve is held so taps are gentle
  slide: number; // signed sideways speed relative to the skis (m/s)
  skidding: boolean;
  started: boolean;
  finished: boolean;
  tick: number; // ticks since the start
  finishTime: number; // seconds, with sub-tick precision; -1 until finished
}

export function createState(): SkierState {
  return {
    x: 0,
    z: TERRAIN.startZ - 2,
    vx: 0,
    vz: 0,
    heading: 0,
    steer: 0,
    tuck: false,
    carve: false,
    carveAmount: 0,
    slide: 0,
    skidding: false,
    started: false,
    finished: false,
    tick: 0,
    finishTime: -1,
  };
}

export function copyState(dst: SkierState, src: SkierState): void {
  Object.assign(dst, src);
}

export function speedOf(s: SkierState): number {
  return Math.sqrt(s.vx * s.vx + s.vz * s.vz);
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
 * Theoretical top speed (m/s) pointing straight down the base-grade slope, where the
 * slope's push equals drag + friction. Real top speed varies a little with the bumps.
 */
export function topSpeed(tuck: boolean): number {
  const push = SKI.downhillAccel * (tuck ? SKI.tuckAccelMul : 1) - SKI.snowFriction;
  return Math.sqrt(push / (SKI.drag * (tuck ? SKI.tuckDragMul : 1)));
}

const grad = { x: 0, z: 0 };

export function step(s: SkierState, input: number): void {
  if (!s.started) {
    if (input === 0) return; // frozen at the gate until the first input
    s.started = true;
  }
  s.tick++;
  if (s.finished) input = INPUT.CARVE; // auto-brake after the finish line

  const left = (input & INPUT.LEFT) !== 0;
  const right = (input & INPUT.RIGHT) !== 0;
  s.tuck = (input & INPUT.TUCK) !== 0;
  s.carve = (input & INPUT.CARVE) !== 0;
  if (s.carve) s.tuck = false;

  // Steering: ramp towards the target so taps give small corrections.
  const target = (right ? 1 : 0) - (left ? 1 : 0);
  const rate = target === 0 ? SKI.steerReturn : SKI.steerRise;
  s.steer += clamp(target - s.steer, -rate * DT, rate * DT);
  // Carve builds up over carveRise seconds and fades over carveRelease.
  const carveRate = s.carve ? 1 / SKI.carveRise : 1 / SKI.carveRelease;
  s.carveAmount += clamp((s.carve ? 1 : 0) - s.carveAmount, -carveRate * DT, carveRate * DT);
  const carve = s.carveAmount;

  const speed = speedOf(s);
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

  // Slope pushes along the skis by how aligned they are with the fall line.
  gradient(s.x, s.z, grad);
  const along = -(grad.x * dx + grad.z * dz);
  let push = (SKI.downhillAccel * along) / TERRAIN.grade;
  if (s.tuck && push * (vf !== 0 ? vf : 1) > 0) push *= SKI.tuckAccelMul; // tuck helps whichever way you're going
  vf += push * DT;

  // Drag (∝ speed²), snow friction, carve brake.
  const dragK = s.tuck ? SKI.drag * SKI.tuckDragMul : SKI.drag;
  vf -= dragK * speed * vf * DT;
  const decel = SKI.snowFriction + SKI.carveBrake * carve;
  vf -= Math.sign(vf) * Math.min(Math.abs(vf), decel * DT);

  // Grip: redirect sideways motion into forward motion, up to the grip limit.
  const absVs = Math.abs(vs);
  const switchMul = vf < 0 ? SKI.switchGripMul : 1;
  const grip = SKI.gripAccel * (1 + (SKI.carveGripMul - 1) * carve) * switchMul * DT;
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

  const prevZ = s.z;
  s.x += s.vx * DT;
  s.z += s.vz * DT;

  // Fence at the edge of the world.
  if (s.x > TERRAIN.hardLimit || s.x < -TERRAIN.hardLimit) {
    s.x = clamp(s.x, -TERRAIN.hardLimit, TERRAIN.hardLimit);
    s.vx = 0;
  }

  const finishZ = TERRAIN.startZ + TERRAIN.courseLength;
  if (!s.finished && prevZ < finishZ && s.z >= finishZ) {
    s.finished = true;
    const frac = (finishZ - prevZ) / (s.z - prevZ);
    s.finishTime = (s.tick - 1 + frac) * DT;
  }
}
