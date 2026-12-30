// The lobby of a party or a private match, on the menu: who's in, the code, friends to invite. You only go to
// another page once there's a match. The server (supabase/live.sql) decides; this checks in and shows it.
import { LIVE } from '../config.ts';
import type { Sound } from '../audio.ts';
import * as online from '../net/online.ts';
import type { LiveState } from '../net/online.ts';
import { titleTag } from '../titleTag.ts';
import { esc, who } from './people.ts';

/** The lobby you're in, for when another page of the game loads (this tab only). */
const KEPT = 'skidle.lobby';
const keep = (room: string | null) => {
  try {
    if (room) sessionStorage.setItem(KEPT, room);
    else sessionStorage.removeItem(KEPT);
  } catch {
    /* storage blocked: only until the page changes */
  }
};
export const keptLobby = (): string | null => {
  try {
    return sessionStorage.getItem(KEPT);
  } catch {
    return null;
  }
};

export interface Lobby {
  /** The one you're in. */
  readonly room: string | null;
  /** Off to the match. */
  readonly found: boolean;
  readonly seeking: boolean; // looking for a public match
  /** In a few words, for when the card is closed. */
  readonly status: [string, string];
  /** Into one by its code (leaving the one you're in). Resolves to what went wrong, or null. */
  enter(code: string): Promise<string | null>;
  leave(): void;
}

export function setupLobby(d: {
  card: HTMLElement;
  sound: Sound;
  go(url: string): void;
  /** Something changed. lost: you're not in it any more, and why. */
  changed(lost?: string): void;
}): Lobby {
  let room: string | null = null, st: LiveState | null = null, mountain = '', found = false;
  let token = 0, timer = 0, html = '';
  let maps: online.LiveMap[] = [], note = '';
  let pals: { any: boolean; online: online.LivePal[] } | null = null, palsAt = -Infinity;

  function reset(): void {
    token++;
    clearTimeout(timer);
    room = st = pals = null;
    palsAt = -Infinity;
    mountain = html = note = '';
    found = false;
    keep(null);
  }
  function lose(why: string): void {
    reset();
    d.changed(why);
  }
  function off(to: string): void {
    found = true;
    clearTimeout(timer);
    token++;
    keep(null);
    d.sound.beep(true);
    draw();
    d.changed();
    // (a private match has its start time already: no waiting)
    setTimeout(() => d.go(`/?live=${to}`), st?.pals != null ? LIVE.foundWait * 1000 : 300);
  }

  async function enter(code: string): Promise<string | null> {
    if (found || code === room) return null;
    const old = room, mine = ++token;
    clearTimeout(timer);
    const j = await online.liveJoin(code);
    if (mine !== token) return null;
    if (!j?.room) {
      if (old) void beat(); // (still in the old one)
      else keep(null);
      return j?.error ?? 'offline';
    }
    if (old) void online.liveLeave(old);
    reset();
    if (!j.lobby) {
      d.go(`/?live=${j.room}`);
      return null;
    }
    room = j.room;
    keep(room);
    fetchMap(j.map!);
    await beat();
    return null;
  }
  /** Its name, and it's in the browser's cache by the time the match starts. */
  let mapAt = '';
  function fetchMap(map: string): void {
    const code = room;
    mapAt = map;
    void fetch(`/${map.startsWith('live-') ? 'live' : 'tracks'}/${map}.json`).then((r) => r.json()).then((t: { name?: string }) => {
      if (room !== code || mapAt !== map) return;
      mountain = t.name ?? '';
      draw();
    }).catch(() => {});
  }

  async function beat(): Promise<void> {
    clearTimeout(timer);
    const mine = ++token, code = room;
    if (!code) return;
    const r = await online.liveSync(code, 0, [], 0, {}, null, null);
    if (mine !== token) return;
    if (r && 'error' in r) {
      // Dropped for being away too long (a tab in the background): straight back in, if it's still there.
      const j = await online.liveJoin(code);
      if (mine !== token) return;
      if (j && !j.room) return lose(j.error ?? 'gone');
    } else if (r) {
      st = r;
      if (r.found) return off(r.found);
      if (r.starts !== null) return off(code);
      if (r.set_to && r.set_to.map !== mapAt) fetchMap(r.set_to.map); // (the host picked another)
      if (r.mine && r.set_to && maps.length === 0) void online.liveMaps().then((m) => m && ((maps = m), draw()));
      if (r.seeking === null && performance.now() - palsAt > LIVE.palsEvery * 1000) void askPals();
      draw();
      d.changed();
    }
    timer = window.setTimeout(() => void beat(), LIVE.lobbyEvery * 1000);
  }
  async function askPals(): Promise<void> {
    const code = room;
    if (!code) return;
    palsAt = performance.now();
    const p = await online.livePals(code);
    if (room !== code) return;
    pals = p ?? pals;
    draw();
  }

  const PAL = { in: '', busy: 'In a match', invited: 'Invited', declined: 'Said no', free: 'Invite' };
  function palList(): string {
    const free = pals?.online.filter((p) => p.state !== 'in' && !st!.players.some((q) => q.name === p.name)) ?? [];
    if (!pals || (pals.online.length > 0 && free.length === 0)) return '';
    if (free.length === 0) return `<p class="live-nopals">${pals.any ? 'None of your friends are online right now' : 'Add friends from the menu to invite them here'}</p>`;
    return `<div class="live-pals"><h3>Friends online</h3><ul>${free.map((p) => `<li><b>${esc(p.name)}</b>${titleTag(p.title)}<button data-a="invite" data-name="${esc(p.name)}" type="button"${p.state === 'free' ? '' : ' disabled'}>${PAL[p.state]}</button></li>`).join('')}</ul></div>`;
  }
  // Not drawn again while the list of mountains is open, or under a finger: a tap on a button that's replaced halfway does nothing.
  let listAt = -Infinity, pressed = false;
  d.card.addEventListener('focusin', (e) => {
    if (e.target instanceof HTMLSelectElement) listAt = performance.now();
  });
  document.addEventListener('pointerdown', (e) => {
    pressed = d.card.contains(e.target as Node);
    const f = document.activeElement;
    if (f instanceof HTMLSelectElement && f !== e.target && d.card.contains(f)) f.blur(); // (closed without choosing: it keeps the focus)
  }, true);
  for (const up of ['pointerup', 'pointercancel']) document.addEventListener(up, () => {
    if (pressed) setTimeout(() => ((pressed = false), draw()));
  }, true);
  function draw(): void {
    if (!st || pressed) return;
    const h = view(st);
    if (h === html || d.card.contains(document.activeElement) && document.activeElement instanceof HTMLSelectElement && performance.now() - listAt < LIVE.listOpen * 1000) return;
    d.card.innerHTML = html = h;
  }
  const PACES: [online.LivePace, string][] = [['short', 'Short'], ['normal', 'Normal'], ['long', 'Long']];
  /** What the host of a private match can choose; the others see what it is. */
  function options(s: LiveState): string {
    const o = s.set_to;
    if (!o) return '';
    const pace = PACES.find(([id]) => id === o.pace)![1];
    if (!s.mine) return `<p class="live-setup">${pace} rounds · about ${o.mins} minutes</p>`;
    const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const list = (past: boolean) => maps.filter((m) => (m.day !== null) === past).map((m) => `<option value="${m.id}"${m.id === o.map ? ' selected' : ''}>${esc(m.name)}${m.day ? ` · ${day(m.day)}` : ''}</option>`).join('');
    return `<div class="live-setup"><label>Mountain<select data-s="map"><option value="random">Surprise me</option><optgroup label="Made for knockout">${list(false)}</optgroup><optgroup label="Past days">${list(true)}</optgroup></select></label>
      <div class="live-pace"><span>Rounds<small>about ${o.mins} min</small></span><div role="group" aria-label="How long the rounds are">${PACES.map(([id, n]) => `<button type="button" data-a="pace" data-p="${id}" aria-pressed="${id === o.pace}">${n}</button>`).join('')}</div></div></div>`;
  }
  function view(s: LiveState): string {
    const party = s.pals !== null, kind = party ? 'Public match' : 'Private match';
    if (found) return `<header class="won"><span class="eyebrow">${kind}</span><h2>${party ? 'Match found!' : 'Here we go!'}</h2></header><p>Off you go, all together</p>`;
    const n = s.players.length, host = s.mine, boss = s.boss ?? 'the host', watchers = s.watchers ?? [];
    const watching = watchers.length ? `<p class="live-watching"><b>Watching</b> ${watchers.map(esc).join(', ')}</p>` : '';
    const seats = s.players.map((p) => `<li>${who(p)}${p.i === s.host ? '<em>host</em>' : p.me ? '<em>you</em>' : ''}</li>`).join('');
    const foot = `<div class="live-foot-row"><button class="popup-skip" data-a="hide" type="button">Keep skiing <small class="keys">Esc</small></button>${party ? '' : `<button class="popup-skip" data-a="role" type="button">${s.watch ? 'Play too' : 'Just watch'}</button>`}<button class="popup-skip" data-a="leave" type="button">Leave</button></div>`;
    if (s.seeking !== null) {
      const others = Math.max(0, s.seeking - n);
      return `<header><span class="eyebrow">${kind}</span><h2>Looking for others</h2></header>
        <div class="lr-dots"><i></i><i></i><i></i></div><p>You'll all be put in the same match. ${others ? `<b>${others} more waiting</b>` : 'Nobody else is waiting yet'}</p>
        <ul class="live-seats">${seats}</ul>
        ${host ? '<button class="cta soft" data-a="unseek" type="button"><span>STOP LOOKING</span></button>' : ''}${foot}`;
    }
    const few = (party ? 2 : LIVE.min) - n, max = s.pals ?? s.set_to?.max ?? LIVE.max;
    return `<header><span class="eyebrow">${kind}</span><h2>${party ? 'Your party' : esc(mountain || 'Your match')}</h2></header>
      ${party ? `<p>Queue together with up to ${max - 1} friends. You all land in the same match against others.</p>` : ''}
      <div class="live-code"><span>${party ? 'Party' : 'Match'} code<b>${room}</b></span><button data-a="copy" type="button">Copy link</button></div>
      ${options(s)}<ul class="live-seats${n > 8 ? ' many' : ''}">${seats}${few > 0 ? `<li class="empty"><i></i>${party ? 'Invite friends, or send the link or code' : `${LIVE.min} to ${max} of you: invite friends or send the code`}</li>` : ''}</ul>${watching}${n < max ? palList() : ''}<div class="live-err">${esc(note)}</div>`
      + (host ? `<button class="cta" data-a="${party ? 'seek' : 'start'}" type="button"${few > 0 ? ' disabled' : ''}><span>${few > 0 ? `${few} MORE TO START` : party ? 'FIND A MATCH' : 'START'}</span></button>`
        : `<div class="live-in">Waiting for ${esc(boss)} to ${party ? 'find a match' : 'start'}</div>`)
      + foot;
  }

  d.card.addEventListener('change', async (e) => {
    const s = e.target as HTMLSelectElement, code = room;
    if (s.dataset.s !== 'map' || !code) return;
    s.blur();
    await online.liveSet(code, { map: s.value });
    html = '';
    if (room === code) void beat();
  });
  d.card.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-a]'), code = room;
    if (!b || !code || found) return;
    switch (b.dataset.a) {
      case 'copy':
        await navigator.clipboard?.writeText(`${location.origin}/?live=${code}`).catch(() => {});
        b.textContent = 'Copied';
        return;
      case 'invite': {
        const p = pals?.online.find((q) => q.name === b.dataset.name);
        if (!p) return;
        p.state = 'invited';
        draw();
        const r = await online.liveInvite(code, p.name);
        if (!r?.ok) p.state = 'free';
        return void askPals();
      }
      case 'pace':
      case 'role': {
        b.disabled = true;
        const r = b.dataset.a === 'pace' ? await online.liveSet(code, { pace: b.dataset.p as online.LivePace }) : await online.liveRole(code, !st!.watch);
        if (room !== code) return;
        note = r?.error === 'full' ? 'No room for that right now.' : '';
        html = '';
        return void beat();
      }
      case 'seek':
      case 'unseek':
      case 'start': {
        b.disabled = true;
        const r = await (b.dataset.a === 'start' ? online.liveStart(code) : online.liveSeek(code, b.dataset.a === 'seek'));
        if (room !== code) return;
        note = r?.ok ? '' : r?.error === 'busy' ? 'The servers are full right now. Try again in a minute.' : r?.error === 'few' ? 'Someone just left. You need 3 to start.' : r?.error ? 'Only the host can do that.' : "Couldn't reach the server. Try again.";
        html = ''; // (drawn again even if it didn't work)
        return void beat();
      }
    }
  });

  return {
    get room() { return room; },
    get found() { return found; },
    get seeking() { return !found && st?.seeking != null; },
    get status(): [string, string] {
      const party = st?.pals != null, n = st?.players.length ?? 1;
      if (found) return ['Match found!', 'Off you go'];
      if (st?.seeking != null) return ['Finding a match', `${n} in your party`];
      return [party ? 'Your party' : 'Your match', `${n} here · keep skiing`];
    },
    enter,
    leave() {
      if (room) void online.liveLeave(room);
      reset();
      d.changed();
    },
  };
}
