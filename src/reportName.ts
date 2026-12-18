// Reporting a name from the leaderboard: hovering a row shows a grey "!" next to the name, it turns
// red under the pointer, and a click turns it deeper red and asks "Report this name?" in a small
// card beside it. Reports go to report_name (supabase/schema.sql), for us to look at (npm run reports).
import * as online from './net/online.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The "!" for a row (none for your own). */
export const reportButton = (name: string): string =>
  `<button type="button" class="report${done.has(name.toLowerCase()) ? ' done' : ''}" aria-label="Report the name ${esc(name)}">!</button>`;

const SAID: Record<string, string> = {
  name: 'Pick a name first to report names.',
  self: "That's your own name.",
  gone: 'That name has already changed.',
  limit: "You've reported a lot today. Try again tomorrow.",
};

// Names you've reported this visit: their "!" stays red.
const done = new Set<string>();
let card: HTMLDivElement | null = null;
let armed: HTMLButtonElement | null = null;

function close(): void {
  armed?.classList.remove('armed');
  armed = null;
  if (card) card.hidden = true;
}

/** Place the card beside the "!": to the right, the left if there's no room, else under it (phones). */
function place(btn: HTMLElement): void {
  const c = card!;
  const b = btn.getBoundingClientRect();
  const gap = 12, edge = 8;
  c.classList.remove('left', 'below');
  let x = b.right + gap;
  if (x + c.offsetWidth > innerWidth - edge) {
    x = b.left - gap - c.offsetWidth;
    c.classList.add('left');
  }
  if (x < edge) {
    c.classList.replace('left', 'below');
    const cx = b.left + b.width / 2;
    x = Math.min(Math.max(cx - c.offsetWidth / 2, edge), innerWidth - c.offsetWidth - edge);
    c.style.left = `${x}px`;
    c.style.top = `${b.bottom + gap}px`;
    c.style.setProperty('--ax', `${cx - x}px`);
    return;
  }
  const mid = b.top + b.height / 2;
  const y = Math.min(Math.max(mid - c.offsetHeight / 2, edge), innerHeight - c.offsetHeight - edge);
  c.style.left = `${Math.max(x, edge)}px`;
  c.style.top = `${y}px`;
  c.style.setProperty('--ay', `${mid - y}px`);
}

function ask(btn: HTMLButtonElement, name: string): void {
  if (!card) {
    card = document.createElement('div');
    card.id = 'report-ask';
    card.setAttribute('role', 'dialog');
    card.hidden = true;
    document.body.append(card);
  }
  close();
  armed = btn;
  btn.classList.add('armed');
  card.innerHTML = `<b>Report this name?</b><span class="who"></span>` +
    `<div class="row"><button type="button" class="no">Cancel</button><button type="button" class="yes">Report</button></div><i class="arrow"></i>`;
  card.querySelector('.who')!.textContent = name;
  card.hidden = false;
  place(btn);
  const yes = card.querySelector<HTMLButtonElement>('.yes')!;
  card.querySelector('.no')!.addEventListener('click', close);
  yes.addEventListener('click', async () => {
    yes.disabled = true;
    yes.textContent = 'Sending…';
    const res = await online.reportName(name);
    if (armed !== btn || !card) return; // closed meanwhile
    if (res === 'ok') {
      done.add(name.toLowerCase());
      btn.classList.add('done');
      btn.setAttribute('aria-label', `You reported ${name}`);
    }
    card.innerHTML = `<b>${res === 'ok' ? 'Reported. Thanks!' : res ? SAID[res] ?? "Couldn't send the report." : "Couldn't reach the leaderboard."}</b><i class="arrow"></i>`;
    place(btn);
    setTimeout(() => armed === btn && close(), 1800);
  });
  yes.focus({ preventScroll: true });
}

/** Wire the "!" buttons in a list (once). */
export function watchReports(list: HTMLElement): void {
  list.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('button.report');
    if (!btn) return;
    const name = btn.closest<HTMLElement>('li')?.dataset.name;
    if (!name || btn.classList.contains('done')) return;
    if (armed === btn) close();
    else ask(btn, name);
  });
  // Anything else closes the card: a click elsewhere, Escape, scrolling the list, leaving the screen.
  document.addEventListener('pointerdown', (e) => {
    if (armed && !(e.target as Element).closest?.('#report-ask, button.report')) close();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (armed && e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  }, true);
  list.addEventListener('scroll', close);
  addEventListener('resize', close);
}

/** Close the card (the board is closing or redrawing). */
export const closeReport = close;
