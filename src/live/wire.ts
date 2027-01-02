// The quick way between the games in a match: every key someone presses goes straight to the others (Supabase Realtime,
// about 0.05 s) instead of with the check-in once a second. Between two keys they go on doing the last thing, so the
// others know where they are right now. Only for what you see: times, places and cuts come from the server
// (supabase/live.sql), which never reads this. If it doesn't connect, everyone is shown late, from the check-ins.
import { LIVE } from '../config.ts';
import * as online from '../net/online.ts';

/** i: whose slot. r: which try. a: when it set off, ms after the match's start. k: what they pressed, run-length encoded (all of it: a lost message doesn't matter). */
export interface WireRun { i: number; r: number; a: number | null; k: number[] }

const whole = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
/** Anyone in the match could send anything: only what a game would send gets through. */
function clean(m: unknown): WireRun | null {
  const w = m as WireRun;
  if (!w || !whole(w.i, 99) || !whole(w.r, 1e6) || !(w.a === null || (typeof w.a === 'number' && Math.abs(w.a) < 1e8)) || !Array.isArray(w.k) || w.k.length > LIVE.wireKeys * 2 || w.k.length % 2) return null;
  let ticks = 0;
  for (let i = 0; i < w.k.length; i += 2) {
    if (!whole(w.k[i], 63) || !whole(w.k[i + 1], LIVE.wireTicks)) return null;
    ticks += w.k[i + 1];
  }
  return ticks <= LIVE.wireTicks ? { i: w.i, r: w.r, a: w.a, k: w.k } : null;
}

export interface Wire {
  /** Every frame, while you're in it: your slot, try, ticks so far and the keys down in the last one. all: everything pressed (only asked for when it's sent). */
  you(slot: number, run: number, ticks: number, mask: number, at: () => number | null, all: () => number[]): void;
  close(): void;
}

export function setupWire(room: string, hear: (m: WireRun) => void): Wire {
  let link: online.LiveLink | null = null, closed = false;
  void online.liveLink(room, (m) => {
    const w = clean(m);
    if (w) hear(w);
  }).then((l) => {
    if (closed) l?.close();
    else link = l;
  });
  let sentAt = -Infinity, sentRun = -1, sentMask = -1, sentOff = false, sentTicks = 0;
  return {
    you(slot, run, ticks, mask, at, all) {
      if (!link) return;
      const now = performance.now(), off = ticks > 0;
      const news = run !== sentRun || off !== sentOff || (off && mask !== sentMask);
      const quiet = off && ticks !== sentTicks && now - sentAt > LIVE.wireQuiet * 1000; // (still at it: they may have missed one, or drifted)
      if (!(news && (now - sentAt > LIVE.wireGap * 1000 || run !== sentRun)) && !quiet) return;
      const k = all();
      if (k.length > LIVE.wireKeys * 2) return;
      if (!link.send({ i: slot, r: run, a: off ? at() : null, k } satisfies WireRun)) return;
      sentAt = now;
      sentRun = run;
      sentMask = mask;
      sentOff = off;
      sentTicks = ticks;
    },
    close() {
      closed = true;
      link?.close();
      link = null;
    },
  };
}
