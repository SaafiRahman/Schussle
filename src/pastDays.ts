// Past mountains: which days can be skied for the All time board. The last UI.pastFreeDays days are
// free for everyone; older ones need the supporter pack (the server checks the same in
// post_past_runs, supabase/schema.sql).
import { UI } from './config.ts';

/** today: today's mountain. open: a past day you can ski for the board. locked: older than the free
 * days, for supporters. future: not out yet. before: before the first day. */
export type DayState = 'today' | 'open' | 'locked' | 'future' | 'before';

/** A date (YYYY-MM-DD) n days later (negative: earlier). */
export const addDays = (date: string, n: number): string =>
  new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** The first day that's still free to ski. */
export const firstFreeDay = (today: string): string => addDays(today, -UI.pastFreeDays);

export function dayState(date: string, today: string, supporter: boolean): DayState {
  if (date > today) return 'future';
  if (date === today) return 'today';
  if (date < UI.dayOne) return 'before';
  return date >= firstFreeDay(today) || supporter ? 'open' : 'locked';
}
