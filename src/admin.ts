// Admin day picker: switch between generated tracks. Shown in dev (npm run dev) or with ?admin
// in the URL; never in a normal production visit. Picking a day reloads with ?date=YYYY-MM-DD.
// Keys: [ previous day, ] next day.

import { leaveFor } from './loader.ts';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface TrackIndex {
  dates: string[];
  tracks: Record<string, { difficulty: number; targetSeconds: number; twist: string }>;
}

export function adminEnabled(): boolean {
  return import.meta.env.DEV || new URLSearchParams(location.search).has('admin');
}

function goTo(date: string): void {
  const q = new URLSearchParams(location.search);
  q.set('date', date);
  leaveFor(`?${q}`);
}

/** Adds the day picker to the HUD. `current` is the date of the loaded track. */
export async function setupAdmin(current: string): Promise<void> {
  if (!adminEnabled()) return;
  const index: TrackIndex = await fetch('/tracks/index.json')
    .then((r) => (r.ok ? r.json() : { dates: [], tracks: {} }))
    .catch(() => ({ dates: [], tracks: {} }));
  const dates = index.dates ?? [];
  if (dates.length === 0) return;

  const box = document.createElement('div');
  box.id = 'admin';
  const select = document.createElement('select');
  for (const d of dates) {
    const info = index.tracks?.[d];
    const [y, m, day] = d.split('-').map(Number);
    const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()];
    const opt = document.createElement('option');
    opt.value = d;
    const twist = info && info.twist !== 'none' ? ` · ${info.twist}` : '';
    opt.textContent = `${wd} ${d}${info ? ` · ${info.targetSeconds}s · diff ${info.difficulty.toFixed(2)}` : ''}${twist}`;
    select.append(opt);
  }
  select.value = current;
  select.addEventListener('change', () => goTo(select.value));
  // Keep the game's arrow keys from also changing the picker; it's for the mouse.
  select.addEventListener('keydown', (e) => e.preventDefault());
  const label = document.createElement('span');
  label.textContent = '[ ] change day';
  box.append(select, label);
  document.getElementById('hud')!.append(box);

  window.addEventListener('keydown', (e) => {
    if (e.key !== '[' && e.key !== ']') return;
    const i = dates.indexOf(current);
    const next = dates[(i < 0 ? 0 : i + (e.key === ']' ? 1 : -1) + dates.length) % dates.length];
    if (next && next !== current) goTo(next);
  });
}
