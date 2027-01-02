// Make a planned mountain with a secret way, for the daily video ("how long until someone finds it?",
// vault/Marketing/Viral Strategy.md): over the wall of a halfpipe and down a line through the trees behind it, out
// of sight from the piste. It isn't counted on the menu and nothing marks it. Gates beside it are taken away, so
// skipping that stretch is allowed.
//
// The day must be in GEN.planned (src/gen/genConfig.ts). Tries mountain after mountain until one has room for a
// good secret. Usage:
//   node --experimental-strip-types --no-warnings scripts/secret.ts --date 2027-01-04 [--first 0] [--tries 5000] [--seconds 50] [--out FILE]
//   --first: reroll to start from (run several ranges side by side to go faster). --out: where the best one goes (without it nothing is saved).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runBotClean } from '../src/gen/bot.ts';
import { generateTrack, generateValidated } from '../src/gen/generate.ts';
import { GEN } from '../src/gen/genConfig.ts';
import { mulberry32 } from '../src/sim/math.ts';
import { createWorld, newHit, polyAt } from '../src/sim/world.ts';
import type { Obstacle, Shortcut, Track } from '../src/track/types.ts';
import { addTops } from './hitboxes.ts';

const opt = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const date = opt('date') ?? '', tries = Number(opt('tries') ?? 5000), out = opt('out'), stopAt = Date.now() + Number(opt('seconds') ?? 50) * 1000;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= today || !GEN.planned[date]) {
  console.log(`Usage: --date YYYY-MM-DD (after today, ${today}, and in GEN.planned)`);
  process.exit(1);
}
const S = GEN.secret, r2 = (v: number) => Math.round(v * 100) / 100, max = GEN.bot.maxSeconds * 2;

interface Way { from: number; to: number; saved: number }
/** Straight lines that leave over a halfpipe's wall and rejoin the piste further on, the longest savers first. */
function ways(t: Track): Way[] {
  const list: Way[] = [], a = newHit(), b = newHit(), p = newHit();
  const world = createWorld(t);
  const splits = t.checkpoints.map((c) => world.nearRoute(c.x, c.z, newHit()).s);
  for (const z of t.zones) {
    if (z.kind !== 'pipe') continue;
    for (let from = z.s0 + 25; from < z.s1 - 15; from += 6) for (let to = from + S.length[0] + S.minMetres; to < Math.min(from + 320, t.finishS - 60); to += 8) {
      polyAt(t.route, from, a);
      polyAt(t.route, to, b);
      const dx = b.x - a.x, dz = b.z - a.z, c = Math.sqrt(dx * dx + dz * dz), ux = dx / c, uz = dz / c, saved = to - from - c;
      if (c < S.length[0] || c > S.length[1] || saved < S.minMetres || uz < 0.45) continue;
      const out1 = Math.acos(Math.min(1, ux * a.dx + uz * a.dz)), in1 = Math.acos(Math.min(1, ux * b.dx + uz * b.dz));
      if (out1 < S.branch[0] || out1 > S.branch[1] || in1 > 1.35) continue;
      if (splits.some((q) => q > from - 15 && q < to + 15)) continue; // the split would be missed
      if (t.shortcuts.some((sc) => from < sc.s1 + 25 && to > sc.s0 - 25)) continue;
      if (t.jumps.some((j) => { const q = world.nearRoute(j.x, j.z, p); return q.d < 20 && Math.abs(q.s - to) < 35; })) continue;
      if (t.edges.some((e) => (e.left === 'drop' || e.right === 'drop') && e.s0 < to + 30 && e.s1 > from - 10)) continue;
      // Once over the wall it stays off the piste, in the trees, until it comes back.
      let off = 0, back = false, ok = true;
      for (let d = 2; d < c; d += 2) {
        const q = world.nearRoute(a.x + ux * d, a.z + uz * d, p), half = world.zones.halfWidth(q.s);
        if (q.d > half + 1) { if (back) ok = false; off++; } else if (off > 0) back = true;
        if (q.d > t.terrain.valleyHalfWidth - 8 || q.s < from - 20 || q.s > to + 20) ok = false;
      }
      if (ok && off * 2 >= c * 0.45) list.push({ from, to, saved });
    }
  }
  return list.sort((p, q) => q.saved - p.saved);
}

/** The mountain with the secret in it. */
function hide(src: Track, w: Way): Track {
  const track = structuredClone(src), { from, to } = w;
  track.terrain.pipeBack = S.back;
  const a = polyAt(track.route, from, newHit()), b = polyAt(track.route, to, newHit());
  const len = Math.sqrt((b.x - a.x) ** 2 + (b.z - a.z) ** 2), n = Math.max(2, Math.round(len / track.route.step));
  const path = { step: len / n, x: [] as number[], z: [] as number[] };
  for (let i = 0; i <= n; i++) {
    path.x.push(r2(a.x + ((b.x - a.x) * i) / n));
    path.z.push(r2(a.z + ((b.z - a.z) * i) / n));
  }
  const mid = polyAt(path, len / 2, newHit());
  const sc: Shortcut = { kind: 'trees', secret: true, path, s0: from, s1: to, halfWidth: S.halfWidth, depth: 0,
    decide: { x: r2(mid.x), z: r2(mid.z), dx: mid.dx, dz: mid.dz, half: S.halfWidth + 6 } };
  track.shortcuts.push(sc); // last, so the others keep their numbers
  track.gates = track.gates.filter((g) => !(g.s > from - 8 && g.s < to + 12));
  track.gates.forEach((g, i) => (g.color = i % 2 === 0 ? 'red' : 'blue'));

  // Trees: a clear line down the middle, thick on both sides, nothing on the piste or a halfpipe's lip.
  const world = createWorld(track), h = newHit(), r = newHit(), i = track.shortcuts.length - 1;
  track.obstacles = track.obstacles.filter((o) => { world.nearShortcut(i, o.x, o.z, h); return !(h.s > 0 && h.s < len && h.d < S.clear + o.r); });
  const rand = mulberry32((track.seed ^ 0x5ec2e7) >>> 0);
  const trees: Obstacle[] = [];
  for (let s = 2; s < len - 2; s += S.spacing) for (const side of [-1, 1]) for (let row = 0; row < S.rows; row++) {
    const off = side * (S.clear + 1 + row * S.rowGap + rand() * 1.2), along = s + (rand() - 0.5) * 1.6, size = 0.5 + rand() * 0.25;
    const p = polyAt(path, Math.max(0, Math.min(len, along)), newHit());
    const x = r2(p.x + p.dz * off), z = r2(p.z - p.dx * off);
    world.nearRoute(x, z, r);
    if (r.d < world.zones.halfWidth(r.s) + (world.zones.weight('pipe', r.s) > 0.05 ? S.lipGap : S.pisteGap)) continue;
    if (track.shortcuts.some((_, j) => j !== i && world.nearShortcut(j, x, z, h).d < 10)) continue;
    if ([...track.obstacles, ...trees].some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 1.9 ** 2)) continue;
    trees.push({ x, z, r: r2(size), kind: 'tree', h: GEN.obstacles.treeHeight });
  }
  track.obstacles.push(...trees);
  addTops(track);
  return track;
}

const previous: Track[] = [];
for (let b = -3; b <= 3; b++) { // not like the days around it
  const d = new Date(Date.parse(`${date}T00:00:00Z`) + b * 86400000).toISOString().slice(0, 10), f = `public/tracks/${d}.json`;
  if (b !== 0 && existsSync(f)) previous.push(JSON.parse(readFileSync(f, 'utf8')) as Track);
}
let best: { track: Track; score: number } | null = null;
let reroll = Number(opt('first') ?? 0);
for (let k = 0; k < tries; k++) {
  if (Date.now() > stopAt) break;
  // Most mountains have no room for one, and the bot is slow: look at the shape first.
  const at = reroll++;
  let base: Track;
  try {
    if (!(ways(generateTrack(date, at))[0]?.saved >= S.goodMetres)) continue;
    base = generateValidated(date, at, previous, 1).track;
  } catch {
    continue;
  }
  const all = ways(base), seen: Way[] = [];
  for (const w of all) if (seen.length < 6 && !seen.some((q) => Math.abs(q.from - w.from) < 12 && Math.abs(q.to - w.to) < 16)) seen.push(w);
  const notes: string[] = [];
  for (const w of seen) {
    const track = hide(base, w), world = createWorld(track), main = runBotClean(world, max);
    if (!main.clean) { notes.push('main line not clean'); continue; }
    const with_ = track.shortcuts.map((_, j) => runBotClean(createWorld(track), max, j)), secret = with_[with_.length - 1];
    const save = main.time - secret.time, took = !!(secret.state.shortcutsTaken & (1 << (track.shortcuts.length - 1)));
    notes.push(`${w.from.toFixed(0)}→${w.to.toFixed(0)} saves ${save.toFixed(2)} s${secret.clean ? '' : ` not clean (${secret.state.crashes} crashes, ${secret.state.missed} missed, ${secret.state.falls} falls)`}${took ? '' : ' not taken'}`);
    if (!with_.every((q) => q.clean) || !took || save < S.save[0] || save > S.save[1]) continue;
    if (best && save <= best.score) continue;
    track.bot = { time: Math.round(main.time * 1000) / 1000, gates: track.gates.length }; // (medals stay as they are without it)
    best = { track, score: save };
    if (out) writeFileSync(out, JSON.stringify(track));
    notes.push('<- best so far');
  }
  console.log(`reroll ${base.reroll}: ${base.bot.time.toFixed(1)} s, pipes ${base.zones.filter((z) => z.kind === 'pipe').length}, ${all.length} ways  ${notes.join('; ')}`);
}
console.log(`looked at ${reroll - Number(opt('first') ?? 0)}`);
console.log(best ? `best: reroll ${best.track.reroll}, the secret saves the bot ${best.score.toFixed(2)} s${out ? `, in ${out}` : ''}` : 'nothing good');
