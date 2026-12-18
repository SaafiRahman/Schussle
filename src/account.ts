// Optional sign-in: an email and a code, no password. Players start anonymous (net/online.ts); saving
// their progress puts an email on that same account, so nothing moves. On another device, signing in
// with the email switches to that account. The server is the truth; what this device remembered of
// the old account is cleared (see forget).
// Can be switched off on the live site: ACCOUNT.live in config.ts. Emails go out through Resend.
import { ACCOUNT } from './config.ts';
import { cleanLoadout, saveLoadout } from './cosmetics.ts';
import * as online from './net/online.ts';

export interface AccountUI {
  /** Whether sign-in is offered at all. */
  readonly on: boolean;
  /** The popup is up (it takes the keys). */
  readonly isOpen: boolean;
  /** signIn: they said they have a skier already (only changes the words). */
  open(signIn?: boolean): void;
  close(): void;
  /** Came back from reading the email, and the game had to load again: straight to the code. False: nothing waiting. */
  resume(): boolean;
  /** The email this account is saved with (null = not saved, undefined = couldn't ask). */
  email(): Promise<string | null | undefined>;
}

const PENDING = 'skidle.codeSent'; // { email, kind, at }: a code is on its way
const ADULT = 'skidle.ageOk'; // '1' = old enough (the birth date itself isn't kept)
const WAIT_UNTIL = 'skidle.ageFrom'; // YYYY-MM: too young until then

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const get = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string | null): void => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* storage blocked */
  }
};

/** Clear what this device remembers of an account (not its settings). */
function forget(): void {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('skidle.best.') || ['skidle.owned', 'skidle.loadout', 'skidle.bunnyOwed', 'skidle.anon', 'skidle.saveAsked'].includes(k)) localStorage.removeItem(k);
    }
  } catch {
    /* storage blocked */
  }
}

const ERRORS: Record<string, string> = {
  offline: "Can't reach the server. Try again in a moment.",
  email: "That doesn't look like an email address.",
  wait: 'Too many emails just now. Wait a minute, then try again.',
  code: "That code didn't work. Check it, or send a new one.",
  unknown: 'Something went wrong. Try again in a moment.',
};

/** reload: start the game again as the new account. changed: the account was saved (refresh the screens). */
export function setupAccount(hooks: { reload: () => void; changed: () => void }): AccountUI {
  const root = document.getElementById('account')!;
  const form = root.querySelector('form')!;
  const on = ACCOUNT.live || import.meta.env.DEV || new URLSearchParams(location.search).has('account');
  let step: () => void = () => {}; // what the yellow button does
  let busy = false;
  let signingIn = false;
  let visit = 0; // closing the popup drops answers still on their way

  const $ = <T extends HTMLElement>(sel: string) => form.querySelector<T>(sel)!;
  const fail = (why: string) => {
    const e = form.querySelector('.ac-err');
    if (e) e.textContent = ERRORS[why] ?? ERRORS.unknown;
  };

  /** Fill the popup. links: [label, what it does], under the button. */
  function show(p: { top?: string; title: string; html: string; go: string; run: () => void; links?: [string, () => void][] }): void {
    form.innerHTML = `<span class="eyebrow">${p.top ?? 'Your account'}</span><h2 id="account-title">${p.title}</h2>${p.html}<div class="ac-err" role="alert"></div>` +
      `<button class="cta" type="submit"><span>${p.go}</span></button><div class="ac-links">${(p.links ?? []).map(([l]) => `<button class="popup-skip" type="button">${l}</button>`).join('')}</div>`;
    form.querySelectorAll('.ac-links button').forEach((b, i) => b.addEventListener('click', () => !busy && p.links![i][1]()));
    step = p.run;
    root.hidden = false;
    // Typing straight away on a computer; on a phone the keyboard would cover the text before it's read.
    if (matchMedia('(pointer: fine)').matches) form.querySelector<HTMLElement>('input, select, .cta')?.focus();
  }

  /** Ask the server, with the button greyed out meanwhile. Null: the popup was closed. */
  async function ask<T>(p: Promise<T>): Promise<T | null> {
    const v = visit;
    busy = true;
    $('.ac-err').textContent = '';
    $<HTMLButtonElement>('.cta').disabled = true;
    const r = await p;
    if (v !== visit) return null;
    busy = false;
    const cta = form.querySelector<HTMLButtonElement>('.cta');
    if (cta) cta.disabled = false;
    return r;
  }

  function close(): void {
    visit++;
    busy = false;
    root.hidden = true;
    set(PENDING, null);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  // --- The steps.
  function askAge(): void {
    const now = new Date();
    const opts = (from: number, n: number, by: number, label: (v: number) => string | number) =>
      Array.from({ length: n }, (_, i) => `<option value="${from + i * by}">${label(from + i * by)}</option>`).join('');
    show({
      title: 'When were you born?',
      html: '<p>We only use this to check whether you can have an account. It isn’t saved.</p>' +
        `<div class="ac-born"><select aria-label="Month" required><option value="">Month</option>${opts(0, 12, 1, (m) => MONTHS[m])}</select>` +
        `<select aria-label="Year" required><option value="">Year</option>${opts(now.getFullYear(), 110, -1, (y) => y)}</select></div>`,
      go: 'NEXT',
      run() {
        const [m, y] = [...form.querySelectorAll('select')].map((s) => Number(s.value));
        // Only the month is known, so someone counts from the month after the birthday.
        const from = new Date(y + ACCOUNT.minAge, m + 1, 1);
        if (from > now) {
          set(WAIT_UNTIL, `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}`);
          return tooYoung();
        }
        set(ADULT, '1');
        askEmail();
      },
      links: [['Not now', close]],
    });
  }

  function tooYoung(): void {
    show({
      title: 'You can keep playing',
      html: '<p>You can’t make an account yet, but you don’t need one. Your name, coins and skins stay on this device.</p>',
      go: 'OK',
      run: close,
    });
  }

  function askEmail(email = ''): void {
    show({
      title: signingIn ? 'Sign in' : 'Save your progress',
      html: (signingIn ? '<p>Enter the email you saved your Schussler with.</p>'
        : '<p>Use your email to get your name, coins, skins and times back on any phone or computer. Already saved? Enter the same email to sign in.</p>') +
        `<div class="name-box"><input type="email" aria-label="Email" placeholder="Your email" autocomplete="email" inputmode="email" maxlength="254" required value="${esc(email)}" /></div>` +
        '<p class="ac-small">No password: we email you a code. <a href="/privacy.html" target="_blank" rel="noopener">Privacy</a></p>',
      go: 'EMAIL ME A CODE',
      run: () => void sendTo($<HTMLInputElement>('input').value.trim()),
      links: [signingIn ? ['Save this Schussler instead', () => swap(false)] : ['Already have a Schussler? Sign in', () => swap(true)], ['Not now', close]],
    });
    /** The same box does both; only the words change. */
    function swap(to: boolean): void {
      signingIn = to;
      askEmail($<HTMLInputElement>('input').value.trim());
    }
    form.noValidate = true; // our own message instead of the browser's bubble
  }

  async function sendTo(email: string): Promise<void> {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('email');
    const r = await ask(online.saveWithEmail(email));
    if (r === null) return;
    if (r === 'sent') return askCode(email, 'save', true);
    if (r !== 'exists') return fail(r);
    // That email has a skier already. With one on this device too, switching loses this one.
    const name = await ask(online.myName());
    if (name === null) return root.hidden ? undefined : fail('offline');
    if (name === '') return void signIn(email);
    show({
      title: 'Switch Schussler?',
      html: `<p>${esc(email)} already has a saved Schussler. If you switch to it, this device loses <b>${esc(name)}</b>: the coins, skins and times can’t be brought back.</p>`,
      go: 'SWITCH SCHUSSLER',
      run: () => void signIn(email),
      links: [['Use another email', () => askEmail()], [`Keep ${esc(name)}`, close]],
    });
  }

  async function signIn(email: string): Promise<void> {
    const r = await ask(online.emailCode(email));
    if (r === 'sent') askCode(email, 'signin', true);
    else if (r !== null) fail(r);
  }

  function askCode(email: string, kind: online.CodeKind, fresh: boolean): void {
    if (fresh) set(PENDING, JSON.stringify({ email, kind, at: Date.now() }));
    show({
      title: 'Check your email',
      html: `<p>We sent a code to <b>${esc(email)}</b>. It can take a minute. Look in spam too.</p>` +
        '<div class="name-box"><input class="ac-code" aria-label="Code" placeholder="Code" autocomplete="one-time-code" inputmode="numeric" maxlength="12" /></div>',
      go: 'CONFIRM',
      async run() {
        const code = $<HTMLInputElement>('input').value.replace(/\D/g, '');
        if (code.length < 6) return fail('code');
        const r = await ask(finish(email, code, kind));
        if (r !== null && r !== 'ok') fail(r);
      },
      links: [['Send a new code', () => void again()], ['Change email', () => {
        set(PENDING, null);
        askEmail(email);
      }], ['Cancel', close]],
    });
    async function again(): Promise<void> {
      const r = await ask(kind === 'save' ? online.saveWithEmail(email) : online.emailCode(email));
      if (r === null) return;
      if (r !== 'sent') return fail(r);
      askCode(email, kind, true);
      form.querySelector('.ac-err')!.innerHTML = '<span class="ac-ok">New code sent.</span>';
    }
  }

  async function finish(email: string, code: string, kind: online.CodeKind): Promise<string> {
    const had = kind === 'signin' ? await online.myName() : '';
    if (had === null) return 'offline';
    const r = await online.confirmCode(email, code, kind);
    if (r !== 'ok') return r;
    set(PENDING, null);
    if (kind === 'save') {
      show({
        title: 'Progress saved',
        html: `<p>On another phone or computer, use <b>${esc(email)}</b> to get it all back.</p>`,
        go: 'DONE',
        run: close,
      });
      hooks.changed();
      return 'ok';
    }
    // Now it's the other account. A nameless skier's runs were never posted, so those come along.
    if (had) forget();
    const [p, owned] = await Promise.all([online.profile(null), online.myShop()]);
    // What they own first, or the game takes their outfit off again while it loads.
    if (Array.isArray(owned?.items)) set('skidle.owned', JSON.stringify([...owned.items, ...(owned.finishes ?? [])]));
    if (typeof p === 'object') {
      const l = cleanLoadout(p.loadout);
      if (l) saveLoadout(l);
      set('skidle.bunny', '1'); // not new here
      set('skidle.welcomed', '1');
    }
    hooks.reload();
    return 'ok';
  }

  function signedIn(email: string): void {
    show({
      title: 'Progress saved',
      html: `<p>You’re signed in as <b>${esc(email)}</b>. Use it on another phone or computer to get your Schussler there too.</p>`,
      go: 'DONE',
      run: close,
      links: [['Sign out', () => show({
        title: 'Sign out?',
        html: '<p>Your Schussler stays saved. Sign in with the same email to get it back here.</p>',
        go: 'SIGN OUT',
        async run() {
          if ((await ask(online.signOut())) === false) return fail('offline');
          forget();
          hooks.reload();
        },
        links: [['Stay signed in', close]],
      })]],
    });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!busy) step();
  });

  const startOver = () => {
    const wait = get(WAIT_UNTIL);
    if (wait && new Date(`${wait}-01T00:00:00`) > new Date()) tooYoung();
    else if (get(ADULT) === '1') askEmail();
    else askAge();
  };

  return {
    on,
    get isOpen() {
      return !root.hidden;
    },
    open(signIn = false) {
      if (!on || !root.hidden) return;
      signingIn = signIn;
      const v = ++visit;
      void online.accountEmail().then((email) => {
        if (v !== visit) return;
        if (email) signedIn(email);
        else startOver();
      });
    },
    close,
    resume() {
      if (!on) return false;
      try {
        const p = JSON.parse(get(PENDING) ?? 'null') as { email: string; kind: online.CodeKind; at: number } | null;
        if (p && typeof p.email === 'string' && (p.kind === 'save' || p.kind === 'signin') && Date.now() - p.at < ACCOUNT.codeMinutes * 60_000) {
          askCode(p.email, p.kind, false);
          return true;
        }
      } catch {
        /* bad data */
      }
      set(PENDING, null);
      return false;
    },
    email: () => (on ? online.accountEmail() : Promise.resolve(undefined)),
  };
}
