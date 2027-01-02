// Write supabase/quests.sql: three daily quests for every track file, picked to suit that day's
// mountain (no shortcut quest without a shortcut, speeds and jumps the bot shows are possible).
// Run after generating tracks (npm run quests:sql; npm run db does it for you). The words for each
// quest are in src/quests.ts; what counts is day_stats() in schema.sql; coins are QUESTS in config.ts.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { QUESTS, WEEKLY } from '../src/config.ts';
import { runBotClean } from '../src/gen/bot.ts';
import { questText, type QuestStat } from '../src/questText.ts';
import { mulberry32 } from '../src/sim/math.ts';
import { measureRun } from '../src/sim/runStats.ts';
import { createWorld } from '../src/sim/world.ts';
import type { Track } from '../src/track/types.ts';

type Quest = [QuestStat, number];
const rows: string[] = [];
let before: string[] = []; // yesterday's quests, so no day repeats one
for (const f of readdirSync('public/tracks').filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()) {
  const t = JSON.parse(readFileSync(`public/tracks/${f}`, 'utf8')) as Track;
  const world = createWorld(t);
  const can = measureRun(world, runBotClean(world, 120).inputs);
  const cuts = t.shortcuts.filter((c) => !c.secret).length; // (a quest mustn't give a secret one away)
  const easy: Quest[] = [['runs', 3], ['runs', 5]];
  const medium: Quest[] = [['clean', 1], ['speed', Math.floor((can.topSpeed * 3.6 * 0.95) / 5) * 5]];
  const hard: Quest[] = [['clean', 3], ['runs', 10]];
  if (can.totalAir > 1) easy.push(['airtotal', Math.round(can.totalAir * 3)]);
  if (can.longestAir > 0.75) medium.push(['air', Math.floor(can.longestAir * 9)]);
  if (cuts > 0) medium.push(['shortcuts', 1]);
  if (cuts > 1) hard.push(['shortcuts', 2]);
  if (!can.braked) hard.push(['nobrake', 1]);
  if (t.medals) {
    easy.push(['medal', 1]);
    medium.push(['medal', 2]);
    hard.push(['medal', 3]);
  }
  // One of each, three different kinds, the same for everyone (seeded by the date).
  const rand = mulberry32(Number(t.date.replace(/-/g, '')) ^ 0x51c1);
  const today: Quest[] = [];
  [easy, medium, hard].forEach((pool) => {
    const free = pool.filter(([k]) => !today.some(([o]) => o === k));
    const fresh = free.filter(([k, n]) => !before.includes(`${k}${n}`));
    const from = fresh.length ? fresh : free;
    today.push(from[Math.floor(rand() * from.length)]);
  });
  before = today.map(([k, n]) => `${k}${n}`);
  today.forEach(([k, n], i) => rows.push(`  ('${t.date}', ${i + 1}, '${k}', ${n}, ${QUESTS.coins[i]})`));
  if (process.argv.includes('--list')) console.log(t.date, today.map(([k, n]) => questText(k, n)).join(' · '));
}
// Weekly quests: one of each list, three different kinds, for every week that has a mountain.
const weeks: string[] = [];
const lastDay = readdirSync('public/tracks').filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().at(-1)!.slice(0, 10);
let lastWeek: string[] = [];
for (let w = WEEKLY.from; w <= lastDay; w = new Date(Date.parse(`${w}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10)) {
  const rand = mulberry32(Number(w.replace(/-/g, '')) ^ 0x3ee7);
  const week: Quest[] = [];
  for (const pool of [WEEKLY.easy, WEEKLY.medium, WEEKLY.hard] as Quest[][]) {
    const free = pool.filter(([k]) => !week.some(([o]) => o === k));
    const fresh = free.filter(([k, n]) => !lastWeek.includes(`${k}${n}`));
    week.push((fresh.length ? fresh : free)[Math.floor(rand() * (fresh.length || free.length))]);
  }
  lastWeek = week.map(([k, n]) => `${k}${n}`);
  week.forEach(([k, n], i) => weeks.push(`  ('${w}', ${i + 1}, '${k}', ${n}, ${WEEKLY.coins[i]})`));
  if (process.argv.includes('--list')) console.log('week of', w, week.map(([k, n]) => questText(k, n)).join(' · '));
}
writeFileSync('supabase/quests.sql', `-- Daily quests per day. Made by npm run quests:sql; pushed by npm run db (or paste into Supabase → SQL Editor).
-- Days that have started keep the quests they have, so nobody's change halfway through.
insert into public.quests (day, slot, stat, goal, coins) values
${rows.join(',\n')}
on conflict (day, slot) do update set stat = excluded.stat, goal = excluded.goal, coins = excluded.coins
  where quests.day > today_et();
-- Weekly ones (week: its Monday), the same way.
insert into public.weekly_quests (week, slot, stat, goal, coins) values
${weeks.join(',\n')}
on conflict (week, slot) do update set stat = excluded.stat, goal = excluded.goal, coins = excluded.coins
  where weekly_quests.week > today_et();
`);
console.log(`supabase/quests.sql: ${rows.length / 3} days, ${weeks.length / 3} weeks`);
