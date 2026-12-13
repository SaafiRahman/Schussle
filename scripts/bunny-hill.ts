// The bunny hill: a short hand-made tutorial course (not one of the daily mountains).
// Edit the layout below, then:  npm run bunny   → writes public/bunny-hill.json
// Every lesson (what the coach says is in src/coach.ts) has its own stretch built for it.
import { writeFileSync } from 'node:fs';
import { runBotClean } from '../src/gen/bot.ts';
import { GEN } from '../src/gen/genConfig.ts';
import { cos, mulberry32, sin } from '../src/sim/math.ts';
import { createWorld, newHit, polyAt, polyLength } from '../src/sim/world.ts';
import type { Gate, Line, Obstacle, Track } from '../src/track/types.ts';

const STEP = 2; // metres between route points
// (The slope itself is `grade` below: metres down per metre; real mountains are 0.27–0.33.)
const HALF = 19; // piste half-width (m): wide, so there's room to get it wrong
const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

const x = [0], z = [-80];
let th = 0;
const advance = (d: number) => {
  const mid = th + d / 2;
  th += d;
  x.push(x[x.length - 1] + sin(mid) * STEP);
  z.push(z[z.length - 1] + cos(mid) * STEP);
};
const s = () => (x.length - 1) * STEP;
const straight = (len: number) => { for (let i = Math.round(len / STEP); i > 0; i--) advance(0); };
/** Turn to a heading (radians from straight downhill; + = towards +x) along a bend of this radius. */
const bend = (to: number, radius: number) => {
  const n = Math.max(1, Math.round((Math.abs(to - th) * radius) / STEP));
  const d = (to - th) / n;
  for (let i = 0; i < n; i++) advance(d);
};

const gateS: number[] = [];
const lessons: NonNullable<Track['lessons']> = [];
const lesson = (id: string, back = 0) => lessons.push({ s: s() - back, id });
const gate = () => gateS.push(s());

// --- The course, top to bottom.
straight(80); // above the start line
const startS = s();
lesson('steer', 100); // 1. Steer: open snow, nothing to hit, then two lazy bends
straight(70);
bend(0.35, 110);
bend(-0.35, 110);
bend(0, 110);
lesson('gates'); // 2. Gates: two wide ones, a little off to each side
straight(45);
gate();
bend(0.3, 100);
bend(0, 100);
straight(20);
gate();
straight(12);
lesson('tuck'); // 3. Tuck: a long straight
straight(120);
gate();
straight(20);
lesson('carve'); // 4. Carve: tight bends, with a gate after each
straight(16);
bend(0.95, 30);
straight(14);
gate();
straight(8);
bend(-0.95, 30);
straight(14);
gate();
bend(0, 40);
straight(25);
lesson('jump'); // 5. Jump: a small ramp on a straight
straight(60);
const jumpS = s();
straight(75);
gate();
lesson('end');
straight(50);
const finishS = s();
straight(160); // run-out

const route = { step: STEP, x: x.map(r2), z: z.map(r2) };
const at = (d: number) => polyAt(route, d, newHit());
const lineAt = (d: number, half: number): Line => {
  const p = at(d);
  return { x: r2(p.x), z: r2(p.z), dx: r4(p.dx), dz: r4(p.dz), half };
};
const gates: Gate[] = gateS.map((gs, i) => {
  const p = at(gs);
  const off = i < 2 ? (i % 2 ? -3 : 3) : 0;
  return { x: r2(p.x + p.dz * off), z: r2(p.z - p.dx * off), dx: r4(p.dx), dz: r4(p.dz), s: gs, width: 13, color: i % 2 ? 'blue' : 'red' };
});
const j = at(jumpS);
const T = GEN.terrain;
const track: Track = {
  format: 2,
  generatorVersion: GEN.version,
  date: '2000-01-01', // not a real day: nothing here goes on a leaderboard
  name: 'Bunny Hill',
  seed: 20001,
  reroll: 0,
  settings: { weekday: 1, difficulty: 0, targetSeconds: 45, twist: 'none', weather: { snowfall: 'none', fog: false, night: false } },
  terrain: {
    seed: 20001, grade: 0.14, pisteHalfWidth: HALF, bank: 12, pisteNoise: 0.7, offPisteNoise: 4, noiseCell: T.noiseCell, detailNoise: 0.2, detailCell: T.detailCell,
    valleyCurve: T.valleyCurve, valleyHalfWidth: T.valleyHalfWidth, wallSteepness: T.wallSteepness, shoulder: 14, dropDepth: 70,
    mogulHeight: T.mogulHeight, mogulSpacing: T.mogulSpacing, mogulShape: 'bumps', ridgeShoulder: T.ridgeShoulder, chuteWall: T.chuteWall,
  },
  route,
  sections: [{ s0: startS, s1: finishS, kind: 'sweeper' }],
  startS,
  finishS,
  start: lineAt(startS, HALF + 15),
  finish: lineAt(finishS, HALF + 15),
  gates,
  jumps: [{ x: r2(j.x), z: r2(j.z), dx: r4(j.dx), dz: r4(j.dz), width: 16, length: 8, height: 1.3, kind: 'kicker' }],
  shortcuts: [],
  obstacles: [],
  ice: [],
  powder: [],
  checkpoints: [],
  edges: [{ s0: -200, s1: polyLength(route) + 200, left: 'wall', right: 'wall' }], // no cliffs
  zones: [],
  bot: { time: 0, gates: gates.length },
  lessons,
};

// Trees well clear of the piste (and no rocks): pretty, hard to hit.
{
  const world = createWorld(track);
  const rand = mulberry32(track.seed);
  const hit = newHit();
  const trees: Obstacle[] = [];
  const minX = Math.min(...x) - 90, maxX = Math.max(...x) + 90;
  for (let tz = -90; tz < z[z.length - 1] + 20; tz += 7) for (let tx = minX; tx < maxX; tx += 7) {
    const px = tx + rand() * 6, pz = tz + rand() * 6, roll = rand(), size = rand();
    const d = world.nearRoute(px, pz, hit).d;
    if (d < HALF + 8 || d > 90 || roll > (d < HALF + 16 ? 0.25 : 0.6)) continue;
    trees.push({ x: r2(px), z: r2(pz), r: r2(0.5 + 0.25 * size), kind: 'tree', h: 6 });
  }
  track.obstacles = trees;
}

const res = runBotClean(createWorld(track), 120);
if (!res.clean) throw new Error(`The bot can't ski it cleanly: finished ${res.finished}, missed ${res.state.missed}, crashed ${res.state.crashes}`);
track.bot.time = Math.round(res.time * 1000) / 1000;
writeFileSync('public/bunny-hill.json', JSON.stringify(track));
console.log(`public/bunny-hill.json: ${finishS - startS} m, ${gates.length} gates, ${track.obstacles.length} trees, bot ${res.time.toFixed(2)} s`);
console.log(`  lessons: ${lessons.map((l) => `${l.id} @${l.s - startS}`).join(', ')}`);
