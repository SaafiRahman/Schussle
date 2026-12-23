// The calendar of mountains (menu → Calendar): every day since the first, a month at a time. Pick a
// day to see its mountain and your best, then ski it. The last UI.pastFreeDays days are free; older
// ones are for supporters (src/pastDays.ts). Day facts come from public/tracks/index.json (written by
// npm run gen), your times from this device's bests and my_days on the server.
import { UI } from './config.ts';
import { medalDot, medalFor, MEDAL_NAME, type Medal } from './medals.ts';
import { myDays } from './net/online.ts';
import { addDays, dayState, type DayState } from './pastDays.ts';
import { mountainName, shortDate } from './track/names.ts';

interface DayInfo { difficulty: number; weekday?: number; name?: string | null; medals?: { gold: number; silver: number; bronze: number } | null }
interface Index { dates: string[]; tracks: Record<string, DayInfo> }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const LOCK = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.8"/><path d="M5.3 7V5.2a2.7 2.7 0 0 1 5.4 0V7" fill="none"/></svg>';
const fmt = (t: number) => t.toFixed(UI.timeDecimals);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The difficulty badge's level (1 … 6) of a day: Mon–Sat by difficulty, Sunday always CHAOS. */
export function difficultyLevel(weekday: number, difficulty: number): number {
  const n = UI.difficultyLabels.length;
  return weekday === 0 ? n : Math.min(n - 1, Math.max(1, Math.floor(difficulty * (n - 1)) + 1));
}

/** Your best time on a day saved on this device (any version of its mountain), or null. */
function localBest(date: string): number | null {
  let best: number | null = null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(`skidle.best.${date}.`)) continue;
      const t = (JSON.parse(localStorage.getItem(k) ?? 'null') as { time?: number } | null)?.time;
      if (typeof t === 'number' && (best === null || t < best)) best = t;
    }
  } catch {
    /* storage blocked */
  }
  return best;
}

export interface CalendarUI {
  /** Open on a day (default: the mountain you're on). note: a line at the top (e.g. why you're here). */
  open(day?: string, note?: string): void;
  close(): void;
  readonly isOpen: boolean;
  /** Ski the picked day (Enter). */
  go(): void;
}

export function setupCalendar(opts: {
  /** The mountain that's loaded now. */
  here: string;
  today: () => string;
  supporter: () => boolean;
  /** Load another day's mountain. */
  ski: (date: string) => void;
  /** Show the supporter pack. */
  unlock: () => void;
  leave: (el: HTMLElement) => void;
  /** A mountain that's locked for this player was picked (counted, src/net/online.ts logStep). */
  locked: () => void;
}): CalendarUI {
  const root = document.getElementById('calendar')!;
  const card = root.querySelector<HTMLElement>('.card')!;
  let index: Index | null = null;
  let loading: Promise<void> | null = null;
  let times: Record<string, number> = {};
  let month = ''; // YYYY-MM shown
  let picked = opts.here;
  let note = '';

  const info = (d: string): DayInfo | undefined => index?.tracks[d];
  const state = (d: string): DayState => (index && !index.tracks[d] && d <= opts.today() ? 'before' : dayState(d, opts.today(), opts.supporter()));
  const bestOn = (d: string): number | null => {
    const a = localBest(d), b = times[d] ?? null;
    return a === null ? b : b === null ? a : Math.min(a, b);
  };
  // Every medal won that day, stacked: gold shows bronze, silver and gold; no medal yet: an empty ring.
  const medalStack = (m: Medal | null): string => {
    if (!m) return '<span class="cal-medals" title="No medal yet"><i class="medal-dot none"></i></span>';
    const won = (['bronze', 'silver', 'gold'] as const).slice(0, ['bronze', 'silver', 'gold'].indexOf(m) + 1);
    return `<span class="cal-medals" title="${MEDAL_NAME[m]} medal">${won.map(medalDot).join('')}</span>`;
  };
  const medalOn = (d: string): Medal | null => {
    const m = info(d)?.medals;
    return m ? medalFor(bestOn(d), m) : null;
  };

  function load(): Promise<void> {
    loading ??= fetch('/tracks/index.json')
      .then((r) => (r.ok ? (r.json() as Promise<Index>) : null))
      .then((ix) => void (index = ix))
      .catch(() => void (loading = null));
    return loading;
  }

  function monthGrid(): string {
    const [y, m] = month.split('-').map(Number);
    const first = `${month}-01`;
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // weeks start on Monday
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let cells = '<span class="cal-blank"></span>'.repeat(lead);
    for (let d = 0; d < days; d++) {
      const date = addDays(first, d);
      const st = state(date);
      const i = info(date);
      const usable = st === 'today' || st === 'open' || st === 'locked';
      const level = i ? difficultyLevel(i.weekday ?? new Date(`${date}T12:00:00Z`).getUTCDay(), i.difficulty) : 0;
      const cls = ['cal-day', `s-${st}`, date === picked ? 'picked' : '', date === opts.here ? 'here' : ''].filter(Boolean).join(' ');
      const style = level ? ` style="--dc:${UI.difficultyColours[level - 1]}"` : '';
      cells += usable
        ? `<button type="button" class="${cls}" data-date="${date}"${style} aria-label="${shortDate(date)}${st === 'locked' ? ', for supporters' : ''}"><span class="n">${d + 1}</span>${st === 'locked' ? `<i class="cal-lock">${LOCK}</i>` : ''}${medalStack(medalOn(date))}</button>`
        : `<span class="${cls}"><span class="n">${d + 1}</span></span>`;
    }
    return cells;
  }

  function detail(): string {
    const d = picked, st = state(d), i = info(d);
    const name = i?.name ?? mountainName(d);
    const level = i ? difficultyLevel(i.weekday ?? 0, i.difficulty) : 0;
    const head = `${i?.weekday !== undefined ? `${WEEKDAY[i.weekday]} · ` : ''}${shortDate(d).toUpperCase()}${level ? ` · <span style="color:${UI.difficultyColours[level - 1]}">${UI.difficultyLabels[level - 1]}</span>` : ''}`;
    const best = bestOn(d), medal = medalOn(d);
    const mine = best === null ? 'Not skied yet' : `Your best <b>${fmt(best)}</b>${medal ? ` · ${MEDAL_NAME[medal].toLowerCase()} medal` : ''}`;
    const targets = i?.medals ? `<div class="cal-targets">${(['gold', 'silver', 'bronze'] as const).map((k) => `<span>${medalDot(k)}${i.medals![k].toFixed(2)}</span>`).join('')}</div>` : '';
    const cta = st === 'locked'
      ? `<button type="button" class="cta" data-act="unlock"><span>GET THE SUPPORTER PACK</span></button>`
      : d === opts.here
        ? `<button type="button" class="cta" data-act="close"><span>YOU'RE ON IT</span><kbd class="keys">Esc</kbd></button>`
        : `<button type="button" class="cta" data-act="ski"><span>${st === 'today' ? "SKI TODAY'S MOUNTAIN" : 'SCHUSS IT'}</span><kbd class="keys">Enter</kbd></button>`;
    return `<div class="cal-detail"><span class="eyebrow">${head}</span><b class="cal-name">${esc(name)}</b><div class="cal-mine">${mine}</div>${targets}${cta}</div>`;
  }

  function render(): void {
    const today = opts.today();
    const [y, m] = month.split('-').map(Number);
    const firstMonth = UI.dayOne.slice(0, 7), lastMonth = today.slice(0, 7);
    // Said once here, not per day: a line that comes and goes with the picked day made the card jump (user, 2026-12-22).
    const legend = '<span class="cal-legend-past">Runs on past mountains show on their board as after-hours runs and pay half coins.</span>' + (opts.supporter()
      ? 'Every mountain is yours. Thanks for supporting!'
      : `Last ${UI.pastFreeDays} days free · ${LOCK} play older mountains with the supporter pack`);
    card.innerHTML = `${note ? `<div class="cal-note">${esc(note)}</div>` : ''}<span class="eyebrow">Every mountain so far</span><h2 id="calendar-title">Calendar</h2>` +
      `<div class="cal-month"><button type="button" class="cal-nav" data-act="prev" aria-label="Month before"${month <= firstMonth ? ' disabled' : ''}>‹</button><b>${MONTHS[m - 1]} ${y}</b><button type="button" class="cal-nav" data-act="next" aria-label="Month after"${month >= lastMonth ? ' disabled' : ''}>›</button></div>` +
      `<div class="cal-grid">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w) => `<span class="cal-wd">${w}</span>`).join('')}${monthGrid()}</div>` +
      `<div class="cal-legend">${legend}</div>${detail()}` +
      '<button type="button" class="popup-skip" data-act="close">Close <small class="keys">Esc</small></button>';
  }

  card.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act], [data-date]');
    if (!t) return;
    if (t.dataset.date) {
      picked = t.dataset.date;
      if (state(picked) === 'locked') opts.locked();
      return render();
    }
    const [y, m] = month.split('-').map(Number);
    switch (t.dataset.act) {
      case 'prev':
      case 'next': {
        const d = new Date(Date.UTC(y, m - 1 + (t.dataset.act === 'next' ? 1 : -1), 1));
        month = d.toISOString().slice(0, 7);
        return render();
      }
      case 'ski':
        return go();
      case 'unlock':
        close();
        return opts.unlock();
      case 'close':
        return close();
    }
  });
  root.addEventListener('click', (e) => e.target === root && close()); // the dimmed area around the card

  function go(): void {
    const st = state(picked);
    if (picked === opts.here || (st !== 'today' && st !== 'open')) return;
    opts.ski(picked);
  }
  function close(): void {
    if (root.hidden || root.classList.contains('leaving')) return;
    opts.leave(root);
  }

  return {
    open(day = opts.here, why = '') {
      picked = day;
      if (state(day) === 'locked') opts.locked();
      note = why;
      month = day.slice(0, 7);
      card.innerHTML = '<p class="cal-loading">Loading…</p>';
      root.hidden = false;
      void load().then(() => !root.hidden && render());
      void myDays().then((t) => {
        if (!t) return;
        times = t;
        if (!root.hidden && index) render();
      });
    },
    close,
    go,
    get isOpen() {
      return !root.hidden;
    },
  };
}
