// Friends: add someone by name, answer requests, and choose who may watch your runs before the day is
// over (my_friends, add_friend, drop_friend, set_replays in supabase/schema.sql). Friends watch each
// other's replays, race each other's ghosts and compare runs, unless a player's are private; everyone's open once the day is over.
// The popup opens from the menu (top right), the leaderboard and Settings; a red dot marks requests waiting for an answer.
import { FRIENDS } from './config.ts';
import * as online from './net/online.ts';
import { supporterMark, titleTag } from './titleTag.ts';

export interface FriendsUI {
  /** Show friends you're online while the page is in view, and count who else is. */
  start(): void;
  open(): void;
  close(): void;
  readonly isOpen: boolean;
  /** Ask the server again (when the game opens): the dot, and the names below. */
  refresh(): Promise<void>;
  /** Add by name (the button on a profile). Returns how you stand with them now, or what went wrong (say). */
  add(name: string): Promise<{ state: online.FriendState; say: string }>;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SAY: Record<string, string> = {
  sent: 'Request sent. You’re friends once they say yes.',
  friends: 'You’re friends now!',
  name: 'Pick a name on the leaderboard first.',
  gone: 'Nobody has that name. Check the spelling on the leaderboard.',
  self: 'That’s you!',
  limit: 'That’s a lot of requests. Try again tomorrow.',
  offline: 'Couldn’t reach the server. Try again in a moment.',
};
type Who = online.Friends['replays'];
/** The line under the setting: what the chosen one means. */
const WHO_SAY: Record<Who, string> = {
  private: 'Nobody can watch your runs on today’s mountain until the day is over. The player just behind you still races your ghost.',
  friends: 'Only friends can watch your runs on today’s mountain until the day is over. The player just behind you still races your ghost.',
  everyone: 'Anyone can watch and race your runs.',
};

export function setupFriends(opts: {
  leave: (el: HTMLElement) => void;
  /** Friends changed: the leaderboard shows other runs as open now. */
  changed: () => void;
  /** Open someone's profile. */
  profile: (name: string) => void;
  /** They have no name yet (friends and the setting need one). */
  nameless: () => boolean;
  /** Ask for a name, then do this. */
  pickName: (then: () => void) => void;
}): FriendsUI {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const root = $('friends'), list = $('friends-list'), say = $('friends-say'), input = $<HTMLInputElement>('friends-name');
  let data: online.Friends | null = null;
  let dirty = false; // something changed while the popup was open

  const dots = () => document.querySelectorAll<HTMLElement>('.friends-dot').forEach((d) => (d.hidden = !data?.asked.length));
  const tell = (text: string, good = false) => {
    say.textContent = text;
    say.classList.toggle('good', good);
  };

  /** The green number on the Friends button. */
  const showOnline = (n: number) => document.querySelectorAll<HTMLElement>('.friends-on').forEach((e) => {
    e.hidden = n < 1;
    e.textContent = String(n);
    e.title = `${n} friend${n === 1 ? '' : 's'} online`;
  });
  let lastBeat = -Infinity;
  async function beat(): Promise<void> {
    if (document.hidden || opts.nameless() || performance.now() - lastBeat < (FRIENDS.hereEvery - 5) * 1000) return;
    lastBeat = performance.now();
    const n = await online.here();
    if (n !== null) showOnline(n);
    if (!root.hidden) void refresh();
  }

  function draw(): void {
    dots();
    if (data) showOnline(data.friends.filter((f) => f.online).length);
    // The pill slides to the chosen one (style.css). No name yet: Public, what everyone starts with.
    const who = data?.replays ?? (opts.nameless() ? 'everyone' : null), whoBox = $('friends-who');
    whoBox.dataset.on = who ?? '';
    whoBox.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('on', b.dataset.v === who);
      b.setAttribute('aria-checked', String(b.dataset.v === who));
    });
    $('friends-who-say').textContent = who ? WHO_SAY[who] : '';
    const row = (f: online.FriendRow, buttons: string) =>
      `<li data-name="${esc(f.name)}"><button type="button" class="who" data-do="profile">${f.online ? '<i class="on-dot" role="img" aria-label="Online" title="Online now"></i>' : ''}<b>${esc(f.name)}</b>${supporterMark(f.supporter)}${titleTag(f.title, false, true)}</button>${buttons}</li>`;
    const btn = (what: string, label: string, kind = '') => `<button type="button" class="${kind}" data-do="${what}">${label}</button>`;
    const part = (head: string, rows: string[]) => (rows.length ? `<h3>${head}</h3><ul>${rows.join('')}</ul>` : '');
    if (!data && opts.nameless()) return void (list.innerHTML = '<p class="none">Pick a name to add friends.</p><button type="button" class="yes" data-do="name">Pick a name</button>');
    if (!data) return void (list.innerHTML = '<p class="none">Loading…</p>');
    list.innerHTML = part('Wants to be friends', data.asked.map((f) => row(f, btn('add', 'Accept', 'yes') + btn('drop', 'No'))))
      + part(`Friends (${data.friends.length})${data.friends.some((f) => f.online) ? ` · ${data.friends.filter((f) => f.online).length} online` : ''}`, data.friends.map((f) => row(f, btn('drop', 'Remove'))))
      + part('Waiting for an answer', data.sent.map((f) => row(f, btn('drop', 'Cancel'))))
      || '<p class="none">No friends yet. Add someone by their name on the leaderboard.</p>';
  }

  async function refresh(): Promise<void> {
    const d = await online.myFriends();
    if (d) data = d;
    draw();
    if (!data && !opts.nameless() && !root.hidden) {
      list.innerHTML = '';
      tell(SAY.offline);
    }
  }
  /** Pick a name first, then come back here (who: and set this). */
  function pickName(who?: Who): void {
    close();
    opts.pickName(async () => {
      if (who) await online.setReplays(who);
      open();
    });
  }
  async function add(name: string): Promise<{ state: online.FriendState; say: string }> {
    const r = (await online.addFriend(name)) ?? 'offline';
    if (r === 'friends' || r === 'sent') {
      dirty = true;
      void refresh();
    }
    return { state: r === 'friends' || r === 'sent' ? r : null, say: SAY[r] ?? SAY.offline };
  }

  root.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    if (opts.nameless()) return pickName();
    tell('Sending…', true);
    const r = await add(name);
    tell(r.say, r.state !== null);
    if (r.state) input.value = '';
  });
  list.addEventListener('click', async (e) => {
    if ((e.target as Element).closest('[data-do="name"]')) return pickName();
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-do]'), name = b?.closest<HTMLElement>('li')?.dataset.name;
    if (!b || !name) return;
    if (b.dataset.do === 'profile') {
      close();
      return opts.profile(name);
    }
    // Removing a friend: a second click, so it isn't an accident.
    if (b.textContent === 'Remove') return void (b.textContent = 'Sure?');
    b.disabled = true;
    if (b.dataset.do === 'add') {
      const r = await add(name);
      tell(r.say, r.state !== null);
    } else {
      // Cancel or No on a list that's out of date: they may be your friend by now, and drop_friend would end that.
      if (b.textContent !== 'Sure?') {
        const now = await online.myFriends();
        if (now) data = now;
        const already = !!now?.friends.some((f) => f.name === name);
        if (!now || already) {
          if (already) dirty = true;
          draw();
          b.disabled = false;
          return tell(already ? SAY.friends : SAY.offline, already);
        }
      }
      const ok = await online.dropFriend(name);
      if (!ok) tell(SAY.offline);
      dirty = true;
      await refresh();
    }
    b.disabled = false;
  });
  $('friends-who').addEventListener('click', async (e) => {
    const who = (e.target as Element).closest<HTMLButtonElement>('button')?.dataset.v as Who | undefined;
    if (!who || data?.replays === who) return;
    if (!data) return opts.nameless() ? (who === 'everyone' ? undefined : pickName(who)) : void refresh();
    const was = data.replays;
    data.replays = who;
    draw();
    if (!(await online.setReplays(who))) {
      data.replays = was;
      draw();
      tell(SAY.offline);
    }
  });
  root.addEventListener('click', (e) => e.target === root && close());
  $('friends-close').addEventListener('click', () => close());

  function close(): void {
    if (root.hidden || root.classList.contains('leaving')) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    opts.leave(root);
    if (dirty) opts.changed();
    dirty = false;
  }
  function open(): void {
    tell('');
    root.classList.remove('leaving');
    root.hidden = false;
    draw();
    void refresh();
  }
  return {
    start() {
      void beat();
      setInterval(() => void beat(), FRIENDS.hereEvery * 1000);
      document.addEventListener('visibilitychange', () => { // back on this tab: they may have answered
        void beat();
        if (!document.hidden && !root.hidden) void refresh();
      });
    },
    open,
    close,
    get isOpen() {
      return !root.hidden && !root.classList.contains('leaving');
    },
    refresh,
    add,
  };
}
