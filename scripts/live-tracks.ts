// Mountains for live matches: short new ones in public/live/, never on the daily leaderboard. Same
// generator as the daily ones, only shorter (LIVE_GEN below), so there's time for a try between knockouts.
// Usage: npm run live:tracks -- --from 1 --to 24   makes live-01 … live-24 (existing files are kept)
//        npm run live:tracks -- --sql              only writes supabase/live-tracks.sql: every mountain a
//                                                  match can be on (these, and the shorter past ones)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generateValidated } from '../src/gen/generate.ts';
import { GEN } from '../src/gen/genConfig.ts';
import { mountainName } from '../src/track/names.ts';
import type { Track } from '../src/track/types.ts';
import { addTops } from './hitboxes.ts';

const LIVE_GEN = {
  seconds: 25, // how long the test bot takes, about (a good player is faster)
  minSeconds: 20,
  difficulty: [0.3, 0.45, 0.5, 0.6, 0.4, 0.55, 0.65], // the days of the week in turn: nothing as easy as Monday or as hard as Saturday
  pastGold: 33, // past mountains with a gold time over this are too long for a match
};
const DIR = 'public/live';
const args = process.argv.slice(2);
const num = (name: string, or: number) => (args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : or);

if (!args.includes('--sql')) {
  const G = GEN as unknown as { weekdays: { difficulty: number; seconds: number; twist: string }[]; bot: { minSeconds: number } };
  G.weekdays.forEach((d, i) => Object.assign(d, { seconds: LIVE_GEN.seconds, difficulty: LIVE_GEN.difficulty[i], twist: 'none' }));
  G.bot.minSeconds = LIVE_GEN.minSeconds;
  mkdirSync(DIR, { recursive: true });
  for (let n = num('from', 1); n <= num('to', 24); n++) {
    const id = `live-${String(n).padStart(2, '0')}`, file = `${DIR}/${id}.json`;
    if (existsSync(file)) continue;
    // The generator works from a date: one far from any daily mountain.
    const date = new Date(Date.UTC(2031, 0, n)).toISOString().slice(0, 10);
    try {
      const { track, attempts } = generateValidated(date);
      addTops(track);
      track.date = id;
      writeFileSync(file, JSON.stringify(track));
      console.log(`${id}  ${track.name}  ${track.theme}  bot ${track.bot.time.toFixed(1)} s  gold ${track.medals?.gold}  ${track.gates.length} gates  ${track.shortcuts.length} shortcuts  ${attempts} tries`);
    } catch (e) {
      console.log(`${id}  none: ${String(e).slice(0, 90)}`);
    }
  }
} else {
  const rows: string[] = [];
  const add = (file: string, id: string, day: string | null) => {
    const t = JSON.parse(readFileSync(file, 'utf8')) as Track;
    if (day && (!t.medals || t.medals.gold > LIVE_GEN.pastGold)) return;
    rows.push(`  ('${id}', '${t.seed}.${t.reroll}.${t.generatorVersion}', ${day ? `'${day}'` : 'null'}, ${t.medals?.gold ?? 26}, '${(t.name ?? mountainName(t.date)).replaceAll("'", "''")}')`);
  };
  for (const f of readdirSync(DIR).filter((x) => /^live-\d+\.json$/.test(x)).sort()) add(`${DIR}/${f}`, f.slice(0, -5), null);
  const made = rows.length;
  for (const f of readdirSync('public/tracks').filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort()) add(`public/tracks/${f}`, f.slice(0, -5), f.slice(0, -5));
  writeFileSync('supabase/live-tracks.sql', `-- Mountains a live match can be on. Made by npm run live:tracks -- --sql; pushed by npm run db.
-- day: a daily mountain, only once its day is over. null: made for live matches. gold: keeps the cuts far enough apart for a run.
insert into public.live_tracks (id, track, day, gold, name) values
${rows.join(',\n')}
on conflict (id) do update set track = excluded.track, day = excluded.day, gold = excluded.gold, name = excluded.name;
delete from public.live_tracks where id not in (${rows.map((r) => /'([^']+)'/.exec(r)![0]).join(', ')});
`);
  console.log(`supabase/live-tracks.sql: ${made} new, ${rows.length - made} daily`);
}
