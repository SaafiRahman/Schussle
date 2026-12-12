// Leaderboard: data (your name, posting your best, standings, the day's #1 run) and the
// leaderboard screen (10h / 11i) with its rename form. Your best is posted once it's saved; if
// that fails (offline, no name yet) it's posted again later. Everything here is optional: the
// game plays the same offline.
import { saveBest, type Best } from './best.ts';
import { NAME_ERRORS, nameProblem, tidyName } from './net/names.ts';
import * as online from './net/online.ts';
import { titleTag } from './titleTag.ts';
import { decodeRLE } from './sim/replay.ts';
import type { Track } from './track/types.ts';
import { medalDot, medalFor, medalsOf } from './medals.ts';

export interface TopRun {
  name: string;
  title?: string | null;
  time: number;
  inputs: number[]; // run-length encoded
  loadout?: unknown; // what they wore (untrusted: pass through cleanLoadout)
}

export interface LeaderboardUI {
  /** True while this track is today's mountain (only today's board takes runs). */
  live(): boolean;
  /** Your display name ('' = none yet, null = offline). */
  name(): Promise<string | null>;
  /** Save a name: null if saved, else the reason it wasn't. */
  saveName(raw: string): Promise<string | null>;
  /** Post your saved best if it isn't yet; your standing (null if offline / not posted). */
  postBest(): Promise<online.Standing | null>;
  /** Your standing today (null if offline or not on the board). Remembers the last rank. */
  standing(): Promise<online.Standing | null>;
  /** Your rank the last time it was looked up (before this run), or null. */
  readonly lastRank: number | null;
  board(): Promise<online.Board | null>;
  topRun(): Promise<TopRun | null>;
  /** The skier just ahead of a time today (see online.nextRun). */
  nextRun(time: number | null): Promise<{ run: online.NextRun | null } | null>;
  /** Fill the leaderboard screen (call when it opens). */
  render(): Promise<void>;
  /** Rename form on the leaderboard screen. */
  openRename(): void;
  closeRename(): boolean; // true if it was open
}

const fmt = (t: number) => t.toFixed(2);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};

/** True while typing in a text field (game keys must not fire then). */
export const typing = (e: Event): boolean => !!(e.target as HTMLElement | null)?.closest?.('input, textarea');

/** Live character counter for a name box. */
export function nameCounter(input: HTMLInputElement, count: HTMLElement): void {
  const show = () => (count.textContent = `${[...input.value].length}/16`);
  input.addEventListener('input', show);
  show();
}

/** onCoins: the server paid rewards and/or told us the balance (after posting a run, or when the game opens). */
export function setupLeaderboard(track: Track, mountain: string, getBest: () => Best | null,
  onCoins: (rewards: online.Reward[], coins: number | null | undefined) => void = () => {}): LeaderboardUI {
  const medals = medalsOf(track);
  const day = track.date;
  const trackKey = `${track.seed}.${track.reroll}.${track.generatorVersion}`;
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const el = {
    day: $('board-day'),
    mountain: $('board-mountain'),
    total: $('board-total'),
    closes: $('board-closes'),
    closesLabel: $('board-closes-label'),
    phone: $('board-stats-phone'),
    card: $('board-card'),
    list: $('board-list'),
    count: $('board-count'),
    rename: $<HTMLFormElement>('board-name'),
    renameInput: $<HTMLInputElement>('board-name-input'),
    renameErr: $('board-name-err'),
    renameButton: $('board-rename'),
    ghost: $('board-ghost'),
  };
  let name: string | null | undefined; // undefined = not asked yet, null = offline, '' = none picked
  let lastRank: number | null = null;
  let total: number | null = null;

  // Only today's mountain is on the leaderboard (with 15 minutes of grace after midnight).
  const live = () => day === online.gameDate() || day === online.gameDate(new Date(Date.now() - 15 * 60 * 1000));

  async function getName(): Promise<string | null> {
    if (name === undefined || name === null) name = await online.myName();
    return name;
  }

  async function saveName(raw: string): Promise<string | null> {
    const n = tidyName(raw);
    const problem = nameProblem(n);
    if (problem) return problem;
    const res = await online.setName(n);
    if (res !== 'ok') return NAME_ERRORS[res] ?? NAME_ERRORS.offline;
    name = n;
    return null;
  }

  async function postBest(): Promise<online.Standing | null> {
    const best = getBest();
    if (best?.inputs && !best.posted) {
      const st = await online.submitRun(day, trackKey, best.time, decodeRLE(best.inputs).length, best.inputs, best.loadout, medals);
      if (st) {
        best.posted = true;
        saveBest(track, best);
        onCoins(st.rewards ?? [], st.coins);
      }
      return st;
    }
    return (await online.fetchBoard(day, trackKey))?.me ?? null;
  }

  // --- The screen.
  function closesText(): void {
    const ms = online.msToReset();
    el.closes.textContent = live() ? hms(ms) : 'closed';
    el.closesLabel.textContent = live() ? 'Board closes in' : 'Board';
    const t = total === null ? '' : `${total} skier${total === 1 ? '' : 's'} · `;
    el.phone.textContent = `${t}${live() ? `closes in ${hms(ms)}` : 'a past day'}`;
  }
  setInterval(() => {
    if (document.getElementById('hud')?.dataset.mode === 'board') closesText();
  }, 1000);

  async function render(): Promise<void> {
    closeRename();
    // (The day line and difficulty badge are copied from the menu's heading, so it doesn't change.)
    el.mountain.textContent = mountain;
    closesText();
    el.list.innerHTML = '<li class="msg">Loading…</li>';
    el.count.textContent = '';
    const [board, n] = await Promise.all([online.fetchBoard(day, trackKey), getName()]);
    el.renameButton.textContent = n ? 'Change name' : 'Pick a name';
    el.renameButton.hidden = n === null;
    if (!board) {
      el.list.innerHTML = `<li class="msg">Couldn't reach the leaderboard. Your best is posted when it's back.</li>`;
      el.total.textContent = '–';
      el.ghost.hidden = true;
      return;
    }
    total = board.me.total;
    el.total.textContent = String(total);
    closesText();
    const first = board.rows[0]?.time;
    const row = (r: { rank: number; name: string; title?: string | null; time: number; me: boolean }) =>
      `<li class="board-row${r.me ? ' me' : ''}" data-name="${r.me ? '' : esc(r.name)}"><span class="rank">${r.rank}</span><span class="name">${esc(r.name)}${titleTag(r.title)}${r.me ? '<small>YOU</small>' : ''}</span>` +
      `<span class="gap">${r.rank === 1 || first === undefined ? '–' : `+${fmt(r.time - first)}`}</span><span class="time">${medalDot(medalFor(r.time, medals))}${fmt(r.time)}</span></li>`;
    let html = board.rows.map(row).join('');
    const me = board.me;
    if (me.rank !== null && me.time !== null && !board.rows.some((r) => r.me)) html += row({ rank: me.rank, name: n || 'You', time: me.time, me: true });
    el.list.innerHTML = html || '<li class="msg">No runs yet today. Be the first!</li>';
    el.count.textContent = board.rows.length ? `Showing 1–${board.rows.length} of ${total} · top 100 kept` : '';
    el.ghost.hidden = board.rows.length === 0 || (board.rows[0].me && board.rows.length === 1);
    el.list.querySelector('.me')?.scrollIntoView({ block: 'nearest' });
  }

  function openRename(): void {
    el.card.hidden = true;
    el.rename.hidden = false;
    el.renameErr.textContent = '';
    el.renameInput.value = name || '';
    el.renameInput.dispatchEvent(new Event('input'));
    el.renameInput.focus();
  }
  function closeRename(): boolean {
    if (el.rename.hidden) return false;
    el.rename.hidden = true;
    el.card.hidden = false;
    el.renameInput.blur();
    return true;
  }
  nameCounter(el.renameInput, $('board-name-count'));
  el.rename.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.renameErr.textContent = 'Saving…';
    const err = await saveName(el.renameInput.value);
    if (err) {
      el.renameErr.textContent = err;
      return;
    }
    void postBest(); // a best saved before you had a name
    void render();
  });
  el.renameButton.addEventListener('click', () => (el.rename.hidden ? openRename() : closeRename()));

  // In the background once the game is running: sign in, and post a best that didn't get posted.
  setTimeout(async () => {
    online.warmUp();
    const best = getBest();
    if (live() && best?.inputs && !best.posted && (await getName())) await postBest();
    // Coins: the balance, and podium rewards for days that have closed since you last played.
    const settled = await online.settleRewards();
    if (settled) onCoins(settled.rewards ?? [], settled.coins);
  }, 1500);

  return {
    live,
    name: getName,
    saveName,
    postBest,
    async standing() {
      if (!live() || !getBest()) return null;
      const st = (await online.fetchBoard(day, trackKey))?.me ?? null;
      if (st && st.rank !== null) {
        lastRank = st.rank;
        return st;
      }
      return null;
    },
    get lastRank() {
      return lastRank;
    },
    board: () => online.fetchBoard(day, trackKey),
    topRun: () => online.topRun(day, trackKey),
    nextRun: (time) => online.nextRun(day, trackKey, time),
    render,
    openRename,
    closeRename,
  };
}
