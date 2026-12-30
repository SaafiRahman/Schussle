// The card that pops up over a title badge (leaderboard, profile) saying how that title is earned.
// One card for the whole page, on <body> so no panel can clip it; badges opt in with data-tip
// (titleTag(..., hint = true)). Anything else can use the same card with data-hint="text" and
// data-hint-head="Heading" (user, 2026-12-22: no plain browser tooltips). Mouse hover, or a long
// press on phones.
import { TITLES } from './titles.ts';
import { titleShares } from './net/online.ts';

// How many players own each title: asked for once, the first time a card shows.
let shares: { players: number; owners: Record<string, number> } | null = null;
let asked = false;
function askShares(): void {
  if (asked) return;
  asked = true;
  void titleShares().then((s) => {
    shares = s;
    if (s && shownFor instanceof HTMLElement) show(shownFor); // add the line to a card that's up
    if (s) for (const f of waiting.splice(0)) f();
  });
}

const waiting: (() => void)[] = [];
/** Load how many own each title, then call back (never, if it's here already or can't be had). */
export function whenShares(done: () => void): void {
  if (shares) return;
  waiting.splice(0, waiting.length, done);
  askShares();
}

/** "12% of players own it" ('' until it's known); a secret title: "Only 2 players own it". */
export function shareLine(id: string): string {
  if (!shares || shares.players < 1) return '';
  const n = shares.owners[id] ?? 0;
  if (TITLES.find((t) => t.id === id)?.secret) return n < 1 ? '' : n === 1 ? 'Only 1 player owns it' : `Only ${n} players own it`;
  if (n === 0) return 'No one owns it yet';
  if (n >= shares.players) return 'Every player owns it';
  const pct = (n / shares.players) * 100;
  // Whole numbers from 1%, tenths below that, down to 0.1%.
  const shown = pct < 0.1 ? '<0.1' : pct < 1 ? String(Math.max(0.1, Math.round(pct * 10) / 10)) : String(Math.min(99, Math.round(pct)));
  return `${shown}% of players own it`;
}

const LONG_PRESS_MS = 450; // phones: how long a press shows the card
let tip: HTMLElement | null = null;
let shownFor: Element | null = null;

function card(): HTMLElement {
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'title-tip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    document.body.append(tip);
  }
  return tip;
}

function show(badge: HTMLElement): void {
  const el = card();
  if (badge.dataset.hint) {
    shownFor = badge;
    el.innerHTML = `<span class="rarity hint"></span><b></b><i class="arrow"></i>`;
    el.querySelector('.rarity')!.textContent = badge.dataset.hintHead ?? '';
    el.querySelector('b')!.textContent = badge.dataset.hint;
  } else {
    const t = TITLES.find((x) => x.id === badge.dataset.tip);
    if (!t) return;
    shownFor = badge;
    el.innerHTML = `<span class="rarity ${t.rarity}"></span><b></b><i class="arrow"></i>`;
    el.querySelector('.rarity')!.textContent = t.rarity === 'secret' ? 'secret tier' : `${t.rarity} title`;
    el.querySelector('b')!.textContent = t.how;
    const share = shareLine(t.id);
    if (share) el.querySelector('b')!.insertAdjacentHTML('afterend', `<small>${share}</small>`);
    askShares();
  }
  el.hidden = false;
  // Beside the badge (above it would hide the player's name): right, or left if there's no room.
  // Phones often have room on neither side: then above it (a finger covers what's below), or
  // below it at the top of the screen.
  el.style.left = el.style.top = '0'; // (measured from the corner, so its old spot can't squeeze it)
  const r = badge.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const gap = 12, edge = 8;
  const right = r.right + gap + w <= window.innerWidth - edge;
  const left = !right && r.left - gap - w >= edge;
  const over = !right && !left && r.top - gap - h >= edge;
  const under = !right && !left && !over;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const clamp = (v: number, max: number) => Math.max(edge, Math.min(v, max - edge));
  const x = right ? r.right + gap : left ? r.left - gap - w : clamp(cx - w / 2, window.innerWidth - w);
  const y = over ? r.top - gap - h : under ? r.bottom + gap : clamp(cy - h / 2, window.innerHeight - h);
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.classList.toggle('left', left);
  el.classList.toggle('over', over);
  el.classList.toggle('under', under);
  el.style.setProperty('--ax', `${Math.max(16, Math.min(cx - x, w - 16))}px`);
  el.style.setProperty('--ay', `${cy - y}px`);
}

function hide(): void {
  shownFor = null;
  if (tip) tip.hidden = true;
}

const badgeOf = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip], [data-hint]') : null);

let watching = false;
/** Start listening (once): called the first time a badge with a hint is drawn. */
export function watchTips(): void {
  if (watching) return;
  watching = true;
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const b = badgeOf(e);
    if (b && b !== shownFor) show(b);
    else if (!b && shownFor) hide();
  });
  // Phones: a long press shows the card (and the press doesn't also click what's under it).
  let press = 0, pressed = false, sx = 0, sy = 0;
  document.addEventListener('pointerdown', (e) => {
    clearTimeout(press);
    pressed = false;
    if (e.pointerType !== 'touch') return;
    const b = badgeOf(e);
    if (!b) return;
    sx = e.clientX;
    sy = e.clientY;
    press = window.setTimeout(() => {
      pressed = true;
      show(b);
    }, LONG_PRESS_MS);
  });
  document.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) clearTimeout(press); // scrolling, not pressing
  });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => clearTimeout(press));
  document.addEventListener('click', (e) => {
    if (!pressed) return;
    pressed = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  document.addEventListener('contextmenu', (e) => {
    if (badgeOf(e)) e.preventDefault(); // (the long press would open the browser's menu)
  });
  // The badge may scroll or vanish under a still mouse: don't leave the card floating.
  document.addEventListener('scroll', hide, true);
  document.addEventListener('pointerdown', hide);
  document.addEventListener('keydown', hide);
}
