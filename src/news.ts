// "What's new": the patch notes (src/patchNotes.ts). Returning players get the newest entry once in a
// popup on the menu. The bell opens a dropdown listing every note and our answers to their feedback, unread ones marked; clicking one
// opens it in the full panel (user, 2026-12-22). New players never get the popup (everything counts as
// read), since nothing has changed for them.
import { SOCIALS } from './config.ts';
import { logNote, type NoteView, type Reply } from './net/online.ts';
import { PATCH_NOTES, type PatchNote } from './patchNotes.ts';

const SEEN_KEY = 'skidle.newsSeen'; // id of the newest patch note this player has seen (the popup)
const GIFT_KEY = 'skidle.noteGift'; // id of the note whose gift this player claimed ('open ' + id: opened the note, not claimed yet)
const READ_KEY = 'skidle.newsRead'; // ids of every note opened (JSON list); ids up to SEEN_KEY count as read too

export interface NewsUI {
  /** Show the newest note if it's new to this player and ok() allows a popup now. */
  maybeShow(): void;
  /** The bell: open or close the dropdown list of notes. */
  toggleMenu(): void;
  closeMenu(): void;
  readonly menuOpen: boolean;
  /** ok: closed with the GOT IT key. */
  close(ok?: boolean): void;
  readonly isOpen: boolean;
  /** The newest note still has to pop up for this player. */
  readonly waiting: boolean;
  /** Count everything as seen (new players). */
  markSeen(): void;
  /** The answers to their feedback changed: update the bell. */
  refresh(): void;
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
  /** Our answers to their feedback (src/feedback.ts), and opening one. */
  replies: () => Reply[];
  openReply: (id: number) => void;
  /** Claim the gift in a note (PatchNote.gift). name: they have no name yet; null: offline. */
  claimGift: () => Promise<'ok' | 'name' | null>;
  openGift: () => void;
  globe: string; // the Epic globe's picture
}): NewsUI {
  const root = document.getElementById('news')!;
  const card = root.querySelector<HTMLElement>('.card')!;
  const dot = document.getElementById('menu-news-dot');
  const newest = PATCH_NOTES[0];
  let retry = 0; // timer of a pending try to show the popup
  const menu = document.getElementById('news-menu')!;
  const unseen = () => !!newest && opts.stored(SEEN_KEY) !== newest.id;
  const readIds = (): Set<string> => {
    try {
      const a: unknown = JSON.parse(opts.stored(READ_KEY) ?? '[]');
      return new Set(Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  };
  const isRead = (n: PatchNote) => {
    const upTo = opts.stored(SEEN_KEY);
    return readIds().has(n.id) || (!!upTo && n.id <= upTo);
  };
  const newReplies = () => opts.replies().filter((r) => !r.seen).length;
  const unread = () => PATCH_NOTES.filter((n) => !isRead(n)).length + newReplies();
  const showDot = () => {
    if (dot) dot.hidden = opts.newHere() ? newReplies() === 0 : unread() === 0;
  };
  const markRead = (n: PatchNote) => {
    const ids = readIds();
    ids.add(n.id);
    opts.store(READ_KEY, JSON.stringify([...ids]));
    if (n === newest) opts.store(SEEN_KEY, n.id);
    showDot();
  };
  const markSeen = () => {
    if (newest) opts.store(SEEN_KEY, newest.id); // (every older id counts as read through it)
    showDot();
  };
  showDot();

  const entry = (n: PatchNote, big: boolean) =>
    `<section class="news-entry"><span class="eyebrow">${big ? "What's new · " : ''}${n.version ? `v${esc(n.version)} · ` : ''}${esc(n.date)}</span>` +
    `<${big ? 'h2 id="news-title"' : 'h3'}>${esc(n.title)}</${big ? 'h2' : 'h3'}>` +
    (n.tldr ? `<p class="news-tldr"><b>TL;DR</b>${esc(n.tldr)}</p>` : '') +
    (n.gift ? `<div class="news-gift">${opts.globe}<span><b>Free Epic globe</b><small>${esc(n.gift)}</small></span><button type="button" id="news-gift"></button></div>` : '') +
    (n.message ?? []).map((p) => `<p>${esc(p)}</p>`).join('') +
    (n.notes.length ? `<div class="news-changes"><b>What's changed</b><ul>${n.notes.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>` : '') + '</section>';

  // The gift in a note: claimed with its button or by leaving the note. If that didn't get through (they closed the
  // tab, were offline or had no name yet), the next menu claims it.
  let gift: PatchNote | null = null; // on screen and not claimed yet
  let claiming = false;
  const claimed = (n: PatchNote) => opts.stored(GIFT_KEY) === n.id;
  function showGift(n: PatchNote): void {
    const b = card.querySelector<HTMLButtonElement>('#news-gift');
    if (b) b.textContent = claimed(n) ? 'Open it' : 'Claim';
  }
  async function claim(n: PatchNote): Promise<void> {
    if (claiming) return;
    claiming = true;
    const r = await opts.claimGift();
    claiming = false;
    if (r === 'ok') {
      opts.store(GIFT_KEY, n.id);
      gift = null;
    }
    showGift(n);
    const line = card.querySelector('.news-gift small');
    if (line && r !== 'ok') line.textContent = r === 'name' ? "Post a time with a name and it's yours." : "Couldn't claim it. Check your connection and try again.";
  }

  // How long a note is on screen, and whether its last line was reached (counted for the daily report).
  const MAX_SECONDS = 300; // someone who walked away
  let view: { note: string; how: NoteView['how']; end: boolean | null; since: number; total: number } | null = null;
  const atEnd = () => card.querySelector('.news-entry')!.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom + 4;
  /** Send the time since the last send. */
  function sendView(left: NoteView['left'], leaving = false): void {
    if (!view) return;
    const now = performance.now();
    const seconds = Math.min(MAX_SECONDS - view.total, view.since ? (now - view.since) / 1000 : 0);
    view.total += seconds;
    view.since = leaving ? 0 : now; // hidden: the clock stops until the tab is back
    void logNote(view.note, { how: view.how, seconds: Math.round(seconds * 10) / 10, end: view.end, left }, leaving);
    if (left) view = null;
  }
  card.addEventListener('scroll', () => {
    if (view?.end === false && atEnd()) view.end = true;
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!view) return;
    if (document.hidden) sendView(null, true);
    else view.since = performance.now();
  });

  /** One note in the full panel. */
  function open(n: PatchNote | undefined = newest, how: NoteView['how'] = 'bell'): void {
    if (!n) return;
    closeMenu();
    card.innerHTML = entry(n, true) +
      (n.discord ? `<a class="social-discord" href="${SOCIALS.discord}" target="_blank" rel="noopener">Join the Discord</a>` : '') +
      '<button id="news-ok" class="cta" type="button"><span>GOT IT</span><kbd class="keys">Space</kbd></button>' +
      (PATCH_NOTES.length > 1 ? '<button id="news-all" class="popup-skip" type="button">All updates</button>' : '');
    gift = n.gift && !claimed(n) ? n : null;
    if (gift) opts.store(GIFT_KEY, `open ${n.id}`);
    showGift(n);
    card.querySelector('#news-gift')?.addEventListener('click', () => {
      if (!claimed(n)) return void claim(n);
      close(true);
      opts.openGift();
    });
    card.querySelector('#news-ok')!.addEventListener('click', () => close(true));
    card.querySelector('#news-all')?.addEventListener('click', () => {
      sendView('all');
      if (gift) void claim(gift);
      root.hidden = true;
      openMenu();
    });
    card.scrollTop = 0;
    root.hidden = false;
    markRead(n);
    view = { note: n.id, how, end: atEnd() ? null : false, since: document.hidden ? 0 : performance.now(), total: 0 };
    sendView(null); // seen, even if they leave right away
  }

  // The dropdown under the bell: every note, newest first; unread ones have a dot and bold titles.
  const dayOf = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); // like a note's id
  function openMenu(): void {
    const row = (attr: string, read: boolean, small: string, title: string) =>
      `<button type="button" class="nm-item${read ? '' : ' unread'}" ${attr}><i class="nm-dot" aria-hidden="true"></i>` +
      `<span><small>${esc(small)}</small><b>${esc(title)}</b></span><em>${read ? 'Read' : 'New'}</em></button>`;
    // Newest first; an answer goes above a note from the same day.
    const rows = [
      ...opts.replies().map((r) => ({ key: `${dayOf(r.at)}~${r.at}`, html: row(`data-reply="${r.id}"`, r.seen,
        `Reply to you · ${new Date(r.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}`, r.message) })),
      ...PATCH_NOTES.map((n, i) => ({ key: n.id, html: row(`data-i="${i}"`, isRead(n), `${n.version ? `v${n.version} · ` : ''}${n.date}`, n.title) })),
    ].sort((a, b) => (a.key < b.key ? 1 : -1));
    menu.innerHTML = `<div class="nm-head"><b>Updates</b>${unread() ? `<span>${unread()} new</span>` : ''}</div>` +
      rows.map((r) => r.html).join('');
    menu.hidden = false;
    requestAnimationFrame(() => menu.classList.add('in'));
  }
  function closeMenu(): void {
    if (menu.hidden) return;
    menu.classList.remove('in');
    menu.hidden = true;
  }
  menu.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.nm-item');
    if (b?.dataset.reply) {
      closeMenu();
      opts.openReply(Number(b.dataset.reply));
    } else if (b) open(PATCH_NOTES[Number(b.dataset.i)]);
  });
  // A click anywhere else closes it (the bell itself toggles it in main.ts).
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (!menu.hidden && !menu.contains(t) && !t.closest('#menu-news')) closeMenu();
  }, true);
  function close(ok = false): void {
    if (root.hidden || root.classList.contains('leaving')) return;
    sendView(ok ? 'ok' : 'close');
    if (gift) void claim(gift);
    opts.leave(root);
  }

  return {
    maybeShow() {
      const owed = root.hidden && PATCH_NOTES.find((n) => n.gift && opts.stored(GIFT_KEY) === `open ${n.id}`);
      if (owed) void claim(owed);
      if (!unseen() || retry || newest.quiet) return; // a quiet note: the red dot on the bell only
      if (opts.newHere()) return markSeen();
      // Something else may be on screen (the menu still sliding in, another popup): try again for a while.
      let tries = 0;
      const attempt = () => {
        retry = 0;
        if (!unseen()) return;
        if (opts.ok()) open(newest, 'popup');
        else if (++tries < 20) retry = window.setTimeout(attempt, 1000);
      };
      attempt();
    },
    toggleMenu: () => (menu.hidden ? openMenu() : closeMenu()),
    closeMenu,
    get menuOpen() {
      return !menu.hidden;
    },
    close,
    get waiting() {
      return unseen() && !newest.quiet && !opts.newHere();
    },
    get isOpen() {
      return !root.hidden;
    },
    markSeen,
    refresh: showDot,
  };
}
