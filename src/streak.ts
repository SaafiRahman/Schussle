// Your streak: days in a row with a finished run. The server counts it and gives its rewards
// (claim_streak in schema.sql; the list is STREAK in config.ts). Here: the flame at the top of the
// screen and the popup, which comes up by itself after your first run of the day or with a new reward.
import * as online from './net/online.ts';
import { adminEnabled } from './admin.ts';
import type { Sound } from './audio.ts';
import { STREAK, STREAK_FX, type StreakGift } from './config.ts';
import { STREAK_ITEMS, trailCss, type CategoryId, type PoolItem } from './cosmetics.ts';
import { partThumb } from './render/thumbs.ts';
import type { Shop } from './shop.ts';
import { trailPic } from './trailShapes.ts';

export type Streak = online.StreakInfo;

const $ = (id: string) => document.getElementById(id)!;
const FLAME = '<svg class="flame" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1c1 4 7 7 7 13a7 7 0 0 1-14 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 3-5 2-10z"/></svg>';
const SEEN = 'skidle.streakSeen'; // the game day the popup last came up by itself

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const itemOf = (key?: string | null): PoolItem | null => STREAK_ITEMS.find((p) => p.key === key) ?? null;
const itemName = (p: PoolItem) => `${p.item.name} ${p.cat.name.toLowerCase()}`;
const weekly = (day: number) => (day > 0 && day % STREAK.globeEvery === 0 ? 1 : 0);
/** Gifts from the list are given once ever; the weekly globe comes again in every streak. */
const hadGift = (s: Streak, day: number) => (s.had ? s.had.includes(day) : s.days >= day);

/** What reaching this many days will give, or null. */
function giftAt(s: Streak, day: number): StreakGift | null {
  const g = STREAK.gifts.find((x) => x.day === day);
  const fresh = g && !hadGift(s, day) ? g : null;
  const globes = (fresh?.globes ?? 0) + weekly(day);
  return fresh?.item || globes ? { day, item: fresh?.item, globes } : null;
}
function giftName(g: StreakGift): string {
  const p = itemOf(g.item);
  const globes = g.globes ? (g.globes > 1 ? `${g.globes} snow globes` : 'snow globe') : '';
  return p ? itemName(p) + (globes ? ` + ${globes}` : '') : globes;
}

/** Null = unknown (offline, or no name yet). Dev only: ?streak=3 or ?streak=7,today (with its reward, once). */
let mockPaid = false;
async function load(): Promise<Streak | null> {
  const q = adminEnabled() ? new URLSearchParams(location.search).get('streak') : null;
  if (q === null) return online.myStreak();
  const days = parseInt(q, 10) || 0;
  const s: Streak = { days, today: q.includes('today'), next: Math.min(days + 1, 7) * 10, had: STREAK.gifts.filter((g) => g.day < days).map((g) => g.day) };
  const g = s.today && !mockPaid ? giftAt(s, days) : null;
  if (g) s.gifts = [{ day: g.day, item: g.item ?? null, new: !!g.item, globes: g.globes }];
  if (s.today) {
    mockPaid = true;
    s.had!.push(days);
  }
  return s;
}

/** The finish screen, once today counts. */
export const streakNote = (s: Streak) => (s.days > 1
  ? `${FLAME}<span><b>${s.days}-day streak.</b> Ski tomorrow for +${s.next} coins</span>`
  : `${FLAME}<span>Ski tomorrow too for a <b>2-day streak</b>: +${s.next} coins</span>`);

export interface StreakHooks {
  sound: Sound;
  shop: Shop;
  globe: string; // a little globe picture
  today(): string;
  stored(key: string): string | null;
  store(key: string, v: string): void;
  /** The popup may come up by itself now (menu or finish screen, nothing else on top). */
  clear(): boolean;
  /** You own something new. */
  changed(): void;
  wear(cat: CategoryId, item: string): void;
  openGlobes(): void;
}

export interface StreakUI {
  /** Ask the server; it gives any rewards reached. Null = unknown. */
  refresh(): Promise<Streak | null>;
  /** Today's run counts: the popup, once a day, as soon as nothing else is on the screen. */
  celebrate(): void;
  close(): void;
  /** Keys while it's open: true if the popup took it. */
  key(code: string): boolean;
}

export function setupStreak(h: StreakHooks): StreakUI {
  const pill = $('streak-pill');
  const box = $('streak');
  const card = box.querySelector<HTMLElement>('.card')!;
  let last: Streak | null = null;
  let lastDay = ''; // the game day `last` is from
  let won: online.StreakPaid[] = []; // rewards not shown yet
  let openedAt = 0;
  let waiting = 0;
  let timers: number[] = [];
  const later = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms));
  const stopTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  function drawPill(s: Streak): void {
    pill.hidden = false;
    pill.innerHTML = `${FLAME}<b>${s.days}</b>`;
    pill.classList.toggle('lit', s.today);
    pill.classList.toggle('due', !s.today && s.days > 0); // would go out tonight
    pill.title = s.today ? `${plural(s.days, 'day')} in a row` : s.days ? 'Ski today to keep your streak' : 'Finish a run to start a streak';
    pill.setAttribute('aria-label', `Streak: ${plural(s.days, 'day')}`);
  }

  const picture = (p: PoolItem) => (p.cat.id === 'trail' ? trailPic({ item: p.item.id, colour: null }) : `<img alt="" data-thumb="${p.key}" />`);

  /** A gift in a day's circle: the skin if there is one, else a globe. */
  function small(g: StreakGift | null): string {
    const p = itemOf(g?.item);
    if (!p) return g ? h.globe : '';
    return p.cat.id === 'trail' ? `<u style="background:${trailCss({ item: p.item.id, colour: null })}"></u>` : picture(p);
  }

  /** The week you're in: seven flames, with the days that give something marked. */
  function week(s: Streak): string {
    const from = Math.floor(Math.max(0, s.days - (s.today ? 1 : 0)) / 7) * 7; // a full week stays up until the next day
    return Array.from({ length: 7 }, (_, i) => {
      const day = from + i + 1, done = day <= s.days;
      const cls = done ? (day === s.days && s.today ? 'done now' : 'done') : day === s.days + 1 ? 'next' : '';
      return `<span class="${cls}"><i>${done ? FLAME : small(giftAt(s, day))}</i><small>${day}</small></span>`;
    }).join('');
  }

  /** Four rewards with the days still to go; once you have them all, the next globe joins. */
  function ladder(s: Streak): string {
    const rows = STREAK.gifts.map((g) => ({ day: g.day, gift: { ...g, globes: g.globes + weekly(g.day) } as StreakGift, got: hadGift(s, g.day) }));
    if (rows.every((r) => r.got)) {
      const day = (Math.floor(s.days / STREAK.globeEvery) + 1) * STREAK.globeEvery;
      rows.splice(0, 1);
      rows.push({ day, gift: { day, globes: 1 }, got: false });
    }
    const next = rows.find((r) => !r.got);
    return rows.map((r) => {
      const p = itemOf(r.gift.item);
      return `<div class="st-gift${r.got ? ' got' : r === next ? ' next' : ''}"><em>Day ${r.day}</em><div class="pic">${p ? picture(p) : h.globe}</div><b>${giftName(r.gift)}</b>` +
        `<small>${r.got ? '✓ Yours' : `${plural(Math.max(1, r.day - s.days), 'day')} to go`}</small></div>`;
    }).join('');
  }

  /** What you just got. */
  function prizes(): string {
    const globes = won.reduce((n, g) => n + g.globes, 0);
    const items = won.filter((g) => g.new).map((g) => itemOf(g.item)).filter((p) => p !== null);
    if (!globes && !items.length) return '';
    return '<div class="st-won">' + items.map((p) =>
      `<div class="st-prize"><div class="pic">${picture(p)}</div><div><b>${itemName(p)}</b><small>Only from streaks</small></div><button type="button" data-wear="${p.key}">Wear it</button></div>`).join('') +
      (globes ? `<div class="st-prize"><div class="pic">${h.globe}</div><div><b>${globes > 1 ? `${globes} free snow globes` : 'Free snow globe'}</b></div><button type="button" data-globe>Open</button></div>` : '') + '</div>';
  }

  /** fresh: it came up by itself (or has rewards to show), so it plays its little show. */
  function open(fresh: boolean): void {
    const s = last;
    if (!s) return;
    clearTimeout(waiting);
    stopTimers();
    const got = prizes();
    won = [];
    const title = s.days === 0 ? 'Start a streak' : s.days === 1 ? (s.today ? 'Streak started' : 'Day so far') : 'Days in a row';
    const tomorrow = giftAt(s, s.days + 1);
    const text = !s.today
      ? (s.days ? `Finish a run today to make it ${s.days + 1}, or it starts over.` : 'Finish a run today, then come back tomorrow.')
      : `Ski tomorrow for +${s.next} coins${tomorrow ? ` and your ${giftName(tomorrow)}` : ''}.`;
    card.className = `card${fresh ? ' fresh' : ''}${s.today ? ' lit' : ''}`;
    card.innerHTML = `<div class="st-top"><div class="st-flame">${FLAME}<b>${fresh && s.today ? s.days - 1 : s.days}</b></div><div><h2 id="streak-title">${title}</h2><p>${text}</p></div></div>` +
      `<div class="st-week">${week(s)}</div>${got}<div class="st-ladder">${ladder(s)}</div>` +
      `<button id="streak-ok" class="cta" type="button"><span>${fresh ? 'NICE' : 'DONE'}</span><kbd class="keys">Space</kbd></button>`;
    card.querySelectorAll<HTMLImageElement>('img[data-thumb]').forEach((img) => {
      const p = itemOf(img.dataset.thumb)!;
      void partThumb(p.cat.id, p.item.id, p.cat.materials, null, null).then((url) => (img.src = url));
    });
    box.hidden = false;
    card.scrollTop = 0;
    openedAt = performance.now();
    if (!fresh) return;
    // The flame flares up, the number ticks over and today's flame lights; then the rewards.
    later(STREAK_FX.tickAt, () => {
      card.classList.add('tick');
      card.querySelector('.st-flame b')!.textContent = String(s.days);
      h.sound.streak(s.days);
    });
    if (got) later(STREAK_FX.giftAt, () => {
      card.classList.add('gift');
      h.sound.medal('gold');
    });
  }

  function close(): void {
    clearTimeout(waiting);
    stopTimers();
    box.hidden = true;
  }
  const graceOver = () => performance.now() - openedAt > STREAK_FX.grace;

  /** Open once the screen is free. If you ski off first, the next finish or menu asks again. */
  function whenClear(wait = STREAK_FX.after): void {
    clearTimeout(waiting);
    waiting = window.setTimeout(() => {
      if (!box.hidden) return;
      if (!h.clear()) return whenClear(400);
      if (last?.today) h.store(SEEN, h.today());
      open(true);
    }, wait);
  }

  pill.addEventListener('click', () => open(won.length > 0));
  box.addEventListener('click', (e) => {
    const t = e.target as Element;
    const wear = t.closest<HTMLButtonElement>('[data-wear]');
    if (wear) {
      const p = itemOf(wear.dataset.wear)!;
      h.wear(p.cat.id, p.item.id);
      wear.disabled = true;
      wear.textContent = 'Wearing it';
    } else if (t.closest('[data-globe]')) {
      close();
      h.openGlobes();
    } else if ((t === box || t.closest('#streak-ok')) && graceOver()) close();
  });

  return {
    async refresh() {
      if (last?.today && lastDay === h.today()) return last; // already counted today: nothing more until tomorrow
      const s = await load();
      if (!s) return null;
      last = s;
      lastDay = h.today();
      drawPill(s);
      if (s.gifts?.length) {
        won.push(...s.gifts);
        if (s.gifts.some((g) => g.new)) await h.shop.load();
        if (s.free !== undefined) h.shop.free = s.free;
        h.changed();
      }
      if (won.length) whenClear();
      return s;
    },
    celebrate() {
      if (last?.today && h.stored(SEEN) !== h.today()) whenClear();
    },
    close,
    key(code) {
      if (box.hidden) return false;
      if (['Space', 'Enter', 'NumpadEnter', 'Escape'].includes(code) && graceOver()) close();
      return true;
    },
  };
}
