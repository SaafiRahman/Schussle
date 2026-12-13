// The loading screen: the logo, a bar and a low-poly mountain that slides down off the page once the game is ready. Its markup and
// styles sit in index.html, so it shows before any script has arrived. It also covers the hop to
// another page (bunny hill, a past day).
import { LOADING } from './config.ts';

const el = document.getElementById('loader')!;
let up = true;
let failed = false;
let at = 0;
const waiting: (() => void)[] = []; // to run once the game shows

// No keys reach the game while it's covered (a Space would start a run nobody can see).
window.addEventListener('keydown', (e) => {
  if (!up) return;
  e.stopImmediatePropagation();
  if (failed && (e.key === 'Enter' || e.key === ' ')) location.reload();
}, { capture: true });

/** The bar glides on to p (0 … 1) over about this many seconds. Never backwards. */
export function loadStep(p: number, seconds = 0.6): void {
  if (p <= at) return;
  at = p;
  el.style.setProperty('--t', `${seconds}s`);
  el.style.setProperty('--p', String(p));
}

const sleep = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));
/** Lets the browser draw (slow work next would hold up the picture). A hidden tab draws nothing, so don't wait long. */
export const nextPaint = () => Promise.race([new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))), sleep(0.2)]);

/** The text fonts, so the menu doesn't change typeface in front of you. */
export async function fontsReady(): Promise<void> {
  const link = document.getElementById('fonts') as HTMLLinkElement;
  if (!link.sheet) await new Promise((r) => ['load', 'error'].forEach((e) => link.addEventListener(e, r, { once: true })));
  const all = ['italic 900 32px "Sofia Sans Extra Condensed"', 'italic 800 32px "Sofia Sans Extra Condensed"', '700 16px "Sofia Sans"', '800 16px "Sofia Sans"'];
  await Promise.allSettled(all.map((f) => document.fonts.load(f)));
}

/** Runs fn once the game is on screen (right away if it is). */
export function whenShown(fn: () => void): void {
  if (up) waiting.push(fn);
  else fn();
}

/** Wait for what the first picture needs (never longer than LOADING.maxWait), then show the game. */
export async function revealGame(ready: Promise<unknown>[], lastly: () => void): Promise<void> {
  await Promise.race([Promise.allSettled(ready), sleep(LOADING.maxWait)]);
  await sleep(LOADING.minTime - performance.now() / 1000); // never just a flash
  loadStep(1, 0.4);
  lastly();
  await nextPaint();
  await nextPaint();
  up = false;
  el.classList.add('out');
  for (const fn of waiting.splice(0)) fn();
  await sleep(LOADING.outTime);
  if (!up) el.hidden = true;
}

/** Cover the game, then go to another page (which opens on the same picture). */
export function leaveFor(url: string): void {
  if (up) return;
  up = true;
  at = 0;
  el.style.setProperty('--t', '0s');
  el.style.setProperty('--p', '0');
  el.classList.remove('out');
  el.classList.add('in');
  el.hidden = false;
  setTimeout(() => (location.href = url), LOADING.coverTime * 1000);
}
// Back button to a page the browser kept as it was left: covered.
window.addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  up = false;
  el.hidden = true;
});

export function loadFailed(message: string): void {
  up = failed = true;
  el.hidden = false;
  el.classList.remove('out');
  el.classList.add('failed');
  el.querySelector('.ld-error span')!.textContent = message;
  el.querySelector('.ld-error button')!.addEventListener('click', () => location.reload());
}
