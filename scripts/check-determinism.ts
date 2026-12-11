// Headless checks, run with `npm run check`:
//  1. Replay: the bot skis a generated track, its inputs are RLE-encoded and replayed;
//     the finish time must match exactly.
//  2. Feel numbers on a plain test slope: top speeds, turns, braking, backwards, jumps.
import { INPUT, createState, raceTime, speedOf, step, turnRateFor } from '../src/sim/skier.ts';
import { decodeRLE, encodeRLE } from '../src/sim/replay.ts';
import { createWorld, type World } from '../src/sim/world.ts';
import { generateValidated } from '../src/gen/generate.ts';
import { runBot } from '../src/gen/bot.ts';
import type { Jump, Track } from '../src/track/types.ts';

/** A straight, smooth slope with nothing on it (plus optional jumps), for clean feel numbers. */
function testWorld(jumps: Jump[] = []): World {
  const n = 420;
  const z: number[] = [];
  for (let i = 0; i < n; i++) z.push(-100 + i * 5);
  const line = (lz: number) => ({ x: 0, z: lz, dx: 0, dz: 1, half: 60 });
  const track: Track = {
    format: 2,
    generatorVersion: 0,
    date: 'test',
    seed: 1,
    reroll: 0,
    settings: { weekday: 1, difficulty: 0, targetSeconds: 30, twist: 'none' },
    terrain: {
      seed: 1, grade: 0.3, pisteHalfWidth: 60, bank: 10, pisteNoise: 0, offPisteNoise: 0, noiseCell: 50,
      detailNoise: 0, detailCell: 10, valleyCurve: 0, valleyHalfWidth: 500, wallSteepness: 0, shoulder: 10, dropDepth: 60,
      mogulHeight: 0, mogulSpacing: 5, ridgeShoulder: 1.5, chuteWall: 0,
    },
    route: { step: 5, x: new Array(n).fill(0), z },
    sections: [],
    startS: 100,
    finishS: 1900,
    start: line(0),
    finish: line(1800),
    gates: [],
    jumps,
    shortcuts: [],
    obstacles: [],
    ice: [],
    checkpoints: [],
    edges: [],
    zones: [],
    bot: { time: 0, gates: 0 },
  };
  return createWorld(track);
}

// --- 1. Replay of a bot run on a real generated track.
const date = process.argv[2] ?? '2026-12-12'; // default: a Saturday, long and hard (pass a date to check another day)
const { track } = generateValidated(date);
const world = createWorld(track);
const bot = runBot(world, 120);
const rle = encodeRLE(bot.inputs);
const replay = createState(world);
for (const m of decodeRLE(rle)) if (!replay.finished) step(replay, m, world);
const a = bot.state;
console.log(`Bot on ${date}: finished=${a.finished} time=${raceTime(a).toFixed(4)} s, gates ${a.nextGate}/${a.gateResults.length}, missed ${a.missed}, crashes ${a.crashes}`);
console.log(`Replay:            finished=${replay.finished} time=${raceTime(replay).toFixed(4)} s (RLE: ${rle.length} numbers)`);
const same = a.finished && a.tick === replay.tick && a.finishTime === replay.finishTime && a.x === replay.x && a.vz === replay.vz;

// --- 1b. Mandatory gates on a test slope with two gates: a clean run finishes valid; skiing past
// a gate outside its poles voids the run (no teleport); 'back to last gate' puts you just past the
// last gate passed and clears it; crossing the finish with a gate left is a void finish.
const gw = testWorld();
gw.track.gates.push(
  { x: 0, z: 300, dx: 0, dz: 1, s: 400, width: 8, color: 'red' },
  { x: 0, z: 600, dx: 0, dz: 1, s: 700, width: 8, color: 'blue' },
);
function skier(x: number, z: number, nextGate = 0) {
  const s = createState(gw);
  s.started = true;
  s.x = x; s.z = z; s.y = gw.height(x, z); s.vz = 25; s.nextGate = nextGate;
  for (let k = 0; k < nextGate; k++) s.gateResults[k] = 1;
  return s;
}
const ski = (s: ReturnType<typeof skier>, ticks: number, input = 0) => {
  for (let i = 0; i < ticks && !s.finished; i++) step(s, input, gw);
  return s;
};
const pass = ski(skier(0, 250), 60 * 90);
const miss = ski(skier(0, 450, 1), 0);
miss.x = 9; // beside gate 2 (z 600), outside its poles
ski(miss, 60 * 8);
const missZ = miss.z;
const wasVoid = miss.voided;
step(miss, INPUT.RESPAWN, gw);
const late = ski(skier(0, 1700, 1), 60 * 8); // gate 2 never passed, heading for the finish
const gatesOk =
  pass.finished && !pass.voided && pass.nextGate === 2 &&
  wasVoid && miss.respawns === 1 && !miss.voided && missZ > 600 && Math.abs(miss.z - 301) < 0.5 &&
  late.finished && late.voided;
console.log(`Gates: clean run finished=${pass.finished} void=${pass.voided}; missed gate → void=${wasVoid}, kept skiing to z=${missZ.toFixed(0)}, back to last gate → z=${miss.z.toFixed(1)} void=${miss.voided}; finish with a gate left → void=${late.voided} → ${gatesOk ? 'OK' : 'WRONG'}`);

// --- 2. Feel numbers on the test slope.
const flat = testWorld();
console.log('Straight down (test slope):');
for (const tuck of [false, true]) {
  const s = createState(flat);
  const speeds: number[] = [];
  for (let i = 0; i < 60 * 12; i++) {
    step(s, tuck ? INPUT.TUCK : i === 0 ? INPUT.TUCK : 0, flat);
    speeds.push(speedOf(s));
  }
  const top = Math.max(...speeds);
  const t90 = speeds.findIndex((v) => v >= 0.9 * top) / 60;
  console.log(`  ${tuck ? 'tuck  ' : 'normal'}: top ${(top * 3.6).toFixed(0)} km/h, 90% of it after ${t90.toFixed(2)} s`);
}

console.log('90° turns at full lock (time, radius, exit km/h):');
const modes: [string, number][] = [['normal', 0], ['tuck', INPUT.TUCK], ['carve', INPUT.CARVE]];
for (const kmh of [30, 60, 90, 110, 130]) {
  const v = kmh / 3.6;
  const cells = modes.map(([name, extra]) => {
    const s = createState(flat);
    s.started = true;
    s.vz = v;
    s.vy = -0.3 * v; // moving down the slope, so we don't start airborne
    let t = 0;
    while (s.heading > -Math.PI / 2 && t < 600) {
      step(s, INPUT.RIGHT | extra, flat);
      t++;
    }
    const r = v / turnRateFor(v, extra === INPUT.TUCK, extra === INPUT.CARVE ? 1 : 0);
    return `${name} ${(t / 60).toFixed(2)}s r=${r.toFixed(1)}m →${Math.round(speedOf(s) * 3.6)}`;
  });
  console.log(`  ${String(kmh).padStart(3)} km/h  ${cells.join('   ')}`);
}

console.log('Braking from 90 km/h:');
const cases: [string, number][] = [['carve, no steer', INPUT.CARVE], ['carve + steer', INPUT.CARVE | INPUT.RIGHT], ['steer only', INPUT.RIGHT]];
for (const [name, mask] of cases) {
  const s = createState(flat);
  s.started = true;
  s.vz = 25;
  s.vy = -0.3 * 25;
  let turned = 0;
  let t = 0;
  while (speedOf(s) > 30 / 3.6 && t < 600) {
    const h0 = s.heading;
    step(s, mask, flat);
    let dh = s.heading - h0;
    if (dh > Math.PI) dh -= 2 * Math.PI;
    if (dh < -Math.PI) dh += 2 * Math.PI;
    turned += dh;
    t++;
  }
  const deg = Math.round((Math.abs(turned) * 180) / Math.PI);
  console.log(`  ${name.padEnd(16)} ${t >= 600 ? 'never drops below 30 km/h in 10 s' : `90→30 km/h in ${(t / 60).toFixed(2)} s, turned ${deg}°`}`);
}

{
  const s = createState(flat);
  s.started = true;
  s.heading = Math.PI;
  for (let i = 0; i < 180; i++) step(s, 0, flat);
  const fwd = s.vx * Math.sin(s.heading) + s.vz * Math.cos(s.heading);
  console.log(`Backwards: facing uphill, 3 s no input → ${(speedOf(s) * 3.6).toFixed(0)} km/h ${fwd < 0 ? 'backwards' : 'forwards'}`);
}

console.log('Jumps (straight at the lip, no input in the air):');
const jumpShapes: [string, number, number, 'kicker' | 'drop'][] = [
  ['kicker 0.9 m', 0.9, 0.9 * 6.5, 'kicker'],
  ['kicker 1.6 m', 1.6, 1.6 * 6.5, 'kicker'],
  ['cliff 2.4 m', 2.4, 60, 'drop'],
];
for (const [name, height, length, kind] of jumpShapes) {
  const jw = testWorld([{ x: 0, z: 300, dx: 0, dz: 1, width: 12, length, height, kind }]);
  const cells: string[] = [];
  for (const kmh of [60, 90, 120]) {
    const s = createState(jw);
    s.started = true;
    s.z = 200;
    s.y = jw.height(0, 200);
    s.vz = kmh / 3.6;
    s.vy = -0.3 * s.vz;
    let v0 = 0;
    let t0 = -1;
    let line = 'no air';
    for (let i = 0; i < 600; i++) {
      const before = speedOf(s);
      const wasAir = s.airborne;
      step(s, 0, jw);
      if (s.airborne && !wasAir) {
        v0 = before;
        t0 = s.tick;
      }
      if (wasAir && !s.airborne) {
        line = `${kmh}: air ${((s.tick - t0) / 60).toFixed(2)}s, boost +${Math.round(s.landGain * 3.6)} km/h, ${Math.round(v0 * 3.6)}→${Math.round(speedOf(s) * 3.6)}`;
        break;
      }
      // Hold the approach speed steady until the lip, so each row tests one speed.
      if (s.z < 290 && !s.airborne) {
        const k = kmh / 3.6 / speedOf(s);
        s.vx *= k;
        s.vz *= k;
      }
    }
    cells.push(line);
  }
  console.log(`  ${name.padEnd(13)} ${cells.join('   ')}`);
}

console.log(same ? 'PASS: replay matches exactly' : 'FAIL: replay differs');
if (!same) throw new Error('replay mismatch');
if (!gatesOk) throw new Error('mandatory gate rules broken');
