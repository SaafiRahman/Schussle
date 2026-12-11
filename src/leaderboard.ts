// Leaderboard UI: the 🏆 panel (top 100 + you), picking a display name, and posting your best.
// Your best for the day is posted once it's saved; if that fails (offline, no name yet) it's
// posted again later. Everything here is optional: the game plays the same offline.
import { saveBest, type Best } from './best.ts';
import { NAME_ERRORS, nameProblem, tidyName } from './net/names.ts';
import * as online from './net/online.ts';
import { decodeRLE } from './sim/replay.ts';
import type { Track } from './track/types.ts';

export interface LeaderboardUI {
  /** A valid run just finished (and the best was saved if it was one): post/show your standing. */
  finished(): void;
}

const fmt = (t: number) => t.toFixed(2);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** True while typing in a text field (game keys must not fire then). */
export const typing = (e: Event): boolean => !!(e.target as HTMLElement | null)?.closest?.('input, textarea');

export function setupLeaderboard(track: Track, getBest: () => Best | null): LeaderboardUI {
  const day = track.date;
  const trackKey = `${track.seed}.${track.reroll}.${track.generatorVersion}`;
  const el = {
    button: document.getElementById('board-button')!,
    panel: document.getElementById('board')!,
    close: document.getElementById('board-close')!,
    sub: document.getElementById('board-sub')!,
    list: document.getElementById('board-list')!,
    you: document.getElementById('board-you')!,
    post: document.getElementById('post')!,
  };
  let name: string | null | undefined; // undefined = not asked yet, null = offline, '' = none picked
  let finishToken = 0;

  // Only today's mountain is on the leaderboard (with 15 minutes of grace after midnight).
  const live = () => day === online.gameDate() || day === online.gameDate(new Date(Date.now() - 15 * 60 * 1000));

  async function getName(): Promise<string | null> {
    if (name === undefined || name === null) name = await online.myName();
    return name;
  }

  /** A name box in `host`; calls done() once a name is saved. */
  function nameForm(host: HTMLElement, prompt: string, done: () => void): void {
    host.innerHTML = `<div>${prompt}</div><form class="name-form"><input maxlength="16" placeholder="Your name" autocomplete="nickname" enterkeyhint="done" /><button type="submit">Save</button></form><div class="name-err"></div>`;
    const form = host.querySelector('form')!;
    const input = host.querySelector('input')!;
    const err = host.querySelector<HTMLElement>('.name-err')!;
    if (name) input.value = name;
    if (matchMedia('(pointer: fine)').matches) input.focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = tidyName(input.value);
      const problem = nameProblem(n);
      if (problem) {
        err.textContent = problem;
        return;
      }
      err.textContent = 'Saving…';
      const res = await online.setName(n);
      if (res !== 'ok') {
        err.textContent = NAME_ERRORS[res] ?? NAME_ERRORS.offline;
        return;
      }
      name = n;
      done();
    });
  }

  /** Post your saved best if it isn't yet; returns your standing (null if offline / not posted). */
  async function postBest(): Promise<online.Standing | null> {
    const best = getBest();
    if (best?.inputs && !best.posted) {
      const st = await online.submitRun(day, trackKey, best.time, decodeRLE(best.inputs).length, best.inputs);
      if (st) {
        best.posted = true;
        saveBest(track, best);
      }
      return st;
    }
    return (await online.fetchBoard(day, trackKey))?.me ?? null;
  }

  /** The finish screen line: your rank, or a name box, or why you're not on the board. */
  async function showStanding(token: number): Promise<void> {
    const host = el.post;
    if (!live()) {
      host.innerHTML = '<span class="small">Past day: not on the leaderboard</span>';
      return;
    }
    host.textContent = '…';
    const n = await getName();
    if (token !== finishToken) return;
    if (n === null) {
      host.innerHTML = '<span class="small">Leaderboard offline: your best is posted later</span>';
      return;
    }
    if (n === '') {
      nameForm(host, "Pick a name to post your best to today's leaderboard", () => void showStanding(token));
      return;
    }
    const st = await postBest();
    if (token !== finishToken) return;
    if (!st || st.rank === null) {
      host.innerHTML = '<span class="small">Leaderboard offline: your best is posted later</span>';
      return;
    }
    host.innerHTML = `Today: <span class="rank">#${st.rank}</span> of ${st.total} · <button class="link" type="button">leaderboard</button>`;
    host.querySelector('button')!.addEventListener('click', () => void open());
  }

  // --- The panel.
  function resetText(): string {
    const m = Math.max(0, Math.round(online.msToReset() / 60000));
    return `new mountain in ${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  }

  async function open(): Promise<void> {
    el.panel.hidden = false;
    el.sub.textContent = `${day} · ${live() ? resetText() : 'a past day'}`;
    el.list.innerHTML = '<li class="msg"><span class="msg">Loading…</span></li>';
    el.you.textContent = '';
    const [board, n] = await Promise.all([online.fetchBoard(day, trackKey), getName()]);
    if (el.panel.hidden) return;
    if (!board) {
      el.list.innerHTML = `<li class="msg"><span class="msg">Couldn't reach the leaderboard</span></li>`;
      return;
    }
    const total = board.me.total;
    el.sub.textContent = `${day} · ${total} skier${total === 1 ? '' : 's'} · ${live() ? resetText() : 'a past day'}`;
    el.list.innerHTML = board.rows.length
      ? board.rows.map((r) => `<li class="${r.me ? 'me' : ''}"><span class="rank">${r.rank}</span><span class="name">${esc(r.name)}</span><span>${fmt(r.time)}</span></li>`).join('')
      : '<li class="msg"><span class="msg">No runs yet today. Be the first!</span></li>';
    const me = board.me;
    const meRow = me.rank !== null && me.time !== null && !board.rows.some((r) => r.me)
      ? `<div class="row"><span>${me.rank}</span><span>${esc(n ?? 'You')}</span><span>${fmt(me.time)}</span></div>`
      : '';
    if (n) {
      el.you.innerHTML = `${meRow}Playing as <b>${esc(n)}</b> · <button type="button">change</button>`;
      el.you.querySelector('button')!.addEventListener('click', () => nameForm(el.you, 'Change your name', () => void open()));
    } else if (n === '') {
      el.you.innerHTML = `${meRow}Finish a run to get on the board · <button type="button">pick a name</button>`;
      el.you.querySelector('button')!.addEventListener('click', () => nameForm(el.you, 'Pick your name', () => {
        void open();
        void postBest(); // a best saved before you had a name
      }));
    }
  }

  const close = () => (el.panel.hidden = true);
  const toggle = () => (el.panel.hidden ? void open() : close());
  el.button.addEventListener('click', toggle);
  el.close.addEventListener('click', close);
  window.addEventListener('keydown', (e) => {
    if (typing(e)) {
      if (e.code === 'Escape') (e.target as HTMLElement).blur();
      return;
    }
    if (e.code === 'KeyL' && !e.repeat) toggle();
    if (e.code === 'Escape') close();
  });
  window.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (!el.panel.hidden && !t.closest('#board, #board-button, #post')) close();
  });

  // In the background once the game is running: sign in, and post a best that didn't get posted.
  setTimeout(async () => {
    online.warmUp();
    const best = getBest();
    if (live() && best?.inputs && !best.posted && (await getName())) void postBest();
  }, 1500);

  return {
    finished() {
      void showStanding(++finishToken);
    },
  };
}
