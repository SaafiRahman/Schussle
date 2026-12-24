// Hitboxes in the air follow what's drawn: writes how tall each tree and rock is drawn (obstacle.top, see
// src/track/types.ts) into the track files. Without it every tree counted as 6 m tall and rocks as blocks, so you
// could crash into nothing (feedback #5, 2026-12-23). npm run gen does it for new mountains.
//
// Usage: npm run hitboxes -- --from 2026-12-25     that day and every later one there is
//
// Only for days that haven't started: it changes the mountain's physics, so runs already on it might no longer replay.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { drawnTops } from '../src/render/world.ts';
import { createWorld } from '../src/sim/world.ts';
import type { Track } from '../src/track/types.ts';

export function addTops(track: Track): void {
  const tops = drawnTops(createWorld(track));
  track.obstacles.forEach((o, i) => {
    if (tops[i] !== null) o.top = Math.round(Math.min(o.h, tops[i]!) * 100) / 100; // never bigger than before
  });
}

if (/hitboxes\.ts$/.test(process.argv[1])) {
  const from = process.argv[process.argv.indexOf('--from') + 1];
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || from <= today) {
    console.log(`Usage: npm run hitboxes -- --from YYYY-MM-DD (after today, ${today})`);
    process.exit(1);
  }
  let n = 0;
  for (const f of readdirSync('public/tracks')) {
    if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(f) || f.slice(0, 10) < from) continue;
    const track = JSON.parse(readFileSync(`public/tracks/${f}`, 'utf8')) as Track;
    addTops(track);
    writeFileSync(`public/tracks/${f}`, JSON.stringify(track));
    n++;
  }
  console.log(`hitboxes: ${n} mountains from ${from}`);
}
