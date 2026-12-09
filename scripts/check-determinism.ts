// Runs the sim headless in Node: a simple bot skis down while its inputs are
// recorded, then the recording is replayed and both runs must finish on the
// exact same time. Also prints a few feel numbers to compare with the spec.
// Usage: npm run check
import { INPUT, createState, speedOf, step } from '../src/sim/skier.ts';
import { decodeRLE, encodeRLE } from '../src/sim/replay.ts';
import { mulberry32 } from '../src/sim/math.ts';

const MAX_TICKS = 60 * 180;

/** Bot run: random wiggles, tuck and carve bursts, steering back downhill when too far off. */
function botRun() {
  const rand = mulberry32(42);
  const s = createState();
  const inputs: number[] = [];
  let mask: number = INPUT.TUCK;
  let left = 0;
  while (inputs.length < MAX_TICKS && !s.finished) {
    if (left-- <= 0) {
      const r = rand();
      mask = r < 0.3 ? INPUT.LEFT : r < 0.6 ? INPUT.RIGHT : r < 0.85 ? INPUT.TUCK : INPUT.CARVE | INPUT.LEFT;
      left = 10 + Math.floor(rand() * 40);
    }
    let m: number = mask;
    if (s.heading > 0.9 || s.x > 30) m = INPUT.RIGHT; // heading towards +x: steer right (towards -x)
    if (s.heading < -0.9 || s.x < -30) m = INPUT.LEFT;
    inputs.push(m);
    step(s, m);
  }
  return { s, inputs };
}

function replay(inputs: number[]) {
  const s = createState();
  for (let i = 0; i < inputs.length && !s.finished; i++) step(s, inputs[i]);
  return s;
}

function straightRun(tuck: boolean) {
  const s = createState();
  const speeds: number[] = [];
  for (let i = 0; i < 60 * 12; i++) {
    step(s, tuck ? INPUT.TUCK : i === 0 ? INPUT.TUCK : 0);
    speeds.push(speedOf(s));
  }
  const top = Math.max(...speeds);
  const t90 = speeds.findIndex((v) => v >= 0.9 * top) / 60;
  console.log(`  ${tuck ? 'tuck  ' : 'normal'}: top ${top.toFixed(1)} m/s (${(top * 3.6).toFixed(0)} km/h), 90% of it after ${t90.toFixed(2)} s`);
}

function turnTime() {
  // Cruise straight for 6 s, then hold right: time to turn 90°.
  const s = createState();
  for (let i = 0; i < 360; i++) step(s, i === 0 ? INPUT.TUCK : 0);
  const v0 = speedOf(s);
  let t = 0;
  while (s.heading > -Math.PI / 2 && t < 600) {
    step(s, INPUT.RIGHT);
    t++;
  }
  console.log(`  90° turn at ${(v0 * 3.6).toFixed(0)} km/h: ${(t / 60).toFixed(2)} s, exit speed ${(speedOf(s) * 3.6).toFixed(0)} km/h`);
}

const a = botRun();
const rle = encodeRLE(a.inputs);
const b = replay(decodeRLE(rle));

console.log(`Bot run:  finished=${a.s.finished} time=${a.s.finishTime.toFixed(4)} s, ticks=${a.s.tick}`);
console.log(`Replay:   finished=${b.finished} time=${b.finishTime.toFixed(4)} s, ticks=${b.tick} (RLE: ${rle.length} numbers)`);
console.log('Feel numbers:');
straightRun(false);
straightRun(true);
turnTime();

const same = a.s.finished && a.s.tick === b.tick && a.s.finishTime === b.finishTime && a.s.x === b.x && a.s.vz === b.vz;
console.log(same ? 'PASS: replay matches exactly' : 'FAIL: replay differs');
if (!same) throw new Error("replay mismatch");
