// Generate daily tracks into public/tracks/ and refresh public/tracks/index.json.
// Usage:
//   npm run gen                         today (local date)
//   npm run gen -- --date 2026-12-10    a specific day
//   npm run gen -- --days 7             today + the next 6 days (preview the week)
//   npm run gen -- --force              overwrite existing files (normally kept as they are)
//   npm run gen -- --reroll             make a fresh attempt for the given day(s) (implies --force)
import { weatherLabel, weatherOf } from '../src/track/weather.ts';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generateValidated, weekdayOf } from '../src/gen/generate.ts';
import { GEN } from '../src/gen/genConfig.ts';
import type { Track } from '../src/track/types.ts';
import { addTops } from './hitboxes.ts';

const DIR = 'public/tracks';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + n));
}

const first = opt('date') ?? localDate();
const days = Number(opt('days') ?? 1);
const reroll = flag('reroll');
const force = flag('force') || reroll;

mkdirSync(DIR, { recursive: true });
for (let k = 0; k < days; k++) {
  const date = addDays(first, k);
  const file = `${DIR}/${date}.json`;
  let startReroll = 0;
  if (existsSync(file)) {
    const old = JSON.parse(readFileSync(file, 'utf8')) as Track;
    if (!force) {
      console.log(`${date}  exists (reroll ${old.reroll}), kept. Use --force or --reroll to replace.`);
      continue;
    }
    if (reroll) startReroll = old.reroll + 1;
  }
  // The last few days (as they are on disk now), so the new one doesn't look like them.
  const previous: Track[] = [];
  for (let b = 1; b <= GEN.similarity.days; b++) {
    const pf = `${DIR}/${addDays(date, -b)}.json`;
    if (existsSync(pf)) previous.push(JSON.parse(readFileSync(pf, 'utf8')) as Track);
  }
  const lastWeek = `${DIR}/${addDays(date, -7)}.json`; // Sundays: not like last Sunday either
  if (GEN.weekdays[weekdayOf(date)].twist === 'chaos' && existsSync(lastWeek)) previous.push(JSON.parse(readFileSync(lastWeek, 'utf8')) as Track);
  const { track, attempts, log } = generateValidated(date, startReroll, previous);
  addTops(track);
  writeFileSync(file, JSON.stringify(track));
  const s = track.settings;
  const kinds = track.shortcuts.map((c) => c.kind).join('+') || 'none';
  const corners: Record<string, number> = {};
  for (const sec of track.sections) if (sec.kind !== 'straight') corners[sec.kind] = (corners[sec.kind] ?? 0) + 1;
  const cornerText = Object.entries(corners).map(([k, v]) => `${v} ${k}`).join(', ') || 'none';
  console.log(
    `${date} ${DAYS[s.weekday]}  diff ${s.difficulty.toFixed(2)}  target ${s.targetSeconds}s  bot ${track.bot.time.toFixed(2)}s  ` +
      `${Math.round(track.finishS - track.startS)}m  ${track.gates.length} gates  ${track.jumps.length} jumps  shortcuts ${kinds}  ` +
      `${track.obstacles.length} obstacles  ice ${track.ice.length}  weather ${weatherLabel(weatherOf(track)) || 'clear'}${track.powder?.length ? ` (${track.powder.length} powder)` : ''}  (${attempts} attempt${attempts > 1 ? 's' : ''})`,
  );
  console.log(`    theme: ${track.theme ?? '-'}, finish ${track.finishStyle ?? 'plain'}; features: ${(track.features ?? []).map((f) => f.kind).join(', ') || 'none'}; set pieces: ${(track.setPieces ?? []).map((p) => p.kind).join(', ') || 'none'}`);
  if (track.wind || track.lightning) console.log(`    hazards: wind: ${track.wind?.map((z) => (z.dir ? 'across' : z.along! > 0 ? 'from behind' : 'in your face')).join(', ') ?? 'none'}, ${track.lightning ? `lightning after ${(track.lightning.air / 60).toFixed(1)} s in the air` : 'no lightning'}`);
  console.log(`    corners: ${cornerText}`);
  console.log(`    terrain: ${track.zones.map((z) => `${z.kind} ${Math.round(z.s1 - z.s0)} m`).join(', ') || 'none'}`);
  for (const line of log) console.log(`    ${line}`);
}

// Index of all generated days, so the game can fall back to the latest available track.
const index: Record<string, unknown> = {};
for (let k = -400; k <= 400; k++) {
  const date = addDays(first, k);
  const file = `${DIR}/${date}.json`;
  if (!existsSync(file)) continue;
  const t = JSON.parse(readFileSync(file, 'utf8')) as Track;
  // name, weekday, theme and medals: for the calendar of past mountains (src/calendar.ts).
  index[date] = { difficulty: t.settings.difficulty, targetSeconds: t.settings.targetSeconds, botTime: t.bot.time, twist: weatherLabel(weatherOf(t)) || 'none',
    name: t.name ?? null, weekday: t.settings.weekday, theme: t.theme ?? null, medals: t.medals ?? null };
}
writeFileSync(`${DIR}/index.json`, JSON.stringify({ dates: Object.keys(index).sort(), tracks: index }, null, 1));
