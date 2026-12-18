// The card that pops up over a title badge (leaderboard, profile) saying how that title is earned.
// One card for the whole page, on <body> so no panel can clip it; badges opt in with data-tip
// (titleTag(..., hint = true)). Mouse hover only: phones have no hover.
import { TITLES } from './titles.ts';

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
  const t = TITLES.find((x) => x.id === badge.dataset.tip);
  if (!t) return;
  const el = card();
  shownFor = badge;
  el.innerHTML = `<span class="rarity ${t.rarity}"></span><b></b><i class="arrow"></i>`;
  el.querySelector('.rarity')!.textContent = `${t.rarity} title`;
  el.querySelector('b')!.textContent = t.how;
  el.hidden = false;
  // Beside the badge (above it would hide the player's name): right, or left if there's no room.
  const r = badge.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const gap = 12;
  const left = r.right + gap + w > window.innerWidth - 8;
  el.style.left = `${left ? r.left - gap - w : r.right + gap}px`;
  const top = Math.min(Math.max(8, r.top + r.height / 2 - h / 2), window.innerHeight - h - 8);
  el.style.top = `${top}px`;
  el.classList.toggle('left', left);
  el.style.setProperty('--ay', `${r.top + r.height / 2 - top}px`);
}

function hide(): void {
  shownFor = null;
  if (tip) tip.hidden = true;
}

const badgeOf = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null);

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
  // The badge may scroll or vanish under a still mouse: don't leave the card floating.
  document.addEventListener('scroll', hide, true);
  document.addEventListener('pointerdown', hide);
  document.addEventListener('keydown', hide);
}
