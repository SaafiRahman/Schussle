// Runs the sim headless in Node: a simple bot skis down while its inputs are
// recorded, then the recording is replayed and both runs must finish on the
// exact same time. Also prints a few feel numbers to compare with the spec.
// Usage: npm run check
import { INPUT, createState, speedOf, step, turnRateFor } from '../src/sim/skier.ts';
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

function turnTable() {
  // Full-lock 90° turns started at fixed speeds: time taken and path radius (speed ÷ rate).
  const modes: [string, number][] = [['normal', 0], ['tuck', INPUT.TUCK], ['carve', INPUT.CARVE]];
  for (const kmh of [30, 60, 90, 110, 130]) {
    const v = kmh / 3.6;
    const cells = modes.map(([name, extra]) => {
      const s = createState();
      s.started = true;
      s.vz = v;
      let t = 0;
      while (s.heading > -Math.PI / 2 && t < 600) {
        step(s, INPUT.RIGHT | extra);
        t++;
      }
      const r = v / turnRateFor(v, extra === INPUT.TUCK, extra === INPUT.CARVE ? 1 : 0);
      return `${name} ${(t / 60).toFixed(2)}s r=${r.toFixed(1)}m →${Math.round(speedOf(s) * 3.6)}`;
    });
    console.log(`  ${String(kmh).padStart(3)} km/h  ${cells.join('   ')}`);
  }
}

function brakeTest() {
  // From 90 km/h straight downhill: time to drop to 30 km/h, and how far you turn meanwhile.
  const cases: [string, number][] = [['carve, no steer', INPUT.CARVE], ['carve + steer', INPUT.CARVE | INPUT.RIGHT], ['steer only', INPUT.RIGHT]];
  for (const [name, mask] of cases) {
    const s = createState();
    s.started = true;
    s.vz = 25;
    let turned = 0;
    let t = 0;
    while (speedOf(s) > 30 / 3.6 && t < 600) {
      const h0 = s.heading;
      step(s, mask);
      let dh = s.heading - h0;
      if (dh > Math.PI) dh -= 2 * Math.PI;
      if (dh < -Math.PI) dh += 2 * Math.PI;
      turned += dh;
      t++;
    }
    const deg = Math.round((Math.abs(turned) * 180) / Math.PI);
    console.log(`  ${name.padEnd(16)} ${t >= 600 ? 'never drops below 30 km/h in 10 s' : `90→30 km/h in ${(t / 60).toFixed(2)} s, turned ${deg}°`}`);
  }
}

function backwardsTest() {
  // Start stopped, facing straight uphill, no input: should slide down backwards.
  const s = createState();
  s.started = true;
  s.heading = Math.PI;
  for (let i = 0; i < 180; i++) step(s, 0);
  const fwd = s.vx * Math.sin(s.heading) + s.vz * Math.cos(s.heading);
  console.log(`  facing uphill, 3 s no input: ${(speedOf(s) * 3.6).toFixed(0)} km/h, ${fwd < 0 ? 'backwards' : 'forwards'}, moved ${s.z.toFixed(1)} m downhill`);
}

const a = botRun();
const rle = encodeRLE(a.inputs);
const b = replay(decodeRLE(rle));

console.log(`Bot run:  finished=${a.s.finished} time=${a.s.finishTime.toFixed(4)} s, ticks=${a.s.tick}`);
console.log(`Replay:   finished=${b.finished} time=${b.finishTime.toFixed(4)} s, ticks=${b.tick} (RLE: ${rle.length} numbers)`);
console.log('Feel numbers:');
straightRun(false);
straightRun(true);
console.log('90° turns at full lock (time, radius, exit km/h):');
turnTable();
console.log('Braking:');
brakeTest();
console.log('Backwards:');
backwardsTest();

const same = a.s.finished && a.s.tick === b.tick && a.s.finishTime === b.finishTime && a.s.x === b.x && a.s.vz === b.vz;
console.log(same ? 'PASS: replay matches exactly' : 'FAIL: replay differs');
if (!same) throw new Error("replay mismatch");
