// "What's new": the patch notes (src/patchNotes.ts). Returning players get the newest entry once in a
// popup on the menu; the menu's "What's new" button opens all of them. New players never get the
// popup (everything counts as seen), since nothing has changed for them.
import { PATCH_NOTES, type PatchNote } from './patchNotes.ts';

const SEEN_KEY = 'skidle.newsSeen'; // id of the newest patch note this player has seen

export interface NewsUI {
  /** Show the newest note if it's new to this player and ok() allows a popup now. */
  maybeShow(): void;
  /** Open every note (the menu button). */
  openAll(): void;
  close(): void;
  readonly isOpen: boolean;
  /** Count everything as seen (new players). */
  markSeen(): void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function setupNews(opts: {
  stored: (key: string) => string | null;
  store: (key: string, value: string) => void;
  /** True when a popup may open now (on the menu, nothing else open). */
  ok: () => boolean;
  /** True for a player who has never skied here. */
  newHere: () => boolean;
  /** Hide with the slide-out animation (main.ts leavePopup). */
  leave: (el: HTMLElement) => void;
}): NewsUI {
  const root = document.getElementById('news')!;
  const card = root.querySelector<HTMLElement>('.card')!;
  const dot = document.getElementById('menu-news-dot');
  const newest = PATCH_NOTES[0];
  let retry = 0; // timer of a pending try to show the popup
  const unseen = () => !!newest && opts.stored(SEEN_KEY) !== newest.id;
  const markSeen = () => {
    if (newest) opts.store(SEEN_KEY, newest.id);
    if (dot) dot.hidden = true;
  };
  if (dot) dot.hidden = !unseen() || opts.newHere();

  const entry = (n: PatchNote, big: boolean) =>
    `<section class="news-entry"><span class="eyebrow">${big ? "What's new · " : ''}${esc(n.date)}</span>` +
    `<${big ? 'h2 id="news-title"' : 'h3'}>${esc(n.title)}</${big ? 'h2' : 'h3'}>` +
    (n.message ?? []).map((p) => `<p>${esc(p)}</p>`).join('') +
    (n.notes.length ? `<ul>${n.notes.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '') + '</section>';

  function open(all: boolean): void {
    if (!newest) return;
    const [first, ...rest] = PATCH_NOTES;
    card.innerHTML = entry(first, true) +
      (all ? rest.map((n) => entry(n, false)).join('') : '') +
      '<button id="news-ok" class="cta" type="button"><span>GOT IT</span><kbd class="keys">Space</kbd></button>' +
      (!all && rest.length ? '<button id="news-all" class="popup-skip" type="button">Earlier updates</button>' : '');
    card.querySelector('#news-ok')!.addEventListener('click', close);
    card.querySelector('#news-all')?.addEventListener('click', () => open(true));
    card.scrollTop = 0;
    root.hidden = false;
    markSeen();
  }
  function close(): void {
    if (root.hidden || root.classList.contains('leaving')) return;
    opts.leave(root);
  }

  return {
    maybeShow() {
      if (!unseen() || retry || newest.quiet) return; // a quiet note: the red dot on the bell only
      if (opts.newHere()) return markSeen();
      // Something else may be on screen (the menu still sliding in, another popup): try again for a while.
      let tries = 0;
      const attempt = () => {
        retry = 0;
        if (!unseen()) return;
        if (opts.ok()) open(false);
        else if (++tries < 20) retry = window.setTimeout(attempt, 1000);
      };
      attempt();
    },
    openAll: () => open(true),
    close,
    get isOpen() {
      return !root.hidden;
    },
    markSeen,
  };
}
