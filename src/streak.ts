// Your streak: days in a row with a finished run. The server counts it (my_streak in schema.sql)
// and pays for it with the first run of the day.
import * as online from './net/online.ts';
import { adminEnabled } from './admin.ts';

export type Streak = online.StreakInfo;

/** Null = unknown (offline, no name yet, or a database without my_streak). Dev only: ?streak=3 or ?streak=3,today. */
export async function loadStreak(): Promise<Streak | null> {
  const q = adminEnabled() ? new URLSearchParams(location.search).get('streak') : null;
  if (q !== null) {
    const days = parseInt(q, 10) || 0;
    return { days, today: q.includes('today'), next: Math.min(days + 1, 7) * 10 };
  }
  return online.myStreak();
}

const FLAME = '<svg class="flame" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1c1 4 7 7 7 13a7 7 0 0 1-14 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 3-5 2-10z"/></svg>';

/** The menu's dock: "3 days", and "ski today" while today would still add to it. */
export const streakStat = (s: Streak) => `${FLAME}${s.days} <small>${s.days === 1 ? 'day' : 'days'}${s.today ? '' : ' · ski today'}</small>`;

/** The finish screen, once today counts. */
export const streakNote = (s: Streak) => (s.days > 1
  ? `${FLAME}<span><b>${s.days}-day streak.</b> Ski tomorrow for +${s.next} coins</span>`
  : `${FLAME}<span>Ski tomorrow too for a <b>2-day streak</b>: +${s.next} coins</span>`);
