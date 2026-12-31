// Records: all-time boards that pay nothing (PistePunk's idea, 2026-12-27). They're the Records tab of the
// leaderboard, and on a profile a stat in the top 25 shows its place (domm's idea). Counted by `records`
// and `record_ranks` in supabase/schema.sql.
import type { RecordStat } from './net/online.ts';

const num = (n: number) => Math.round(n).toLocaleString('en-US');
const unit = (v: string, u: string) => `${v} <small>${u}</small>`;
/** 45s, 12m, 3h 05m */
export function playTime(sec: number | undefined): string {
  const s = Math.floor(sec ?? 0), m = Math.floor(s / 60);
  return s < 60 ? `${s}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60).toLocaleString('en-US')}h ${String(m % 60).padStart(2, '0')}m`;
}

/** tab: on its button. what: the line under the heading. show: a value, as HTML. */
export const RECORDS: { id: RecordStat; tab: string; what: string; show: (v: number) => string }[] = [
  { id: 'wins', tab: 'Wins', what: 'Days won', show: num },
  { id: 'playtime', tab: 'Time skiing', what: 'Time on the slope, restarts included', show: playTime },
  { id: 'runs', tab: 'Runs', what: 'Runs finished', show: num },
  { id: 'jump', tab: 'Longest jump', what: "In any run where you didn't fall off the map", show: (v) => unit(v.toFixed(2), 's') },
  { id: 'airtime', tab: 'Air time', what: 'Time in the air, all jumps together', show: playTime },
  { id: 'speed', tab: 'Top speed', what: "In any run where you didn't fall off the map", show: (v) => unit(v.toFixed(1), 'km/h') },
  { id: 'longest', tab: 'Longest run', what: 'The slowest run that still made it to the finish', show: (v) => unit(v.toFixed(3), 's') }, // Lettuce's idea; the server takes 15 minutes at most
  { id: 'shortest', tab: 'Shortest run', what: 'The fastest finished run on any mountain', show: (v) => unit(v.toFixed(3), 's') },
];
