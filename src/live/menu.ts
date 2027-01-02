// Getting into a live match from the menu: the Live button, its panel (a public match alone or with friends, a
// private one, a code), the lobby with your friends in that same panel (lobby.ts), and the wait for a match,
// during which you can go on skiing the day's mountain.
import { LIVE } from '../config.ts';
import type { Sound } from '../audio.ts';
import * as online from '../net/online.ts';
import { keptLobby, setupLobby } from './lobby.ts';
import { LIVE_ITEMS } from '../cosmetics.ts';
import { dropMatch, lostMatch } from './back.ts';
import { esc } from './people.ts';
import { drawPieces, setRow } from './set.ts';

export interface LiveMenu {
  readonly isOpen: boolean;
  open(note?: string): void;
  close(): void;
  /** Look for a quick match. */
  wait(): void;
  /** Into a lobby by its code, in the panel. */
  enter(code: string): void;
}

export function setupLiveMenu(d: {
  hud: HTMLElement;
  sound: Sound;
  /** On the menu, with the page in view. */
  onMenu(): boolean;
  /** Not in the middle of a run: a friend's invite may show. */
  free(): boolean;
  /** Runs `go` once you have a name (asks for one if you don't). */
  withName(go: () => void): void;
  go(url: string): void;
  /** You have the supporter pack: private matches are yours to make. */
  supporter(): boolean;
  /** Show the pack. */
  pack(note: string): void;
}): LiveMenu {
  const btn = document.createElement('button');
  btn.id = 'menu-live';
  btn.type = 'button';
  btn.className = 'glass';
  btn.innerHTML = '<i></i><b>Live knockout</b><span>Race people right now</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="4"/></svg>';
  d.hud.querySelector('#menu')!.append(btn);
  const pop = document.createElement('div');
  pop.id = 'live-panel';
  pop.className = 'live-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.hidden = true;
  pop.innerHTML = `<div class="card" id="live-pick"><header><span class="eyebrow">Live · new</span><h2>Knockout</h2></header>
    <p>Retry as often as you like. When a round ends, the slowest is out and all times reset.</p>
    <div class="live-busy"></div>
    <div class="live-pick"><h3>Public match</h3><p>1st wins 500 coins${LIVE_ITEMS.length ? ', 3 globes and a skin' : ' and 3 globes'}</p>
      <div><button class="cta" data-a="quick" type="button"><span>SOLO</span></button><button class="cta" data-a="party" type="button"><span>WITH FRIENDS</span></button></div><div class="live-road"></div></div>
    <div class="live-pick" id="live-private"><h3>Private match</h3><p></p>
      <div><button class="cta soft" data-a="lobby" type="button"><span>CREATE</span></button></div></div>
    <div class="live-friends"><b>Got a code?</b><form><input maxlength="5" placeholder="Code" aria-label="Party or match code" autocomplete="off" autocapitalize="characters" /><button type="submit">Join</button></form></div>
    <div class="live-err"></div>
    <button class="popup-skip" data-a="close" type="button">Not now <small class="keys">Esc</small></button></div><div class="card" id="live-lobby" hidden></div>`;
  const chip = document.createElement('div');
  chip.id = 'live-chip';
  chip.hidden = true;
  chip.innerHTML = '<i></i><b></b><em></em><span></span><button type="button">Cancel</button><p>You can ski while you wait</p>';
  const inv = document.createElement('div'); // a friend's invite
  inv.id = 'live-invite';
  inv.setAttribute('role', 'alertdialog');
  inv.hidden = true;
  d.hud.append(pop, chip, inv);
  const pick = pop.querySelector<HTMLElement>('#live-pick')!, room = pop.querySelector<HTMLElement>('#live-lobby')!, chipBtn = chip.querySelector('button')!;
  const err = pop.querySelector('.live-err')!, busyEl = pop.querySelector('.live-busy')!;

  let waiting = false, timer = 0, token = 0;
  async function look(): Promise<void> {
    if (!d.onMenu() && pop.hidden) return;
    const n = await online.liveNow();
    if (!n) return;
    const text = n.waiting > 0 ? `${n.waiting} waiting for a match` : n.playing > 0 ? `${n.playing} racing now` : '';
    btn.querySelector('span')!.textContent = text || 'Race people right now';
    btn.classList.toggle('busy', text !== '');
    busyEl.textContent = text;
    if (n.set && !pop.hidden) {
      const row = setRow(n.set), road = pick.querySelector<HTMLElement>('.live-road')!;
      if (road.dataset.now !== `${n.set.had}/${n.set.points}`) road.innerHTML = row;
      road.dataset.now = `${n.set.had}/${n.set.points}`;
      drawPieces(road);
    }
  }
  setTimeout(() => void look(), 3000);
  setInterval(() => !document.hidden && void look(), LIVE.lookEvery * 1000);

  // Invites from friends: one at a time, the newest first.
  let invite: online.LiveInvited | null = null, invites: online.LiveInvited[] = [], heard = '';
  const done = new Set<string>(); // answered
  const key = (i: online.LiveInvited) => `${i.room} ${i.at}`;
  function showInvite(): void {
    const next = d.free() && !waiting0() ? invites.find((i) => !done.has(key(i))) ?? null : null;
    if (next?.room === invite?.room && next?.at === invite?.at && next?.in === invite?.in) return;
    invite = next;
    inv.hidden = !next;
    if (!next) return;
    inv.innerHTML = `<div><b>${esc(next.name)}</b><span>${next.party ? 'wants you in their party for a public match' : 'invites you to a private match'}${next.in > 1 ? ` · ${next.in} there` : ''}</span></div>
      <button data-a="join" type="button">Join</button><button data-a="no" type="button">Not now</button>`;
    if (heard !== key(next)) d.sound.beep(true);
    heard = key(next);
  }
  const waiting0 = () => chip.classList.contains('found') || lobby.found; // (off to a match already)
  async function askInvites(): Promise<void> {
    const r = document.hidden ? null : await online.liveInvited();
    if (r) invites = r.invites;
    showInvite();
    setTimeout(() => void askInvites(), (r && !r.friends ? LIVE.invitedIdle : LIVE.invitedEvery) * 1000);
  }
  setTimeout(() => void askInvites(), 2500);
  setInterval(showInvite, 500); // (as soon as a run is over, and gone when one starts)
  inv.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-a]')?.dataset.a, code = invite?.room;
    if (!a || !invite || !code) return;
    done.add(key(invite));
    if (a === 'no') void online.liveDecline(code);
    showInvite();
    if (a === 'join') enter(code);
  });

  // Dropped out of a match that's still going: the way back in, as long as your place is kept.
  const back = document.createElement('div');
  back.id = 'live-back';
  back.className = 'live-back';
  back.setAttribute('role', 'alertdialog');
  back.hidden = true;
  back.innerHTML = '<div><b>Your match is still on</b><span></span></div><button data-a="join" type="button">Reconnect</button><button data-a="no" type="button">Leave</button>';
  d.hud.append(back);
  let going = false;
  function showBack(): void {
    const m = going || waiting || waiting0() || !d.free() ? null : lostMatch();
    back.hidden = !m && !going;
    if (m) back.querySelector('span')!.textContent = `Your place is kept for ${Math.ceil(m.left)} s`;
    if (m) inv.hidden = true; // (the match first)
    else if (invite) inv.hidden = false;
  }
  setInterval(showBack, 500);
  back.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-a]'), m = lostMatch();
    if (!b || going) return;
    if (m && b.dataset.a === 'join') {
      going = true;
      b.disabled = true;
      b.textContent = 'Joining…';
      return d.go(`/?live=${m.room}`);
    }
    if (m) {
      dropMatch(m.room);
      void online.liveLeave(m.room);
    }
    showBack();
  });

  function open(note = ''): void {
    err.textContent = note;
    const own = d.supporter(), priv = pop.querySelector('#live-private')!;
    priv.querySelector('p')!.textContent = own ? `Up to ${LIVE.maxPrivate} friends on a mountain you pick. No prizes`
      : `Up to ${LIVE.maxPrivate} friends on a mountain you pick. Hosting requires the supporter pack, friends join free`;
    priv.querySelector('button span')!.textContent = own ? 'CREATE' : 'SEE THE PACK';
    pop.hidden = false;
    draw();
    void look();
  }
  function close(): void {
    pop.hidden = true;
    draw();
  }

  // With friends: the lobby takes the panel over; closed, the pill at the bottom keeps it.
  const lobby = setupLobby({
    card: room, sound: d.sound, go: d.go,
    changed: (lost) => {
      if (lost) open(ERR[lost] ?? OFFLINE);
      else draw();
    },
  });
  function draw(): void {
    const inOne = lobby.room !== null;
    pick.hidden = inOne;
    room.hidden = !inOne;
    if (waiting || (waiting0() && !inOne)) return; // (looking on your own has the pill)
    chip.hidden = !inOne || !pop.hidden;
    chip.classList.toggle('found', lobby.found);
    if (!inOne) return;
    say(...lobby.status);
    chipBtn.textContent = 'Open';
  }
  let entering = false;
  function enter(code: string, quiet = false): void {
    if (entering) return;
    const go = async (): Promise<void> => {
      entering = true;
      if (waiting) stop();
      const wrong = await lobby.enter(code);
      entering = false;
      if (!wrong) return quiet ? draw() : open();
      if (!quiet) open(ERR[wrong] ?? OFFLINE);
    };
    if (quiet) void go();
    else d.withName(() => void go());
  }
  async function create(party: boolean, b: HTMLButtonElement): Promise<void> {
    b.disabled = true;
    const r = await online.liveCreate(party);
    b.disabled = false;
    if (r?.room) enter(r.room);
    else if (r?.error === 'supporter') pack();
    else open(ERR[r?.error ?? ''] ?? OFFLINE);
  }
  function pack(): void {
    close();
    d.pack('Hosting private matches comes with the pack. Your friends join free.');
  }
  const kept = new URLSearchParams(location.search).has('live') ? null : keptLobby(); // (from before this page loaded)
  if (kept) setTimeout(() => lobby.room === null && enter(kept, true), 1500);

  const say = (b: string, s: string) => {
    chip.querySelector('b')!.textContent = b;
    chip.querySelector('span')!.textContent = s;
    chip.classList.toggle('seeking', waiting || lobby.seeking); // (on the menu it says you can ski meanwhile)
  };
  // How long you've been waiting.
  let since = 0;
  const waited = chip.querySelector('em')!;
  function tick(): void {
    const s = Math.floor((performance.now() - since) / 1000);
    waited.textContent = waiting ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
  }
  setInterval(() => !chip.hidden && tick(), 250);
  function wait(): void {
    d.withName(() => {
      close();
      if (waiting) return;
      waiting = true;
      since = performance.now();
      tick();
      const mine = ++token;
      chip.hidden = false;
      chip.classList.remove('found');
      chipBtn.textContent = 'Cancel';
      say('Finding a match', 'Joining the queue');
      const ask = async (): Promise<void> => {
        const r = await online.liveWait();
        if (mine !== token) return;
        if (r?.room) {
          waiting = false;
          tick();
          chip.classList.add('found');
          say('Match found!', r.late ? `Joining in round ${r.late}` : 'Off you go');
          d.sound.beep(true);
          return void setTimeout(() => d.go(`/?live=${r.room}`), LIVE.foundWait * 1000);
        }
        if (r?.busy) say('All matches are full', "You're in line");
        else if (r?.waiting) say('Finding a match', `${r.waiting} in queue`);
        else if (!r) say('Finding a match', "Can't reach the server");
        timer = window.setTimeout(() => void ask(), LIVE.waitEvery * 1000);
      };
      void ask();
    });
  }
  function stop(): void {
    token++;
    waiting = false;
    clearTimeout(timer);
    chip.hidden = true;
    void online.liveUnwait();
  }

  const OFFLINE = "Couldn't reach the server.";
  const ERR: Record<string, string> = { gone: "That match doesn't exist any more.", started: 'That match has started already.', full: 'That one is full already.', limit: 'Too many made: try again in a while.' };
  btn.addEventListener('click', () => open());
  chipBtn.addEventListener('click', () => (lobby.room ? open() : stop()));
  pop.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-a]'), a = b?.dataset.a;
    if (a === 'close' || a === 'hide' || e.target === pop) close();
    else if (a === 'quick') wait();
    else if (a === 'lobby' && !d.supporter()) pack();
    else if (a === 'party' || a === 'lobby') d.withName(() => void create(a === 'party', b!));
    else if (a === 'leave' && !lobby.found) lobby.leave();
  });
  pop.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = pop.querySelector('input')!.value.trim().toUpperCase();
    if (/^[A-Z0-9]{5}$/.test(code)) enter(code);
    else err.textContent = 'A code is 5 letters and numbers.';
  });

  return { get isOpen() { return !pop.hidden; }, open: (n) => open(ERR[n ?? ''] ?? n), close, wait, enter: (c) => enter(c) };
}
