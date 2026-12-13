// Titles that unlock mid-run: watches the run tick by tick (RunTracker), and the moment a title's goal
// is reached (your stats before the run + this run so far) shows a "New title" toast and tells the
// server (log_run), so the title really is yours. Every run is sent once more when it ends.
// Only runs that count: today's mountain, with a leaderboard name, not a replay.
import type { SkierState } from './sim/skier.ts';
import { RunTracker, type RunStats } from './sim/runStats.ts';
import { titleTag } from './titleTag.ts';
import { TITLES, withRun, type Title, type TitleStat, type TitlesState } from './titles.ts';
import * as online from './net/online.ts';
import type { Sound } from './audio.ts';

export interface RunTitles {
  /** A new run starts (sends the last one first). */
  begin(): void;
  /** After each sim tick of your run. */
  tick(s: SkierState, input: number): void;
  /** The run ended (finish, menu): send its final stats. */
  end(): void;
}

const newId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.floor(Math.random() * 1e9)}`).slice(0, 40);

/** canCount: whether runs count right now (today's mountain, a name, a normal start). */
/** logged: the server has a whole run (daily quests may have moved on). */
/** paid: a title unlocked and the server has the run: collect its coins. */
export function setupRunTitles(titles: TitlesState, day: string, track: string, sound: Sound, toast: HTMLElement, canCount: () => boolean, paid: () => void, logged: () => void): RunTitles {
  const tracker = new RunTracker();
  let id = newId();
  let eligible = false;
  let base: Partial<Record<TitleStat, number>> = {};
  let found: ReadonlySet<string> = new Set();
  let sent = '';
  let count = 0;
  let hideAt = 0;
  let timer = 0;
  // Titles that come from runs (the others can't change mid-run).
  const runTitles = TITLES.filter((t) => ['runs', 'clean', 'nobrake', 'air', 'airtotal', 'speed', 'crashes', 'falls', 'shortcuts'].includes(t.stat));

  const send = (stats: RunStats) => {
    const body = JSON.stringify(stats);
    if (body === sent) return Promise.resolve();
    sent = body;
    return online.logRun(id, day, track, stats).then(() => {});
  };

  const show = (list: Title[]) => {
    toast.innerHTML = list.map((t) => `<span class="lab">New title</span>${titleTag(t)}${t.coins ? `<span class="tc">+${t.coins}<i class="coin" aria-hidden="true"></i></span>` : ''}`).join('<i class="sep"></i>');
    toast.hidden = false;
    toast.classList.remove('pop');
    void toast.offsetWidth; // restart the animation
    toast.classList.add('pop');
    sound.medal(list.some((t) => t.rarity === 'epic' || t.rarity === 'legendary') ? 'gold' : 'silver');
    hideAt = performance.now() + 2600;
    clearTimeout(timer);
    timer = window.setTimeout(() => performance.now() >= hideAt - 5 && (toast.hidden = true), 2600);
  };

  const flush = () => {
    if (!eligible || !(tracker.stats.topSpeed > 0)) return;
    const done = send({ ...tracker.stats });
    void done.then(() => {
      void titles.load(); // fresh totals for the next run
      logged();
    });
  };

  return {
    begin() {
      flush();
      tracker.reset();
      id = newId();
      sent = '';
      count = 0;
      eligible = false;
      base = { ...titles.stats };
      found = titles.found;
      toast.hidden = true;
    },
    tick(s, input) {
      if (!eligible) {
        if (s.tick > 1 || !canCount()) return; // decided at the first tick of the run
        eligible = true;
        base = { ...titles.stats };
        found = titles.found;
      }
      tracker.observe(s, input);
      if (++count % 6 !== 0 && !s.finished) return; // ten checks a second is plenty
      const now = withRun(base, tracker.stats, found, track);
      const fresh = runTitles.filter((t) => !titles.earned.has(t.id) && (now[t.stat] ?? 0) >= t.goal);
      if (!fresh.length) return;
      for (const t of fresh) titles.markEarned(t.id);
      show(fresh);
      void send({ ...tracker.stats }).then(paid);
    },
    end: flush,
  };
}
