// Write supabase/medals.sql: every track file's medal times, for the server's coin rewards.
// Run after generating tracks (npm run medals:sql), then paste the file into Supabase → SQL Editor.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Track } from '../src/track/types.ts';

const rows: string[] = [];
for (const f of readdirSync('public/tracks').filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()) {
  const t = JSON.parse(readFileSync(`public/tracks/${f}`, 'utf8')) as Track;
  if (!t.medals) continue;
  const key = `${t.seed}.${t.reroll}.${t.generatorVersion}`; // same as the leaderboard's track key
  rows.push(`  ('${t.date}', '${key}', ${t.medals.gold}, ${t.medals.silver}, ${t.medals.bronze})`);
}
writeFileSync('supabase/medals.sql', `-- Medal times per day, for coin rewards. Made by npm run medals:sql; pushed by npm run db (or paste into Supabase → SQL Editor).
insert into public.day_medals (day, track, gold, silver, bronze) values
${rows.join(',\n')}
on conflict (day, track) do update set gold = excluded.gold, silver = excluded.silver, bronze = excluded.bronze;
`);
console.log(`supabase/medals.sql: ${rows.length} days`);
