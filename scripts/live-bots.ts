// The bots of public live matches: finished runs for each mountain, which the match server hands out like a player's
// (live_drive in supabase/live.sql), so nothing has to run for them. Steered like a person: keys are held, not tapped.
// Only mountains where the bots are good get any; a match with bots is on one of those.
// Usage: npm run live:bots   writes supabase/live-bots.sql. Again after new match mountains, or any change to the simulation.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { CASE_POOL, randomLoadout } from '../src/cosmetics.ts';
import { Bot } from '../src/gen/bot.ts';
import { encodeRLE } from '../src/sim/replay.ts';
import { INPUT, createState, raceTime, step } from '../src/sim/skier.ts';
import { createWorld } from '../src/sim/world.ts';
import type { Track } from '../src/track/types.ts';

const KEEP = 20; // runs per mountain, the fastest ones (live_drive picks among them)
const NEAR = 1.1; // the fastest has to be within this share of the gold time
const WORST = 1.35; // … and none slower than this
const PARTS = 6;
const NAMES = ['Alma', 'Bo', 'Cleo', 'Dag', 'Edda', 'Finn', 'Gus', 'Hedy', 'Ivo', 'Lumi', 'Otto', 'Wilma'];
// How they steer: seconds they look ahead, how far off the line before a key goes down (and up again), ticks it's held at least.
const STYLES = [[0.3, 0.055, 0.01, 5], [0.38, 0.07, 0.012, 6], [0.24, 0.045, 0.008, 4], [0.2, 0.03, 0.004, 3]];

interface Run { t: number; ticks: number; i: number[] }
interface Map { id: string; track: string; gold: number; runs: Run[] }

function ski(t: Track): Run[] {
  const world = createWorld(t), runs: Run[] = [];
  for (const [ahead, on, off, hold] of STYLES) for (let cut = -1; cut < t.shortcuts.length; cut++) for (let c = 1.15; c > 0.4; c -= 0.09) {
    const bot = new Bot(t, cut, c), s = createState(world), keys: number[] = [];
    const plan = bot as unknown as { line: { x: number[]; z: number[] }; at: number };
    let tuck = 0, carve = 0, dir = 0, since = 99, body = 0, sinceBody = 99;
    while (!s.finished && keys.length < 60 * 60) {
      const m = bot.input(s), P = plan.line, v = Math.sqrt(s.vx * s.vx + s.vz * s.vz), far = 3 + v * ahead;
      let j = plan.at, d = 0;
      while (j < P.x.length - 1 && d < far) {
        d += Math.sqrt((P.x[j + 1] - P.x[j]) ** 2 + (P.z[j + 1] - P.z[j]) ** 2);
        j++;
      }
      const tx = P.x[j] - s.x, tz = P.z[j] - s.z, q = Math.sqrt(tx * tx + tz * tz) || 1;
      const dx = v > 3 ? s.vx / v : Math.sin(s.heading), dz = v > 3 ? s.vz / v : Math.cos(s.heading);
      const side = (dx * tz - dz * tx) / q, a = dx * tx + dz * tz < 0 ? Math.sign(side) : side;
      tuck += ((m & INPUT.TUCK ? 1 : 0) - tuck) * 0.08;
      carve += ((m & INPUT.CARVE ? 1 : 0) - carve) * 0.25;
      if (++since >= hold) {
        const want = Math.abs(a) > on ? Math.sign(a) : Math.abs(a) < off || Math.sign(a) !== dir ? 0 : dir;
        if (want !== dir) [dir, since] = [want, 0];
      }
      if (++sinceBody >= 12) {
        const want = carve > 0.5 ? INPUT.CARVE : tuck > (body === INPUT.TUCK ? 0.3 : 0.7) ? INPUT.TUCK : 0;
        if (want !== body) [body, sinceBody] = [want, 0];
      }
      const k = !s.started && keys.length < 20 ? INPUT.TUCK : (dir > 0 ? INPUT.RIGHT : dir < 0 ? INPUT.LEFT : 0) | body;
      keys.push(k);
      step(s, k, world);
    }
    const time = raceTime(s);
    if (s.finished && !s.voided && s.missed === 0 && !runs.some((x) => x.t === time)) runs.push({ t: time, ticks: keys.length, i: encodeRLE(keys) });
  }
  return runs.sort((a, b) => a.t - b.t).slice(0, KEEP);
}

const args = process.argv.slice(2);
if (args[0] === '--part') { // one of a few at the same time: every PARTSth mountain, as JSON
  const all = [...readFileSync('supabase/live-tracks.sql', 'utf8').matchAll(/^ {2}\('([^']+)', '([^']+)', [^,]+, ([\d.]+),/gm)];
  const out: Map[] = [];
  for (const [, id, track, gold] of all.filter((_, i) => i % PARTS === Number(args[1]))) {
    const t = JSON.parse(readFileSync(`public/${id.startsWith('live-') ? 'live' : 'tracks'}/${id}.json`, 'utf8')) as Track;
    out.push({ id, track, gold: Number(gold), runs: ski(t) });
  }
  process.stdout.write(JSON.stringify(out));
} else {
  const parts = await Promise.all(Array.from({ length: PARTS }, (_, i) => new Promise<Map[]>((ok, no) => {
    execFile(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/live-bots.ts', '--part', String(i)], { maxBuffer: 1e9 }, (e, text) => (e ? no(e) : ok(JSON.parse(text) as Map[])));
  })));
  const maps = parts.flat().sort((a, b) => (a.id < b.id ? -1 : 1));
  const good = maps.filter((m) => m.runs.length === KEEP && m.runs[0].t <= m.gold * NEAR && m.runs[KEEP - 1].t <= m.gold * WORST);
  let seed = 7; // the same clothes every time
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const owned = new Set(CASE_POOL.filter((p) => p.item.rarity !== 'legendary').map((p) => p.key));
  const json = (o: unknown) => `'${JSON.stringify(o).replaceAll("'", "''")}'`;
  writeFileSync('supabase/live-bots.sql', `-- Bots for public live matches and the runs they ski. Made by npm run live:bots; pushed by npm run db after live.sql.
insert into public.live_bots (n, name, loadout) values
${NAMES.map((n, i) => `  (${i + 1}, '${n}', ${json(randomLoadout(owned))})`).join(',\n')}
on conflict (n) do update set name = excluded.name, loadout = excluded.loadout;
delete from public.live_bots where n > ${NAMES.length};
delete from public.live_lines;
insert into public.live_lines (map, track, n, time, ticks, inputs) values
${good.flatMap((m) => m.runs.map((r, n) => `  ('${m.id}', '${m.track}', ${n}, ${r.t}, ${r.ticks}, '{${r.i.join(',')}}')`)).join(',\n')};
`);
  for (const m of maps) console.log(`${good.includes(m) ? 'yes' : 'no '}  ${m.id}  gold ${m.gold}  bots ${m.runs[0]?.t.toFixed(1)} to ${m.runs.at(-1)?.t.toFixed(1)}  (${m.runs.length})`);
  console.log(`supabase/live-bots.sql: ${good.length} of ${maps.length} mountains`);
}
