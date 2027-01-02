// Leaderboard: data (your name, posting your best, standings, the day's #1 run) and the
// leaderboard screen (10h / 11i) with its rename form. Your best is posted once it's saved; if
// that fails (offline, no name yet) it's posted again later. Everything here is optional: the
// game plays the same offline.
import { saveBest, type Best } from './best.ts';
import { NAME_ERRORS, nameProblem, tidyName } from './net/names.ts';
import { playTime, RECORDS } from './records.ts';
import * as online from './net/online.ts';
import { flagTag, setupFlagPick } from './flags.ts';
import { supporterMark, titleTag } from './titleTag.ts';
import { closeReport, reportButton, watchReports } from './reportName.ts';
import type { Track } from './track/types.ts';
import { mountainName, shortDate } from './track/names.ts';
import { UI } from './config.ts';
import { medalDot, medalFor, medalsOf } from './medals.ts';
import { dayState } from './pastDays.ts';
import { watchTips } from './titleTip.ts';

export interface LeaderboardUI {
  /** True while this track is today's mountain (coins, quests, streak and titles only count there). */
  live(): boolean;
  /** True if runs on this mountain go on a board: today's, or a past mountain you may ski (src/pastDays.ts). */
  ranked(): boolean;
  /** True if this mountain's day has closed (a past mountain). */
  past(): boolean;
  /** Which board of a past mountain is showing: the day's final one, or with after-hours runs too. */
  readonly scope: 'day' | 'all';
  /** Your display name ('' = none yet, null = offline). */
  name(): Promise<string | null>;
  /** The same without asking: undefined = not loaded yet. */
  readonly knownName: string | null | undefined;
  /** Save a name: null if saved, else the reason it wasn't. */
  saveName(raw: string): Promise<string | null>;
  /** Post your saved best if it isn't yet; your standing (null if offline / not posted). */
  postBest(): Promise<online.Standing | null>;
  /** Your standing today (null if offline or not on the board). Remembers the last rank. */
  standing(): Promise<online.Standing | null>;
  /** Your rank the last time it was looked up (before this run), or null. */
  readonly lastRank: number | null;
  board(): Promise<online.Board | null>;
  /** Light up the Race button of the skier being raced (null = nobody picked). */
  markRacing(name: string | null): void;
  /** The skier just ahead of a time today (see online.nextRun). */
  nextRun(time: number | null): Promise<{ run: online.NextRun | null } | null>;
  /** The run of a skier on the loaded mountain's board (null = yours). */
  watchRun(name: string | null): Promise<online.Watched | null>;
  /** The run behind a "Race me" link, with the code in it. */
  sharedRun(name: string, code: string | null): Promise<online.Watched | null>;
  /** Runs on the loaded mountain you may watch: your friends' first, then the rest of the top 100. */
  watchable(): Promise<online.BoardRow[]>;
  /** Names on the board as it's showing that can be watched together (yours is ''). */
  shownNames(): string[];
  /** Fill the leaderboard screen (call when it opens): the loaded mountain's day. */
  render(keep?: boolean): Promise<void>; // keep: the day it's already showing
  /** Flip the board to an earlier (-1) or later (1) day. */
  flip(by: number): void;
  /** Show a message under the list. */
  say(text: string): void;
  /** The day the board is showing. */
  readonly shownDay: string;
  /** Show an all-time record (the Records tab). */
  openRecord(stat: online.RecordStat): void;
  /** Rename form on the leaderboard screen. */
  openRename(): void;
  closeRename(): boolean; // true if it was open
  /** The flag by your name: '' none, null not known (offline, or no name yet). */
  country(): Promise<string | null>;
  /** Pick a flag. True if saved. */
  setCountry(code: string): Promise<boolean>;
}

// What a run was played on (the game sends it with the run; older runs have none).
const DEVICE = {
  pc: '<span class="dev" title="Played on a computer"><svg viewBox="0 0 16 16" aria-label="computer"><rect x="1.5" y="2.5" width="13" height="8.5" rx="1.2"/><path d="M5.5 14h5M8 11v3"/></svg></span>',
  mobile: '<span class="dev" title="Played on a phone"><svg viewBox="0 0 16 16" aria-label="phone"><rect x="4.5" y="1.5" width="7" height="13" rx="1.6"/><path d="M7 12.2h2"/></svg></span>',
};
const PLAY = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.6v8.8a.6.6 0 0 0 .9.5l7-4.4a.6.6 0 0 0 0-1l-7-4.4a.6.6 0 0 0-.9.5z"/></svg>';
const FRIEND = '<i class="fr" role="img" aria-label="Friend" title="Your friend"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="4.6" r="3.4"/><path d="M1.6 14.6a6.4 6.4 0 0 1 12.8 0z"/></svg></i>';
const LOCK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 7V5.2a3.8 3.8 0 0 1 7.6 0V7h.4c.7 0 1.3.6 1.3 1.3v4.9c0 .7-.6 1.3-1.3 1.3H3.8c-.7 0-1.3-.6-1.3-1.3V8.3c0-.7.6-1.3 1.3-1.3zm1.8 0h4V5.2a2 2 0 0 0-4 0z"/></svg>';
const fmt = (t: number) => t.toFixed(UI.timeDecimals);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};

/** True while typing in a text field or using a drop-down (game keys must not fire then). */
export const typing = (e: Event): boolean => !!(e.target as HTMLElement | null)?.closest?.('input, textarea, select');

/** Live character counter for a name box. */
export function nameCounter(input: HTMLInputElement, count: HTMLElement): void {
  const show = () => (count.textContent = `${[...input.value].length}/16`);
  input.addEventListener('input', show);
  show();
}

/** head: fill the screen's heading (day, difficulty) for a mountain. onCoins: the server paid rewards and/or told us the balance (after posting a run, or when the game opens). */
export function setupLeaderboard(track: Track, getBest: () => Best | null, head: (t: Track) => void,
  onCoins: (rewards: online.Reward[], coins: number | null | undefined) => void = () => {},
  supporter: () => boolean = () => false,
  visiting: () => boolean = () => false): LeaderboardUI { // only here to watch a run: this isn't the mountain you're skiing
  const day = track.date;
  const keyOf = (t: Track) => `${t.seed}.${t.reroll}.${t.generatorVersion}`;
  const trackKey = keyOf(track);
  // The board can also show other days (flip): their mountains are loaded for the key, name and medals.
  let shown = track;
  let token = 0;
  const tracks = new Map<string, Promise<Track | null>>([[day, Promise.resolve(track)]]);
  const trackOf = (d: string): Promise<Track | null> => {
    let p = tracks.get(d);
    if (!p) {
      p = fetch(`/tracks/${d}.json`).then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? (r.json() as Promise<Track>) : null)).catch(() => null);
      tracks.set(d, p);
      void p.then((t) => t || tracks.delete(d)); // failed: try again next time
    }
    return p;
  };
  const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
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
    country: $<HTMLSelectElement>('board-country'),
    flag: $('board-flag'),
    renameButton: $('board-rename'),
    prev: $<HTMLButtonElement>('board-prev'),
    scope: $('board-scope'),
    next: $<HTMLButtonElement>('board-next'),
  };
  // Phones: the card starts below the title, which grows when the difficulty pill or a long name
  // wraps (user, 2026-12-19: it covered "49 Schusslers").
  const titleBlock = document.querySelector<HTMLElement>('#board .title-block'), boardEl = $('board');
  if (titleBlock && 'ResizeObserver' in window) new ResizeObserver(() => {
    boardEl.style.setProperty('--board-top', `${titleBlock.offsetTop + titleBlock.offsetHeight + 10}px`);
  }).observe(titleBlock);
  let name: string | null | undefined; // undefined = not asked yet, null = offline, '' = none picked
  let country: string | null = null; // the flag by your name: '' = none, null = not known (offline, or no name yet)
  let lastRank: number | null = null;
  let total: number | null = null;

  // Only today's mountain is on the leaderboard (with 15 minutes of grace after midnight).
  const open = (d: string) => d === online.gameDate() || d === online.gameDate(new Date(Date.now() - 15 * 60 * 1000));
  const live = () => open(day);
  // Past mountains: a closed day has two boards, the day's final one and All time (with runs since).
  watchTips(); // the After hours hints use the game's hover card (src/titleTip.ts)
  const isPast = (d: string) => d < online.gameDate() && !open(d);
  const ranked = () => live() || (isPast(day) && dayState(day, online.gameDate(), supporter()) === 'open');
  const urlScope = new URLSearchParams(location.search).get('scope'); // (watching a run from another day's board reloads the page)
  // Past mountains open on the day's own results; after-hours runs (skied after it closed) are a toggle (user, 2026-12-22).
  let scope: 'day' | 'all' = urlScope === 'all' ? 'all' : 'day';
  const allTime = (d: string) => isPast(d) && scope === 'all';
  let friendsOnly = false; // the Friends tab
  let record: online.RecordStat | null = null; // the Records tab, and which one
  let lastRecord: online.RecordStat = RECORDS[0].id;
  let rowsShown: online.BoardRow[] = [];

  async function getName(): Promise<string | null> {
    if (name === undefined || name === null) name = await online.myName();
    return name;
  }

  async function loadCountry(): Promise<void> {
    country ??= await online.myCountry();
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
      const st = await online.submitRun(day, trackKey, best.inputs, best.loadout, best.device);
      if (st) {
        best.posted = true;
        saveBest(track, best);
        onCoins(st.rewards ?? [], st.coins);
      }
      return st;
    }
    return (await online.fetchBoard(day, trackKey, 0, 1, isPast(day)))?.me ?? null;
  }

  // --- The screen.
  // Rows per page. On the dev server only, ?page=N in the address shrinks it, to try paging and the
  // pinned row with few players.
  const devPage = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('page')) : 0;
  const pageSize = devPage >= 1 ? Math.floor(devPage) : UI.boardPage;
  // Under the time (the title has the line under the name): attempts and time skied, which can be
  // switched off, and on phones what it was skied on (computers have room for that beside the name;
  // it's in both places, style.css shows one). Little signs; hover for the words.
  const underTime = (device?: 'pc' | 'mobile' | null, e?: online.Effort) => (device || e?.attempts ? `<span class="under">${device ? DEVICE[device] : ''}${e?.attempts ? effortLine(e) : ''}</span>` : '');
  const effortLine = (e: online.Effort) => {
    const n = e.attempts.toLocaleString('en-US'), t = playTime(e.seconds), word = `attempt${e.attempts === 1 ? '' : 's'}`;
    return `<span class="eff" data-hint-head="${n} ${word}" data-hint="${t} skiing on this mountain" aria-label="${n} ${word}, ${t} skiing"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 1.8v3.4H9.6"/></svg>${n}<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M8 4.8V8l2.2 1.4"/></svg>${t.replace(/h .*/, 'h')}</span>`;
  };
  let effort: online.Effort | null = null; // yours on the mountain shown
  function effortText(): void {
    document.querySelectorAll<HTMLElement>('.board-mine').forEach((d) => (d.hidden = !effort?.attempts));
    if (!effort?.attempts) return;
    $('board-attempts').textContent = effort.attempts.toLocaleString('en-US');
    $('board-played').textContent = playTime(effort.seconds);
  }
  function closesText(): void {
    if (record) return;
    const ms = online.msToReset();
    const live = open(shown.date), all = allTime(shown.date);
    $('board-total-label').textContent = live ? 'Schusslers today' : all ? 'Schusslers, after hours too' : 'Schusslers that day';
    el.closes.textContent = live ? hms(ms) : 'final';
    el.closesLabel.textContent = live ? 'Board closes in' : 'Board';
    const t = total === null ? '' : `${total} Schussler${total === 1 ? '' : 's'} · `;
    el.phone.textContent = `${t}${live ? `closes in ${hms(ms)}` : all ? 'final standings + after hours' : 'final standings'}${effort?.attempts ? ` · you: ${effort.attempts.toLocaleString('en-US')} attempt${effort.attempts === 1 ? '' : 's'}, ${playTime(effort.seconds)}` : ''}`;
  }
  setInterval(() => {
    if (document.getElementById('hud')?.dataset.mode === 'board') closesText();
  }, 1000);

  let racing: string | null = null;
  function mark(): void {
    el.list.querySelectorAll<HTMLElement>('button.race').forEach((b) => {
      const n = b.closest<HTMLElement>('li')!.dataset.name!;
      const on = n === racing;
      b.classList.toggle('on', on);
      b.textContent = on ? 'Racing' : 'Race';
      b.title = on ? 'Stop: back to whoever is just ahead of you' : `Race ${n}'s ghost`;
    });
    $('board-race-head').hidden = !el.list.querySelector('.race');
    $('board-compare').hidden = !friendsOnly || rowsShown.length < 2;
  }
  async function render(): Promise<void> {
    closeRename();
    closeReport();
    boardEl.classList.toggle('records', !!record);
    el.list.classList.remove('wait');
    document.querySelectorAll<HTMLElement>('#board-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === (record ? 'records' : friendsOnly ? 'friends' : 'all')));
    $('board-records').hidden = !record;
    if (record) return renderRecord(record);
    const mine = ++token;
    const here = shown;
    const medals = medalsOf(here);
    head(here);
    el.mountain.textContent = here.name ?? mountainName(here.date);
    el.prev.disabled = here.date <= UI.dayOne;
    el.next.disabled = here.date >= online.gameDate();
    total = null;
    el.total.textContent = '–';
    effort = null;
    effortText();
    void online.myEffort(here.date, keyOf(here)).then((e) => {
      if (mine !== token) return;
      effort = e;
      effortText();
      closesText();
    });
    const all = allTime(here.date);
    el.scope.hidden = !isPast(here.date);
    // Another day's board: ski that mountain (the calendar says if it's for supporters).
    $('board-ski').hidden = (here.date === track.date && !visiting()) || (here.date !== online.gameDate() && !isPast(here.date));
    el.scope.setAttribute('aria-pressed', String(all));
    closesText();
    $('board-foot').classList.remove('note');
    el.list.innerHTML = '<li class="msg">Loading…</li>';
    el.count.textContent = '';
    rowsShown = [];
    mark();
    const [board, n] = await Promise.all([friendsOnly ? online.friendsBoard(here.date, keyOf(here), all) : online.fetchBoard(here.date, keyOf(here), 0, pageSize, all), getName(), loadCountry()]);
    if (mine !== token) return; // flipped on meanwhile
    el.renameButton.textContent = n ? 'Name & flag' : 'Pick a name';
    el.renameButton.hidden = n === null;
    if (!board) {
      el.list.innerHTML = `<li class="msg">Couldn't reach the leaderboard. Your best is posted when it's back.</li>`;
      el.total.textContent = '–';
      return;
    }
    // Dev server only: ?me=Name shows the board as that player (their row is "you"), to try the pinned row.
    const devMe = import.meta.env.DEV ? new URLSearchParams(location.search).get('me')?.toLowerCase() : null;
    let myName = n;
    if (devMe) {
      const w = await online.watchRun(here.date, keyOf(here), devMe, all), run = w?.run ?? w?.locked;
      if (mine !== token) return;
      board.me = { ...board.me, rank: run?.rank ?? null, time: run?.time ?? null };
      myName = run?.name ?? n;
    }
    const asMe = (rows: online.BoardRow[]) => (devMe ? rows.map((r) => ({ ...r, me: r.name.toLowerCase() === devMe })) : rows);
    board.rows = asMe(board.rows);
    total = board.me.total;
    el.total.textContent = String(total);
    closesText();
    const first = board.rows[0]?.time;
    const row = (r: { rank: number; name: string; country?: string | null; title?: string | null; supporter?: boolean; time: number; me: boolean; device?: 'pc' | 'mobile' | null; late?: boolean; watch?: boolean; friend?: boolean; private?: boolean; effort?: online.Effort }) =>
      `<li class="board-row${r.me ? ' me' : ''}${r.late ? ' late' : ''}" data-name="${r.me ? '' : esc(r.name)}"><span class="rank">${r.rank}</span><span class="name"><span class="nl">${flagTag(r.country)}<span class="nm${r.name.length > 13 ? ' longer' : r.name.length > 10 ? ' long' : ''}" title="${esc(r.name)}">${esc(r.name)}</span>${supporterMark(r.supporter)}${r.late ? `<i class="later-ico" data-hint-head="After hours" data-hint="Skied after ${shortDate(here.date)} ended, so it's not in that day's results." aria-label="After hours"></i>` : ''}${r.device ? DEVICE[r.device] : ''}${r.me ? '<small>YOU</small>' : r.friend && !friendsOnly ? FRIEND : ''}</span>${titleTag(r.title, false, true)}</span>` +
      `<span class="rep">${r.me ? '' : reportButton(r.name)}</span>` + // its own column: the same place on every row
      `<span class="gap">${r.rank === 1 || first === undefined ? '–' : `+${fmt(r.time - first)}`}</span><span class="time">${medalDot(medalFor(r.time, medals))}${fmt(r.time)}${underTime(r.device, r.effort)}</span>${here !== track ? '' : r.me || r.watch === false ? '<span class="race"></span>' : '<button type="button" class="race"></button>'}${r.watch === false
        ? `<button type="button" class="watch locked"${r.private ? ' data-private' : ''} title="${r.private ? 'Private' : `For ${esc(r.name)}'s friends`} until the day is over" aria-label="${esc(r.name)}'s run is ${r.private ? 'private' : 'for friends'} until the day is over">${LOCK}</button>`
        : `<button type="button" class="watch" title="Watch this run" aria-label="Watch ${r.me ? 'your' : `${esc(r.name)}'s`} run">${PLAY}</button>`}</li>`;
    const me = board.me;
    rowsShown = board.rows;
    if (friendsOnly) {
      const alone = !board.rows.some((r) => !r.me);
      el.list.innerHTML = board.rows.map(row).join('')
        + (alone ? `<li class="msg">${open(here.date) ? 'None of your friends have a time on this mountain yet.' : 'None of your friends skied this mountain.'} Add friends to see how you compare, watch each other's runs and race their ghosts.</li><li class="msg more"><button type="button" class="add-friends">Add friends</button></li>` : '');
      el.count.textContent = '';
      mark();
      return;
    }
    let loaded = board.rows.length, meShown = board.rows.some((r) => r.me), loading = false;
    // Your row pinned under the list while your rank isn't loaded yet.
    const pinMe = () => (me.rank !== null && me.time !== null && !meShown ? row({ rank: me.rank, name: myName || 'You', country, time: me.time, me: true, effort: effort ?? undefined }).replace('board-row', 'board-row pinned') : '');
    const more = () => (loaded < (total ?? 0) ? '<li class="msg more"><button type="button">Show more</button></li>' : '');
    const counted = () => (el.count.textContent = loaded ? `Showing 1–${loaded} of ${total}` : '');
    el.list.innerHTML = board.rows.map(row).join('') + more() + pinMe() || `<li class="msg">${open(here.date) ? 'No runs yet today. Be the first!' : all ? 'No runs on this mountain yet. Be the first!' : 'Nobody posted a run that day.'}</li>`;
    counted();
    mark();
    el.list.querySelector('.me:not(.pinned)')?.scrollIntoView({ block: 'nearest' });

    // The next page, when "Show more" is clicked or scrolled into view.
    const loadMore = async () => {
      const slot = el.list.querySelector<HTMLElement>('li.more');
      if (loading || !slot || mine !== token) return;
      loading = true;
      slot.querySelector('button')!.textContent = 'Loading…';
      const page = await online.fetchBoard(here.date, keyOf(here), loaded, pageSize, all);
      loading = false;
      if (mine !== token) return; // flipped or reopened meanwhile
      if (!page) {
        slot.querySelector('button')!.textContent = "Couldn't load more. Try again";
        return;
      }
      const fresh = asMe(page.rows).filter((r) => r.rank > loaded); // (runs posted meanwhile can shift ranks; never repeat one)
      if (fresh.length) loaded = fresh[fresh.length - 1].rank;
      total = Math.max(page.me.total, loaded);
      el.total.textContent = String(total);
      if (!page.rows.length) total = loaded; // nothing past here after all
      meShown ||= fresh.some((r) => r.me);
      el.list.querySelector('li.pinned')?.remove();
      slot.insertAdjacentHTML('beforebegin', fresh.map(row).join(''));
      slot.insertAdjacentHTML('afterend', more() + pinMe());
      slot.remove();
      counted();
      mark();
      watchMore();
    };
    const watchMore = () => {
      const slot = el.list.querySelector<HTMLElement>('li.more');
      if (!slot) return;
      slot.querySelector('button')!.addEventListener('click', () => void loadMore());
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((es) => {
          if (!es.some((e) => e.isIntersecting)) return;
          io.disconnect();
          void loadMore();
        }, { root: el.list, rootMargin: '0px 0px 300px 0px' });
        io.observe(slot);
      }
    };
    watchMore();
  }

  /** The Records tab: the top 25 of one all-time record, and your own place under it. */
  async function renderRecord(stat: online.RecordStat): Promise<void> {
    const mine = ++token, r = RECORDS.find((x) => x.id === stat)!;
    lastRecord = stat;
    const tabs = $('board-records');
    tabs.querySelectorAll<HTMLElement>('button').forEach((b) => {
      const on = b.dataset.v === stat;
      b.classList.toggle('on', on);
      if (on) tabs.scrollTo({ left: b.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); // (one row; phones swipe it)
    });
    recordEdges();
    el.day.textContent = 'ALL-TIME RECORDS';
    el.mountain.textContent = r.tab;
    el.phone.textContent = $('board-record-what').textContent = r.what;
    el.scope.hidden = $('board-ski').hidden = true;
    $('board-foot').classList.remove('note');
    if (el.list.querySelector('.value')) el.list.classList.add('wait'); // from another record: no flash of "Loading…"
    else el.list.innerHTML = '<li class="msg">Loading…</li>';
    el.count.textContent = '';
    rowsShown = [];
    mark();
    const [board, n] = await Promise.all([online.records(stat), getName(), loadCountry()]);
    if (mine !== token) return; // another tab meanwhile
    el.list.classList.remove('wait');
    el.renameButton.textContent = n ? 'Name & flag' : 'Pick a name';
    el.renameButton.hidden = n === null;
    if (!board) {
      el.list.innerHTML = `<li class="msg">Couldn't load the records. Try again in a moment.</li>`;
      return;
    }
    const row = (x: online.RecordRow) =>
      `<li class="board-row${x.me ? ' me' : ''}" data-name="${x.me ? '' : esc(x.name)}"><span class="rank top${x.rank}">${x.rank}</span><span class="name"><span class="nl">${flagTag(x.country)}<span class="nm${x.name.length > 13 ? ' longer' : x.name.length > 10 ? ' long' : ''}" title="${esc(x.name)}">${esc(x.name)}</span>${supporterMark(x.supporter)}${x.me ? '<small>YOU</small>' : ''}</span>${titleTag(x.title, false, true)}</span><span class="value">${r.show(x.value)}</span></li>`;
    const pinned = board.me && !board.rows.some((x) => x.me) ? row({ ...board.me, name: n || 'You', country, me: true }).replace('board-row', 'board-row pinned') : '';
    el.list.innerHTML = board.rows.map(row).join('') + pinned || '<li class="msg">Nobody is on this one yet.</li>';
    el.count.textContent = `Top ${UI.recordsTop} of all time · counted every 10 minutes`;
    el.list.scrollTop = 0;
  }
  /** Which ends of the row of records fade out (there's more that way). */
  function recordEdges(): void {
    const t = $('board-records');
    t.classList.toggle('left', t.scrollLeft > 4);
    t.classList.toggle('right', t.scrollLeft < t.scrollWidth - t.clientWidth - 4);
  }
  $('board-records').addEventListener('scroll', recordEdges, { passive: true });
  addEventListener('resize', recordEdges);
  $('board-records').addEventListener('wheel', (e) => { // (a mouse has no sideways)
    const t = $('board-records');
    if (t.scrollWidth > t.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.preventDefault(), (t.scrollLeft += e.deltaY);
  }, { passive: false });
  $('board-records').innerHTML = RECORDS.map((r) => `<button type="button" data-v="${r.id}">${r.tab}</button>`).join('');
  $('board-records').addEventListener('click', (e) => {
    const v = (e.target as Element).closest<HTMLElement>('button')?.dataset.v as online.RecordStat | undefined;
    if (!v || v === record) return;
    record = v;
    void render();
  });

  /** A message under the list (phones hide that line otherwise). */
  function say(text: string): void {
    el.count.textContent = text;
    $('board-foot').classList.add('note');
  }
  function flip(by: number): void {
    if (record) return;
    const to = addDays(shown.date, by);
    if (to < UI.dayOne || to > online.gameDate() || !el.rename.hidden) return;
    const mine = ++token;
    void trackOf(to).then((t) => {
      if (mine !== token) return;
      if (!t) {
        say("Couldn't load that day.");
        return;
      }
      shown = t;
      void render();
    });
  }
  $('board-tabs').addEventListener('click', (e) => {
    const v = (e.target as Element).closest<HTMLElement>('button')?.dataset.v;
    if (!v || v === (record ? 'records' : friendsOnly ? 'friends' : 'all')) return;
    record = v === 'records' ? lastRecord : null;
    if (!record) friendsOnly = v === 'friends';
    void render();
  });
  watchReports(el.list);
  el.prev.addEventListener('click', () => flip(-1));
  el.scope.addEventListener('click', () => {
    scope = scope === 'all' ? 'day' : 'all';
    void render();
  });
  el.next.addEventListener('click', () => flip(1));

  function openRename(): void {
    el.card.hidden = true;
    el.rename.hidden = false;
    el.renameErr.textContent = '';
    el.renameInput.value = name || '';
    el.renameInput.dispatchEvent(new Event('input'));
    el.country.value = country ?? '';
    el.country.dispatchEvent(new Event('change'));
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
  setupFlagPick(el.country, el.flag);
  el.rename.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.renameErr.textContent = 'Saving…';
    const err = await saveName(el.renameInput.value);
    if (err) {
      el.renameErr.textContent = err;
      return;
    }
    const picked = el.country.value;
    if (picked !== (country ?? '')) { // (after the name: a new player has no profile to put it on before)
      if (!(await online.setCountry(picked))) {
        el.renameErr.textContent = "Your name is saved, but the flag isn't. Try again in a moment.";
        return;
      }
      country = picked;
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
    ranked,
    past: () => isPast(day),
    get scope() {
      return scope;
    },
    name: getName,
    async country() {
      await loadCountry();
      return country;
    },
    async setCountry(code) {
      if (!(await online.setCountry(code))) return false;
      country = code;
      return true;
    },
    get knownName() {
      return name;
    },
    saveName,
    postBest,
    async standing() {
      if (!ranked() || !getBest()) return null;
      const st = (await online.fetchBoard(day, trackKey, 0, 1, isPast(day)))?.me ?? null;
      if (st && st.rank !== null) {
        lastRank = st.rank;
        return st;
      }
      return null;
    },
    get lastRank() {
      return lastRank;
    },
    board: () => online.fetchBoard(day, trackKey, 0, 100, isPast(day)),
    markRacing(n) {
      racing = n;
      mark();
    },
    nextRun: (time) => online.nextRun(day, trackKey, time, isPast(day)),
    watchRun: (n) => online.watchRun(day, trackKey, n, allTime(day)),
    sharedRun: (n, code) => (code ? online.sharedRun(day, trackKey, n, code) : online.watchRun(day, trackKey, n)),
    async watchable() {
      const all = allTime(day);
      const [f, b] = await Promise.all([online.friendsBoard(day, trackKey, all), online.fetchBoard(day, trackKey, 0, 100, all)]);
      const rows = [...(f?.rows ?? []), ...(b?.rows ?? [])].filter((r) => r.watch !== false);
      return rows.filter((r, i) => rows.findIndex((x) => x.name === r.name) === i);
    },
    shownNames: () => rowsShown.filter((r) => r.watch !== false).map((r) => (r.me ? '' : r.name)),
    render(keep = false) {
      if (!keep) {
        shown = track;
        record = null;
      }
      return render();
    },
    openRecord(stat) {
      record = stat;
      void render();
    },
    flip,
    say,
    get shownDay() {
      return shown.date;
    },
    openRename,
    closeRename,
  };
}
