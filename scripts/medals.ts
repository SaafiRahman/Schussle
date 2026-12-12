// Add medal times to track files that don't have them yet (made before medals existed).
// Only adds the "medals" field: the mountain itself is unchanged.
// Usage: npm run medals            every file in public/tracks without medals
//        npm run medals -- --force recompute all (after changing GEN.medals)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { measureMedals } from '../src/gen/medals.ts';
import type { Track } from '../src/track/types.ts';

const DIR = 'public/tracks';
const force = process.argv.includes('--force');
for (const f of readdirSync(DIR).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()) {
  const path = `${DIR}/${f}`;
  const track = JSON.parse(readFileSync(path, 'utf8')) as Track;
  if (track.medals && !force) continue;
  track.medals = measureMedals(track);
  writeFileSync(path, JSON.stringify(track));
  console.log(`${f}  bot ${track.bot.time.toFixed(2)}  gold ${track.medals.gold}  silver ${track.medals.silver}  bronze ${track.medals.bronze}`);
}
