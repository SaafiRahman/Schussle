// Find faked runs: replays every run on the leaderboard and lists the ones whose inputs don't give
// the time that was posted. Only reads the database, unless you add --remove.
// Usage: npm run check:runs                       today and yesterday
//        npm run check:runs -- 2026-12-13         one day
//        npm run check:runs -- 2026-12-13 --remove  also delete that day's faked runs (for good)
// Needs SUPABASE_ACCESS_TOKEN in .env.local (see scripts/db-push.ts). It can't tell a person from a
// program that really skis the course; it catches made-up times.
import { existsSync, readFileSync } from 'node:fs';
import { gameDate } from '../src/net/online.ts';
import { decodeRLE } from '../src/sim/replay.ts';
import { createState, raceTime, step } from '../src/sim/skier.ts';
import { createWorld } from '../src/sim/world.ts';
import type { Track } from '../src/track/types.ts';

const token = process.env.SUPABASE_ACCESS_TOKEN
  ?? (existsSync('.env.local') ? /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'))?.[1] : undefined);
if (!token) throw new Error('No SUPABASE_ACCESS_TOKEN in .env.local.');
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];

async function sql<T>(query: string): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`Database: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json() as Promise<T[]>;
}

const remove = process.argv.includes('--remove');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
for (const d of args) if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`Not a date: ${d}`);
if (remove && args.length === 0) throw new Error('--remove needs a day: npm run check:runs -- 2026-12-13 --remove');
const days = args.length ? args : [gameDate(), gameDate(new Date(Date.now() - 86400000))];

for (const day of days) {
  const file = `public/tracks/${day}.json`;
  if (!existsSync(file)) {
    console.log(`${day}: no mountain`);
    continue;
  }
  const track = JSON.parse(readFileSync(file, 'utf8')) as Track;
  const world = createWorld(track);
  const key = `${track.seed}.${track.reroll}.${track.generatorVersion}`;
  const runs = await sql<{ id: number; name: string; time: number; inputs: number[] }>(
    `select r.id, p.name, r.time, r.inputs from runs r join profiles p on p.id = r.user_id where r.day = '${day}' and r.track = '${key}' order by r.time, r.achieved_at`);
  const bad: number[] = [];
  runs.forEach((r, i) => {
    let why = '';
    try {
      const end = createState(world);
      for (const m of decodeRLE(r.inputs)) if (!end.finished) step(end, m, world);
      if (!end.finished) why = 'never reaches the finish';
      else if (end.voided) why = 'misses a gate';
      else if (Math.abs(raceTime(end) - r.time) > 1e-6) why = `really ${raceTime(end).toFixed(2)}`;
    } catch {
      why = 'broken inputs';
    }
    if (!why) return;
    bad.push(Number(r.id));
    console.log(`  #${i + 1} ${r.name} ${r.time.toFixed(2)}: ${why}`);
  });
  console.log(`${day}: ${runs.length} runs, ${bad.length} don't hold up`);
  if (remove && bad.length) {
    await sql(`delete from runs where id in (${bad.join(',')})`);
    console.log(`${day}: removed ${bad.length}`);
  }
}
