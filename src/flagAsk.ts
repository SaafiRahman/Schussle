// "Show your flag": asks returning players who have a name but no flag to pick one (user, 2026-12-26).
// Once per device ('skidle.flagAsked'), on the menu, after the podium, the patch notes and anything else
// that comes up by itself. New players aren't asked on their first day; the leaderboard has it at any time.
import { flagTag, setupFlagPick } from './flags.ts';

const ASKED_KEY = 'skidle.flagAsked';
const TICK_MS = 600;
const CALM_TICKS = 3; // the menu has to have been quiet this long
const MAX_ASKS = 3; // times to ask the server for your flag, if it doesn't answer …
const RETRY_TICKS = 25; // … this far apart

export interface FlagAskUI {
  close(): void;
  save(): void;
  readonly isOpen: boolean;
}

export function setupFlagAsk(opts: {
  stored: (key: string) => string | null;
  store: (key: string, value: string) => void;
  ok: () => boolean; // on the menu, with nothing else open or about to
  leave: (el: HTMLElement) => void;
  name: () => Promise<string | null>;
  country: () => Promise<string | null>; // '' = none picked, null = not known
  save: (code: string) => Promise<boolean>;
  returning: boolean; // had skied here before this visit
  preview: boolean; // dev only: show it now, and don't really save
}): FlagAskUI {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const root = $('flag-ask'), pick = $<HTMLSelectElement>('flag-ask-pick'), go = $<HTMLButtonElement>('flag-ask-go'), err = $('flag-ask-err');
  let saving = false;
  setupFlagPick(pick, $('flag-ask-flag'));
  pick.options[0].textContent = 'Pick your country';
  pick.addEventListener('change', () => {
    go.disabled = !pick.value;
    err.textContent = '';
  });

  const ui: FlagAskUI = {
    close() {
      if (root.hidden || root.classList.contains('leaving')) return;
      pick.blur();
      opts.leave(root);
    },
    save() {
      if (saving || !pick.value || root.hidden) return;
      saving = true;
      err.textContent = 'Saving…';
      void (opts.preview ? Promise.resolve(true) : opts.save(pick.value)).then((ok) => {
        saving = false;
        err.textContent = ok ? '' : "That didn't save. Try again in a moment.";
        if (ok) ui.close();
      });
    },
    get isOpen() {
      return !root.hidden;
    },
  };
  root.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    ui.save();
  });
  $('flag-ask-skip').addEventListener('click', () => ui.close());

  if (!opts.preview && (!opts.returning || opts.stored(ASKED_KEY) === '1')) return ui;
  let calm = 0, wait = 0, asks = 0, busy = false;
  const timer = window.setInterval(async () => {
    if (busy || wait-- > 0) return;
    if (!opts.ok()) return void (calm = 0);
    if (++calm < CALM_TICKS) return;
    busy = true;
    const name = await opts.name();
    const mine = opts.preview ? '' : name ? await opts.country() : null;
    busy = false;
    if (mine) return clearInterval(timer); // has one already
    if (mine === null) { // offline, or no name yet
      if (name !== '' && ++asks >= MAX_ASKS) clearInterval(timer);
      wait = RETRY_TICKS;
      return;
    }
    if (!opts.ok()) return void (calm = 0); // something came up meanwhile
    clearInterval(timer);
    if (!opts.preview) opts.store(ASKED_KEY, '1');
    $('flag-ask-name').textContent = name || 'You';
    $('flag-ask-flag').innerHTML = flagTag(pick.value);
    root.hidden = false;
  }, TICK_MS);
  return ui;
}
