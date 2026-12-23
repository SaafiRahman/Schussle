// The popup for a secret title (titles.ts: given by hand for one moment, e.g. Dead Heat). The first
// time the game opens after a player is given one, it comes up on the menu: the badge, why they got
// it, how few own it, and a button to wear it. Once per title per device ('skidle.secretSeen').
import { titleShares } from './net/online.ts';
import { titleTag } from './titleTag.ts';
import { TITLES, type Title } from './titles.ts';

const SEEN_KEY = 'skidle.secretSeen'; // ids of secret titles this device has shown the popup for

export interface SecretTitleUI {
  /** Show the popup for a secret title in `earned` not seen yet, once ok() allows a popup. */
  maybeShow(earned: ReadonlySet<string>): void;
  close(): void;
  /** Wear it and close (Enter / Space). */
  wear(): void;
  readonly isOpen: boolean;
  /** Dev only: show a secret title's popup as if you'd just been given it (not marked seen). */
  preview(id: string): void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function setupSecretTitle(opts: {
  stored: (key: string) => string | null;
  store: (key: string, value: string) => void;
  ok: () => boolean; // a popup may open now (on the menu, nothing else open)
  leave: (el: HTMLElement) => void;
  wear: (id: string) => Promise<boolean>;
}): SecretTitleUI {
  const root = document.getElementById('secret-title')!;
  const card = root.querySelector<HTMLElement>('.card')!;
  let shown: Title | null = null;
  let retry = 0;
  const seen = (): string[] => {
    try {
      const v = JSON.parse(opts.stored(SEEN_KEY) ?? '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };

  function open(t: Title, mark = true, owners?: number): void {
    shown = t;
    if (mark) opts.store(SEEN_KEY, JSON.stringify([...seen(), t.id]));
    card.innerHTML = `<span class="eyebrow">Secret title unlocked</span>` +
      `<div class="st-badge">${titleTag(t)}</div>` +
      `<p class="st-how">${esc(t.how)}</p>` +
      `<p class="st-owners" hidden></p>` +
      (t.coins ? `<p class="st-coins">+${t.coins} coins</p>` : '') +
      '<button id="secret-wear" class="cta" type="button"><span>WEAR IT</span><kbd class="keys">Space</kbd></button>' +
      '<button id="secret-close" class="popup-skip" type="button">Not now</button>';
    card.querySelector('#secret-wear')!.addEventListener('click', () => ui.wear());
    card.querySelector('#secret-close')!.addEventListener('click', () => ui.close());
    root.hidden = false;
    // "Only 2 players own this" (the counts are redone hourly: left out until it's counted).
    void titleShares().then((s) => {
      const n = owners ?? s?.owners[t.id] ?? 0, el = card.querySelector<HTMLElement>('.st-owners');
      if (!el || shown !== t || n < 1) return;
      el.textContent = n === 1 ? 'You are the only player who owns it.' : `Only ${n} players own it.`;
      el.hidden = false;
    });
  }

  const ui: SecretTitleUI = {
    maybeShow(earned) {
      if (retry || !root.hidden) return;
      const had = seen();
      const t = TITLES.find((x) => x.secret && earned.has(x.id) && !had.includes(x.id));
      if (!t) return;
      // The menu may still be sliding in, or another popup up: try again for a while.
      let tries = 0;
      const attempt = () => {
        retry = 0;
        if (opts.ok()) open(t);
        else if (++tries < 30) retry = window.setTimeout(attempt, 1000);
      };
      attempt();
    },
    close() {
      if (root.hidden || root.classList.contains('leaving')) return;
      opts.leave(root);
    },
    wear() {
      if (shown) void opts.wear(shown.id);
      ui.close();
    },
    get isOpen() {
      return !root.hidden;
    },
    preview(id) {
      const t = TITLES.find((x) => x.id === id && x.secret);
      if (!t) return;
      let tries = 0;
      const attempt = () => (opts.ok() ? open(t, false, 2) : ++tries < 30 && window.setTimeout(attempt, 1000));
      attempt();
    },
  };
  return ui;
}
