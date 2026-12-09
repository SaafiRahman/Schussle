// Skier simulation: one fixed tick at a time, deterministic, no Three.js.
// Coordinates: x across the slope, z downhill, heading 0 = straight downhill,
// direction = (sin h, cos h). Positive steer means "right on screen" (towards -x).
import { SIM, SKI, TERRAIN } from '../config.ts';
import { clamp, cos, lerp, sin, wrapAngle } from './math.ts';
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

  const speed = speedOf(s);
  let turnRate = lerp(SKI.turnRateSlow, SKI.turnRateFast, clamp(speed / SKI.turnSpeedRef, 0, 1));
  if (s.tuck) turnRate *= SKI.tuckSteerMul;
  if (s.carve) turnRate *= SKI.carveTurnMul;
  s.heading = wrapAngle(s.heading - s.steer * turnRate * DT);

  const dx = sin(s.heading);
  const dz = cos(s.heading);
  const nx = dz; // perpendicular to the skis
  const nz = -dx;

  // Split velocity into along-ski (forward) and across-ski (slide) parts.
  let vf = s.vx * dx + s.vz * dz;
  let vs = s.vx * nx + s.vz * nz;

  // Slope pushes along the skis by how aligned they are with the fall line.
  gradient(s.x, s.z, grad);
  const along = -(grad.x * dx + grad.z * dz);
  let push = (SKI.downhillAccel * along) / TERRAIN.grade;
  if (s.tuck && push > 0) push *= SKI.tuckAccelMul;
  vf += push * DT;

  // Drag (∝ speed²), snow friction, carve brake.
  const dragK = s.tuck ? SKI.drag * SKI.tuckDragMul : SKI.drag;
  vf -= dragK * speed * vf * DT;
  const decel = SKI.snowFriction + (s.carve ? SKI.carveBrake : 0);
  vf -= Math.sign(vf) * Math.min(Math.abs(vf), decel * DT);

  // Grip: redirect sideways motion into forward motion, up to the grip limit.
  const absVs = Math.abs(vs);
  const grip = SKI.gripAccel * (s.carve ? SKI.carveGripMul : 1) * DT;
  let rest = absVs - Math.min(absVs, grip);
  if (vf > 0) vf = Math.sqrt(vf * vf + SKI.gripEfficiency * (absVs * absVs - rest * rest));
  // Anything left over is a skid: it bleeds off and drags the skier down.
  if (rest > 0) {
    rest -= Math.min(rest, SKI.skidBrake * DT);
    vf -= Math.min(vf > 0 ? vf : 0, SKI.skidDrag * rest * DT);
  }
  vs = vs < 0 ? -rest : rest;
  if (vf < 0) vf = 0; // no skiing backwards: point downhill to get going again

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
