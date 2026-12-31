// Titles that unlock mid-run: watches the run tick by tick (RunTracker), and the moment a title's goal
// is reached (your stats before the run + this run so far) shows a "New title" toast and sends the
// server the run so far, so the title really is yours. Every run is sent when it ends; a run you
// restart waits for the next finish, so restarting doesn't cost a request each time.
// Only runs that count: today's mountain, with a leaderboard name, not a replay.
import type { SkierState } from './sim/skier.ts';
import { encodeRLE } from './sim/replay.ts';
import { RunTracker } from './sim/runStats.ts';
import { titleTag } from './titleTag.ts';
import { TITLES, withRun, type Title, type TitleStat, type TitlesState } from './titles.ts';
import * as online from './net/online.ts';
import type { Sound } from './audio.ts';

export interface RunTitles {
  /** A new run starts (the last one waits to be sent, if it hasn't been). */
  begin(): void;
  /** After each sim tick of your run. */
  tick(s: SkierState, input: number): void;
  /** The run ended (finish, menu): send it and the ones waiting. leaving: the page is closing. */
  end(leaving?: boolean): void;
  /** This run doesn't count after all: forget it. */
  drop(): void;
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
  let masks: number[] = []; // this run's inputs, tick by tick
  let packed = 0; // how many of them are sent or waiting
  let waiting: online.SentRun[] = [];
  let ahead: Partial<Record<TitleStat, number>> | null = null; // your stats with the runs the server doesn't have yet
  let aheadFound: ReadonlySet<string> | null = null; // and the shortcuts counted in them (else a restart counts the same one again)
  let count = 0;
  let hideAt = 0;
  let timer = 0;
  // Titles that come from runs (the others can't change mid-run).
  const runTitles = TITLES.filter((t) => ['runs', 'clean', 'nobrake', 'air', 'airtotal', 'speed', 'crashes', 'falls', 'shortcuts'].includes(t.stat));

  const MAX_WAITING = 8;
  /** Put this run with the ones to send (again, if it went on since). */
  const pack = () => {
    if (!eligible || !(tracker.stats.topSpeed > 0) || masks.length === packed) return;
    packed = masks.length;
    waiting = [...waiting.filter((r) => r.id !== id), { id, inputs: encodeRLE(masks) }];
  };
  const send = async (leaving = false): Promise<boolean> => {
    if (!waiting.length) return false;
    const runs = waiting;
    waiting = [];
    const ok = (await online.postRuns(day, track, runs, { leaving })) !== null;
    if (!ok && !leaving) waiting = [...runs.filter((r) => !waiting.some((w) => w.id === r.id)), ...waiting].slice(-MAX_WAITING); // again with the next ones
    return ok;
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

  const flush = (leaving = false) => {
    pack();
    void send(leaving).then((ok) => {
      if (!ok || leaving) return;
      void titles.load().then(() => waiting.length || (ahead = aheadFound = null)); // fresh totals for the next run
      logged();
    });
  };

  return {
    begin() {
      if (eligible && masks.length) {
        ahead = withRun(base, tracker.stats, found, track);
        const all = new Set(found);
        for (let i = 0; i < 16; i++) if (tracker.stats.shortcuts & (1 << i)) all.add(`${track}:${i}`);
        aheadFound = all;
      }
      pack();
      if (waiting.length >= MAX_WAITING) flush();
      tracker.reset();
      id = newId();
      masks = [];
      packed = 0;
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
        base = { ...(ahead ?? titles.stats) };
        found = aheadFound ?? titles.found;
      }
      masks.push(input);
      tracker.observe(s, input);
      if (++count % 6 !== 0 && !s.finished) return; // ten checks a second is plenty
      const now = withRun(base, tracker.stats, found, track);
      const fresh = runTitles.filter((t) => !titles.earned.has(t.id) && (now[t.stat] ?? 0) >= t.goal);
      if (!fresh.length) return;
      for (const t of fresh) titles.markEarned(t.id);
      show(fresh);
      pack();
      void send().then((ok) => ok && paid());
    },
    end: flush,
    drop() {
      eligible = false;
      masks = [];
      packed = 0;
      waiting = waiting.filter((r) => r.id !== id);
    },
  };
}
