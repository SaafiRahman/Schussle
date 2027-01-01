// A live match (/?live=CODE), from when it's set to start: the list of who's in and their best times, the clock of the round,
// the last chance and the reset at its end, and the results. The server (supabase/live.sql) decides all of it; this checks in once a second and shows it.
import { COUNTDOWN, LIVE, UI } from '../config.ts';
import type { Sound } from '../audio.ts';
import * as online from '../net/online.ts';
import { closeMatch, dropMatch, keepMatch } from './back.ts';
import type { LivePlayer, LiveState } from '../net/online.ts';
import { report, reported, setupChat } from './chat.ts';
import { botMark, css, esc, friendBtn, who } from './people.ts';
import { drawPieces, pieceCard, setRow } from './set.ts';
import { colourOf, type LiveSkiers } from './skiers.ts';
import { titleTag } from '../titleTag.ts';
import { TITLES, type Title } from '../titles.ts';
import { setupWatch } from './watch.ts';
import { setupWire } from './wire.ts';

const fmt = (t: number) => t.toFixed(UI.timeDecimals);
const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export interface MatchDeps {
  room: string;
  mountain: string;
  hud: HTMLElement;
  sound: Sound;
  skiers: LiveSkiers;
  /** Your try so far, run-length encoded; empty before you set off. */
  inputs(): number[];
  /** How long it is, and what was pressed in its last tick. */
  ticks(): number;
  mask(): number;
  gates(): number;
  loadout(): unknown;
  /** Whether they want the chat (Settings). */
  chat: boolean;
  /** The 3-2-1 ends at this moment (performance.now() time). */
  countdown(at: number): void;
  /** Back to the start, whatever you were doing. */
  restart(): void;
  /** Forget your best: times start again. */
  wipe(): void;
  /** This many are out. */
  souls(n: number): void;
  go(url: string): void;
  /** The match is over and you were in it: the titles it gave you. */
  ended(): Promise<string[]>;
}

/** A run over the line. gate: the one you missed, if voided. last: your run before it; best: your best of this round. */
export interface Finished {
  time: number;
  voided: boolean;
  slow: boolean; // the game ran in slow motion (clockGuard.ts): it doesn't count
  gate: number;
  splits: number[];
  last: { time: number; splits: number[] } | null;
  best: { time: number } | null;
}

export interface Match {
  /** Whether you can ski yet. */
  readonly locked: boolean;
  /** A card covers the slope: keys aren't for the game. */
  readonly cardOpen: boolean;
  /** Whose slot the camera follows instead of you (null: you). */
  readonly watching: number | null;
  /** It's over: the winner and their emote, to stand beside the results. slot null: you. */
  readonly winner: { slot: number | null; emote: string | null } | null;
  newTry(): void;
  /** Over the line. inputs: run-length encoded. */
  finished(inputs: number[], run: Finished): void;
  frame(): void;
  leave(): void;
  closeCard(): void;
  setChat(on: boolean): void;
}

export function setupMatch(d: MatchDeps): Match {
  const race = d.hud.querySelector('#race')!;
  const board = document.createElement('ol');
  board.id = 'live-board';
  const clock = document.createElement('div');
  clock.id = 'live-clock';
  clock.innerHTML = '<div class="lc-top"><span></span><b></b></div><div class="lc-pips"></div><div class="lc-bar"><i></i></div><div class="lc-me"></div>';
  const news = document.createElement('div');
  news.id = 'live-news';
  news.hidden = true;
  const last = document.createElement('div'); // the last chance: 3 more seconds to finish a run
  last.id = 'live-last';
  last.setAttribute('role', 'status');
  last.innerHTML = '<b></b><div><h3>Last chance</h3><p></p></div>';
  last.hidden = true;
  const reset = document.createElement('div'); // between two rounds: who's out
  reset.id = 'live-reset';
  reset.setAttribute('role', 'status');
  reset.hidden = true;
  const sweep = document.createElement('div'); // covers the screen while everyone's put back
  sweep.id = 'live-sweep';
  sweep.innerHTML = '<i></i><i></i><i></i>';
  sweep.hidden = true;
  const done = document.createElement('div'); // how your run went, until you're back at the start
  done.id = 'live-done';
  done.setAttribute('role', 'status');
  done.hidden = true;
  race.append(board, clock, news, done, last, reset, sweep);
  const lost = document.createElement('div'); // no connection: how long your place is kept, and a button to try now
  lost.id = 'live-lost';
  lost.className = 'live-back';
  lost.setAttribute('role', 'alert');
  lost.hidden = true;
  lost.innerHTML = '<div><b>Connection lost</b><span></span></div><button data-a="join" type="button">Reconnect</button>';
  d.hud.append(lost);
  const pop = document.createElement('div');
  pop.id = 'live-card';
  pop.className = 'live-pop';
  pop.setAttribute('role', 'dialog');
  pop.innerHTML = '<div id="live-stage"></div><div class="card"></div>';
  d.hud.append(pop);
  const card = pop.lastElementChild as HTMLElement;
  const chat = setupChat(d.hud, d.room, d.chat, () => void sync());
  const wire = setupWire(d.room, (m) => d.skiers.hear(m));
  const watch = setupWatch(race, () => pop.hidden === true);
  d.hud.dataset.live = '';

  let st: LiveState | null = null;
  let offset = 0; // server clock − ours (s)
  let bestTrip = Infinity; // … from the quickest answer so far
  let run = 0;
  let setOff: number | null = null; // when this try did, ms after the start of the match
  let busy = false;
  let asked = 0; // questions to the server so far
  let heardAt = performance.now(), misses = 0; // its last answer, and the questions since that got none
  let again = false;
  let told = -1; // the round whose 3-2-1 is set …
  let toldAt = 0; // … for a match starting then (put off if too few people are left)
  let ended = -1; // the round you've been stopped for …
  let stood = -1; // … and put back at the start
  let ticked = -1; // the last chance's number on screen
  let old: { times: Map<number, number>; until: number } | null = null; // the wiped times, still shown for a moment
  let seenDone = 0;
  let shown: 'lobby' | 'out' | 'over' | 'gone' | null = null; // the card on screen
  let html = '';
  let leaving = false;
  let beeped = -1;
  let myBest: number | null = null; // at once, before the server has checked it
  const clockNow = () => performance.now() / 1000 + offset;
  let winner: Match['winner'] = null;
  const me = () => st?.players.find((p) => p.me);
  const started = () => st !== null && st.starts !== null && clockNow() >= st.starts;
  /** When round n (0 = the first) starts, and when its time is up, on the server's clock. */
  const startOf = (n: number) => (st?.starts == null ? Infinity : n === 0 ? st.starts : st.cuts![n - 1] + st.rest);
  const cutAt = (n: number) => st?.cuts?.[n] ?? Infinity;
  /** The rounds are yours to follow: you're still in, or watching (not when you're out and skiing on). */
  const following = () => me()?.place === undefined || watch.slot !== null;
  /** Between two rounds, for those. */
  const resting = () => st !== null && st.ended === null && following() && (clockNow() >= cutAt(st.done) + st.grace || clockNow() < startOf(st.done));
  const bestOf = (p: LivePlayer) => (p.me && myBest !== null ? Math.min(myBest, p.best ?? Infinity) : p.best ?? null);
  /** Still in, the safest first. */
  const alive = () => (st?.players ?? []).filter((p) => p.place === undefined).sort((a, b) => (bestOf(a) ?? 1e9) - (bestOf(b) ?? 1e9));

  /** When this try set off (null: it hasn't). */
  function whenOff(): number | null {
    const ticks = d.ticks();
    if (ticks === 0) setOff = null;
    else if (setOff === null && st?.starts != null) setOff = Math.round((clockNow() - ticks / 60 - st.starts) * 1000);
    return setOff;
  }
  async function sync(): Promise<void> {
    if (busy) return void (again = true);
    busy = true;
    const mine = ++asked;
    const inputs = d.inputs(), t0 = performance.now();
    whenOff();
    const r = await Promise.race([online.liveSync(d.room, run, inputs, d.gates(), d.skiers.have(), st ? null : d.loadout(), setOff, chat.since),
      new Promise<null>((ok) => setTimeout(() => ok(null), LIVE.syncSlow * 1000))]); // (one that hangs mustn't hold up the rest)
    if (mine !== asked || stopped) return; // (you pressed Reconnect meanwhile, or left)
    const trip = performance.now() - t0;
    busy = false;
    if (r) {
      heardAt = performance.now();
      misses = 0;
    } else misses++;
    if (r && 'error' in r) {
      dropMatch(d.room);
      st = null;
      shown = 'gone';
      show(`<header><span class="eyebrow">Live</span><h2>This match is over</h2></header><p>It ended, or you left it.</p><button class="cta" data-a="menu" type="button"><span>MENU</span></button>`);
      stop();
      return;
    }
    if (r) {
      if (trip < bestTrip * 1.5) {
        bestTrip = Math.min(bestTrip, trip);
        offset = r.now + trip / 2000 - performance.now() / 1000;
      }
      const inIt = r.ended === null && r.players.some((p) => p.me && p.place === undefined);
      if (inIt) keepMatch(d.room);
      else dropMatch(d.room);
      chat.take(r.chat);
      take(r);
    }
    if (again) {
      again = false;
      void sync();
    }
  }
  /** Ask right now, whatever is still on its way. */
  function reconnect(): void {
    if (stopped) return;
    asked++;
    busy = again = false;
    clearTimeout(timer);
    beat();
  }
  lost.querySelector('button')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.blur(); // (space is for skiing)
    b.disabled = true;
    b.textContent = 'Trying…';
    const n = misses;
    reconnect();
    for (let i = 0; i < LIVE.syncSlow * 10 + 5 && misses === n; i++) await new Promise((ok) => setTimeout(ok, 100)); // until it's answered, or failed
    b.disabled = false;
    b.textContent = 'Reconnect';
  });
  window.addEventListener('online', reconnect);
  window.addEventListener('pagehide', () => closeMatch(d.room));
  /** No answers for a while: say so, and how long your place is kept. */
  function showLost(): void {
    const quiet = (performance.now() - heardAt) / 1000, off = !stopped && misses > 0 && quiet > LIVE.lostAfter && st !== null && st.ended === null;
    if (lost.hidden === off) lost.hidden = !off;
    if (!off) return;
    const left = Math.ceil(LIVE.keepPlace - quiet), playing = me() !== undefined && me()!.place === undefined;
    put(lost.querySelector('span')!, !playing ? 'Trying to get back' : left > 0 ? `Your place is kept for ${left} s` : 'You may be out by now');
  }
  let timer = 0, stopped = false;
  function beat(): void {
    if (stopped) return;
    void sync();
    // More often just after a start, so everyone leaves the line as they really do; then less and less, as they're shown later.
    const since = st ? clockNow() - startOf(st.done) : -1;
    timer = window.setTimeout(beat, (since > -0.3 ? Math.min(LIVE.every, Math.max(LIVE.launchEvery, (LIVE.slower * (since - 1) - 0.45) / 2)) : LIVE.every) * 1000);
  }
  function stop(): void {
    stopped = true;
    lost.hidden = true;
    window.removeEventListener('online', reconnect);
    clearTimeout(timer);
    wire.close();
  }
  setTimeout(beat); // (once the rest of the game is set up)

  function take(r: LiveState): void {
    const before = st;
    st = r;
    if (r.done > 0 && stood < r.done - 1 && r.ended === null) backToStart(r.done - 1); // (the game was in the background)
    if (r.starts !== null && (told !== r.done || Math.abs(r.starts - toldAt) > 1) && r.ended === null) {
      told = r.done;
      toldAt = r.starts;
      const at = (startOf(r.done) - offset) * 1000;
      d.skiers.line(startOf(r.done) - r.starts);
      d.skiers.go(at);
      if (following()) d.countdown(at + (me()?.place === undefined && me() ? 0 : LIVE.watchBehind * 1000)); // (whoever you watch is shown late)
      if (startOf(r.done) > clockNow()) setTimeout(() => void sync(), at - performance.now() + 200); // your start, quickly
    }
    d.skiers.update(r.players);
    d.souls(r.players.filter((p) => p.place !== undefined && p.place > 1).length);
    if (before === null && r.ended === null && r.starts !== null && r.now > r.starts) { // you came in while it was running
      reset.hidden = true;
      pop.hidden = true; // (nothing to say: no card, or it would block the slope)
      if (me()?.came && me()!.came === r.done) say("You're in!", `Round ${r.done + 1} of ${r.cuts?.length ?? 0} · set a time before it ends`);
    } else if (before && r.ended === null) {
      const late = r.players.filter((p) => p.came && !p.me && p.place === undefined && !before.players.some((q) => q.i === p.i));
      if (late.length) say(late.map((p) => esc(p.name)).join(' and '), 'joined the match');
    }
    if (r.done > seenDone) {
      const first = before === null; // (you came back in the middle of it)
      seenDone = r.done;
      const was = new Map((before?.players ?? []).map((p) => [p.i, p]));
      const out = r.players.filter((p) => p.why === 'cut' && p.place !== undefined && was.get(p.i)?.place === undefined);
      const mineOut = out.some((p) => p.me);
      if (!first && r.ended === null) {
        old = { times: new Map([...was.values()].map((p) => [p.i, bestOf(p) ?? 0])), until: performance.now() + LIVE.oldTimes * 1000 };
        if (mineOut || !following()) reset.hidden = true;
        else reveal(out);
      }
      myBest = null;
    }
    if (r.watch && watch.slot === null) watch.start();
    cards();
  }
  function cards(): void {
    if (!st) return;
    const mine = me();
    if (st.ended !== null) over();
    else if (mine?.place !== undefined) out(mine);
    else if (!started()) lobby();
  }

  /** The last chance is over: the screen is swept, and under it you're put back at the start. */
  function stopRound(): void {
    ended = st!.done;
    last.hidden = true;
    play(sweep);
    d.sound.shortcut();
    setTimeout(() => (sweep.hidden = true), 1100);
    setTimeout(() => void sync(), (st!.check + 0.1) * 1000); // who's out, as soon as it's known
  }
  function backToStart(round: number): void {
    ended = stood = round;
    last.hidden = true;
    d.skiers.line(st!.cuts![round] + st!.rest - st!.starts!);
    if (!following()) return; // (you're out: ski on)
    d.restart();
    d.wipe();
    reset.className = 'wait';
    reset.innerHTML = `<p>Round ${round + 1} is over</p><h3>Who's out?</h3><div class="lr-dots"><i></i><i></i><i></i></div>`;
    play(reset);
  }
  /** Who's out, until the 3-2-1. */
  function reveal(out: LivePlayer[]): void {
    const left = alive(), final = left.length === 2;
    const names = out.map((p) => `<div class="lr-out" style="--c:${css(colourOf(p.i))}"><b>${esc(p.name)}</b>${botMark(p)}<mark>Out</mark></div>`).join('');
    const versus = left.sort((a, b) => Number(b.me ?? 0) - Number(a.me ?? 0)).map((p) => (p.me ? 'You' : esc(p.name))).join(' vs ');
    reset.className = `${final ? 'final' : ''}${out.length > 1 ? ' many' : ''}`;
    reset.innerHTML = names
      + (final ? `<h3>Final round</h3><p>${versus} · all times reset</p>` : `<h3>All times reset</h3><p>Round ${st!.done + 1} · ${left.length} left · set a new time</p>`);
    play(reset);
    d.sound.crack(2);
  }
  /** Shows it, with its entrance from the beginning. */
  function play(el: HTMLElement): void {
    el.hidden = true;
    void el.offsetWidth;
    el.hidden = false;
  }

  const diff = (by: number) => `<b class="${by <= 0 ? 'good' : 'bad'}">${by <= 0 ? '−' : '+'}${fmt(Math.abs(by))}</b>`;
  /** How the run went. was, is: your place before and after it (0: it doesn't count for one). */
  function showDone(f: Finished, was: number, is: number, of: number): void {
    const off = f.voided || f.slow, better = !off && (!f.best || f.time < f.best.time);
    const head = f.slow ? 'Your clock ran slow' : f.voided ? `Missed gate ${f.gate}` : !f.last ? 'First run' : better ? (f.best ? 'New best' : 'First time this round') : 'Finish';
    const rows = off ? [] : [...f.splits.map((t, i) => ({ name: `Split ${i + 1}`, t, ref: f.last?.splits[i] })), { name: 'Finish', t: f.time, ref: f.last?.time }];
    const by = f.last ? f.time - f.last.time : 0;
    done.className = off ? 'void' : better ? 'best' : '';
    done.innerHTML = `<h3>${head}</h3>`
      + (off ? "<p>This run doesn't count</p>"
        : (f.last ? `<p class="ld-last"><b class="${by <= 0 ? 'good' : 'bad'}">${fmt(Math.abs(by))}</b> ${by <= 0 ? 'faster' : 'slower'} than your last run</p>` : '')
          + (f.best && f.best.time !== f.last?.time ? `<p>${diff(f.time - f.best.time)} on your best this round</p>` : '')
          + `<ul${f.last ? '' : ' class="first"'}>${rows.map((r) => `<li><span>${r.name}</span><em>${fmt(r.t)}</em>${r.ref !== undefined ? diff(r.t - r.ref) : ''}</li>`).join('')}</ul>`
          + (is > 0 ? `<p class="ld-place">${nth(is)} of ${of}${was > is ? `, up from ${nth(was)}` : ''}</p>` : ''));
    play(done);
  }

  let newsOff = 0;
  function say(text: string, sub: string): void {
    news.innerHTML = `<span>${text}</span><em>${sub}</em>`;
    news.hidden = true;
    void news.offsetWidth;
    news.hidden = false;
    clearTimeout(newsOff);
    newsOff = window.setTimeout(() => (news.hidden = true), LIVE.newsTime * 1000);
  }

  let drew: string | null = null;
  function show(h: string): void {
    pop.hidden = false;
    if (h === html) return;
    card.classList.toggle('still', drew === shown); // (the same card with a small change: no entrance again)
    drew = shown;
    card.innerHTML = html = h;
    drawPieces(card);
  }
  function closeCard(): void {
    pop.hidden = true;
    if (shown === 'out' && st?.ended === null) watch.start(); // (Esc: the same as Watch)
  }

  /** Before the first start: who's in, while everyone loads the mountain. (Parties and private lobbies: lobby.ts, on the menu.) */
  function lobby(): void {
    if (!st || st.starts === null) return;
    shown = 'lobby';
    const seats = st.players.map((p) => `<li>${who(p)}${p.me ? '<em>you</em>' : friendBtn(p)}</li>`).join('');
    show(`<header><span class="eyebrow">${st.quick ? 'Match found' : 'Private match'}</span><h2>${esc(d.mountain)}</h2></header>
      <p>Retry as often as you like. When a round ends ${st.players.length > LIVE.max ? 'the slowest two are out (one at a time from the last 6)' : 'the slowest is out'}, and so is anyone without a time. <b>All times reset</b> and everyone starts again. Last one left wins.</p>
      <ul class="live-seats${st.players.length > LIVE.max ? ' many' : ''}">${seats}</ul><div class="live-in">${st.need ? `Waiting for ${st.need} more player${st.need > 1 ? 's' : ''}` : 'Starts in <b></b>'}</div><button class="popup-skip" data-a="menu" type="button">Leave</button>`);
  }

  const prize = (p: LivePlayer) => (p.coins ? `<div class="live-prize"><i class="coin" aria-hidden="true"></i>+${p.coins}${p.globes ? `<span>and ${p.globes === 1 ? 'a free snow globe' : `${p.globes} free snow globes`}</span>` : ''}</div>` : '');
  function out(p: LivePlayer): void {
    if (shown === 'out') return;
    shown = 'out';
    d.sound.missed();
    show(`<header class="lost"><span class="eyebrow">${p.why === 'left' ? 'Lost connection' : 'Knocked out'}</span><h2>${nth(p.place!)} of ${st!.players.length}</h2><mark>Out</mark></header>
      <p>${bestOf(p) === null ? 'You need a finished run, with every gate, in every round.' : `Your best this round was ${fmt(bestOf(p)!)}.`} ${st!.quick ? 'Your prizes come when the match ends.' : ''}</p>
      ${st!.quick ? `<button class="cta" data-a="again" type="button"><span>${st!.party ? 'BACK TO YOUR PARTY' : 'NEW MATCH'}</span></button>` : '<button class="cta" data-a="stay" type="button"><span>WATCH THE REST</span></button>'}
      <div class="live-foot-row">${st!.quick ? '<button class="popup-skip" data-a="stay" type="button">Watch the rest</button>' : ''}<button class="popup-skip" data-a="ski" type="button">Keep skiing</button><button class="popup-skip" data-a="menu" type="button">Leave</button></div>`);
  }
  /** Why the prizes were smaller, or none at all. */
  const WHY = {
    half: `Half prizes: less than ${LIVE.min} real players finished a run (brand new ones don't count yet)`,
    party: 'Half prizes: only your party was playing',
    new: `Matches with less than ${LIVE.min} real players give prizes from your second day`,
  };
  const whyPrize = (p: LivePlayer) => {
    const text = !st!.quick ? "Private matches don't give prizes" : p.top === undefined ? 'Finish a run to get prizes' : p.prize ? WHY[p.prize] : '';
    return text ? `<p class="live-foot live-why">${text}</p>` : '';
  };
  let earned: Title[] = []; // titles from this match
  function over(): void {
    if (!st) return;
    const first = shown !== 'over', mine = me();
    shown = 'over';
    watch.stop();
    reset.hidden = true;
    pop.classList.add('results');
    const champ = st.players.find((p) => p.place === 1);
    winner = champ ? { slot: champ.me ? null : champ.i, emote: st.emote } : null;
    if (first) d.restart(); // (everyone at the start again: the winner stands there, beside the card)
    const won = mine?.place === 1;
    if (first) won ? d.sound.medal('gold') : d.sound.finish(false);
    if (first && mine) void d.ended().then((ids) => {
      earned = TITLES.filter((t) => ids.includes(t.id));
      if (!earned.length || shown !== 'over') return;
      over(); // (again, with them on the card)
      d.sound.medal('silver');
    });
    const rows = [...st.players].sort((a, b) => (a.place ?? 99) - (b.place ?? 99))
      .map((p) => `<li class="${p.me ? 'me' : ''}${p.place === 1 ? ' first' : ''}"><u>${p.place ?? ''}</u>${who(p)}${p.talked ? `<button class="live-report${reported.has(p.name) ? ' done' : ''}" data-a="report" data-name="${esc(p.name)}" type="button" title="Report their messages" aria-label="Report what ${esc(p.name)} said in the chat"${reported.has(p.name) ? ' disabled>Reported' : '>!'}</button>` : ''}${friendBtn(p)}<em>${p.top !== undefined ? fmt(p.top) : '–'}</em></li>`).join('');
    show(`<header class="${won ? 'won' : ''}"><span class="eyebrow">${esc(d.mountain)}</span><h2>${won ? 'You win!' : `${esc(st.players.find((p) => p.place === 1)?.name ?? 'Nobody')} wins`}</h2></header>
      ${mine ? prize(mine) + whyPrize(mine) : ''}${mine?.share && mine.coins ? `<p class="live-foot">You joined late, so prizes are for ${mine.share[0]} of ${mine.share[1]} rounds</p>` : ''}${mine?.piece ? pieceCard(mine.piece) : ''}${earned.length ? `<div class="live-titles">${earned.map((t) => `<p><span>New title</span>${titleTag(t)}${t.coins ? `<b>+${t.coins}<i class="coin" aria-hidden="true"></i></b>` : ''}</p>`).join('')}</div>` : ''}<ul class="live-seats final${st.players.length > 8 ? ' many' : ''}">${rows}</ul><p class="live-foot">Everyone's best time of the match</p>${st.set ? setRow(st.set, mine?.points ?? 0) : ''}
      <button class="cta" data-a="again" type="button"><span>${st.party ? 'BACK TO YOUR PARTY' : st.quick ? 'NEW MATCH' : st.next ? 'JOIN THE REMATCH' : 'REMATCH'}</span></button>
      <div class="live-err"></div><button class="popup-skip" data-a="menu" type="button">Menu</button>`);
  }

  card.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-a]');
    if (!b) return;
    switch (b.dataset.a) {
      case 'menu': return leave();
      case 'report': {
        if (!b.classList.contains('armed')) { // (ask first)
          b.classList.add('armed');
          b.textContent = 'Report chat?';
          setTimeout(() => b.classList.contains('armed') && !b.disabled && (b.classList.remove('armed'), (b.textContent = '!')), 4000);
          return;
        }
        b.disabled = true;
        const text = await report(d.room, b.dataset.name!);
        b.textContent = reported.has(b.dataset.name!) ? 'Reported' : '!';
        b.classList.remove('armed');
        b.classList.toggle('done', (b.disabled = reported.has(b.dataset.name!)));
        card.querySelector('.live-err')!.textContent = text;
        return;
      }
      case 'friend': {
        b.disabled = true;
        const r = await online.addFriend(b.dataset.name!);
        if (r === 'sent' || r === 'friends') return void sync(); // (the list says so)
        b.textContent = r === 'limit' ? 'Too many' : r === 'gone' ? 'Not found' : 'Try again';
        b.disabled = r === 'limit' || r === 'gone';
        return;
      }
      case 'stay': return closeCard();
      case 'ski':
        pop.hidden = true;
        d.restart();
        return;
      case 'again': {
        if (st?.party) return d.go(`/?live=${st.party}`);
        if (st?.quick) return d.go('/?live');
        b.disabled = true;
        const r = await online.liveRematch(d.room);
        if (r?.room) return d.go(`/?live=${r.room}`);
        b.disabled = false;
        card.querySelector('.live-err')!.textContent = r?.error === 'supporter' ? 'The host has left. Only a supporter can host the next one.' : "Couldn't start a rematch. Try again.";
      }
    }
  });

  function leave(): void {
    if (leaving) return;
    leaving = true;
    dropMatch(d.room);
    stop();
    void Promise.race([online.liveLeave(d.room), new Promise((ok) => setTimeout(ok, 800))]).then(() => d.go('/'));
  }

  const top = clock.querySelector('.lc-top')!, label = top.querySelector('span')!, left = top.querySelector('b')!, mineEl = clock.querySelector('.lc-me') as HTMLElement, barEl = clock.querySelector('.lc-bar i') as HTMLElement, pipsEl = clock.querySelector('.lc-pips')!;
  let pipsHtml = '';
  const put = (el: Element, t: string) => {
    if (el.textContent !== t) el.textContent = t;
  };
  function frame(): void {
    showLost();
    if (!st) return;
    const now = clockNow(), you = me();
    if (you && you.place === undefined && st.ended === null && started()) wire.you(you.i, run, d.ticks(), d.mask(), whenOff, d.inputs);
    watch.frame(alive(), watch.slot === null ? null : d.skiers.timeOf(watch.slot));
    d.hud.toggleAttribute('data-watching', watch.slot !== null);
    if (st.starts !== null && now < st.starts) {
      const s = st.starts - now, el = card.querySelector('.live-in b');
      if (el) put(el, `${Math.ceil(s)}`);
      if (s < LIVE.lobbyOff && shown === 'lobby') {
        pop.hidden = true;
        shown = null;
      }
    }
    const on = started();
    clock.hidden = board.hidden = !on || now < st.starts! + LIVE.boardAfter; // (not over the GO!)
    if (!on) return;
    const inIt = st.ended === null && following(), up = now - cutAt(st.done); // seconds since the round's time was up
    if (st.ended === null && ended < st.done && up >= st.grace) {
      if (inIt) stopRound();
      else backToStart(st.done);
    }
    if (st.ended === null && stood < ended && up >= st.grace + LIVE.sweep) backToStart(ended);
    const n = inIt && up >= 0 && up < st.grace ? Math.ceil(st.grace - up) : 0; // the last chance: 3, 2, 1
    last.hidden = n === 0;
    if (n > 0 && n !== ticked) {
      const b = last.firstElementChild as HTMLElement;
      b.textContent = `${n}`;
      b.getAnimations().forEach((a) => (a.cancel(), a.play()));
      if (ticked <= 0) put(last.querySelector('p')!, watch.slot !== null ? 'Runs on the way still count' : d.inputs().length > 0 ? 'Finish your run! It still counts' : "Time's up: everyone starts again");
      d.sound.beep(false);
      d.sound.heartbeat(1);
    }
    ticked = n;
    d.hud.toggleAttribute('data-live-wait', resting());
    if (!reset.hidden && (!inIt || (up < 0 && now > startOf(st.done) - 3 * COUNTDOWN.step - LIVE.revealOff))) reset.hidden = true; // (the 3-2-1 takes over)
    if (shown === 'lobby') {
      pop.hidden = true;
      shown = null;
    }
    const list = alive(), mine = me(), cut = st.cuts?.[st.done];
    // The clock of the round.
    const s = cut !== undefined ? cut - now : NaN, wait = startOf(st.done) - now, total = Math.min(st.cuts?.length ?? 0, st.done + list.length - 1), over = st.ended !== null;
    const racing = st.ended === null && mine?.place === undefined;
    put(label, over ? 'Match over' : !(s > 0) ? "Time's up" : list.length === 2 || st.done === total - 1 ? 'Final round' : `Round ${st.done + 1}`);
    put(left, over ? '' : !(s > 0) ? '0:00' : mmss(Math.ceil(wait > 0 ? cut! - startOf(st.done) : s)));
    const share = over || !(s > 0) ? 0 : Math.min(1, s / (cut! - startOf(st.done))), size = `scaleX(${share.toFixed(3)})`;
    if (barEl.style.transform !== size) barEl.style.transform = size;
    const dots = Array.from({ length: total }, (_, i) => `<i class="${i < st!.done ? 'done' : i === st!.done && !over ? 'on' : ''}"></i>`).join('');
    if (dots !== pipsHtml) pipsEl.innerHTML = pipsHtml = dots;
    const hurry = !over && s <= LIVE.hurry && s > -st.grace;
    clock.classList.toggle('hurry', hurry);
    if (hurry && racing && s > 0 && Math.ceil(s) !== beeped && s <= 5) {
      beeped = Math.ceil(s);
      d.sound.heartbeat(0.6);
    }
    // Where you stand.
    // The last one on the list would be out now (once anyone has a time).
    const two = st.players.length > LIVE.max && list.length > LIVE.pairs; // two are out this round
    const danger = list.length > 1 && st.ended === null && list.some((p) => bestOf(p) !== null) ? list[list.length - 1] : null;
    let text = '', cls = '';
    if (racing && resting()) text = '';
    else if (racing && mine && list.length > 1) {
      const mineT = bestOf(mine);
      const atRisk = danger !== null && (danger === mine || (two && list[list.length - 2] === mine) || bestOf(mine) === null);
      if (atRisk) {
        const beat = bestOf(list[list.length - (two ? 3 : 2)]);
        cls = 'bad';
        text = beat !== null && mineT !== null ? `You'd be out: beat ${fmt(beat)}` : "You'd be out: set a time";
      } else if (mineT === null) {
        cls = 'bad';
        text = 'Set a time';
      } else {
        const theirs = bestOf(list[list.length - (two ? 2 : 1)]);
        cls = 'good';
        text = theirs === null ? 'Safe for now' : `Safe by ${fmt(theirs - mineT)}`;
      }
    } else if (watch.slot !== null) text = `${list.length} left`;
    else if (st.ended === null && mine?.place !== undefined) text = "You're out: these runs don't count";
    put(mineEl, text);
    mineEl.className = `lc-me ${cls}`;
    // The list.
    if (old && performance.now() > old.until) old = null;
    const wipedTime = (p: LivePlayer) => (old?.times.get(p.i) ? `<s>${fmt(old.times.get(p.i)!)}</s>` : '–');
    board.classList.toggle('many', st.players.length > 8);
    drawBoard(list.map((p, i) => ({ p, n: i + 1, cls: `${p.me ? 'me' : ''}${p === danger || (danger && ((two && i === list.length - 2) || bestOf(p) === null)) ? ' last' : ''}`, time: bestOf(p) !== null ? fmt(bestOf(p)!) : wipedTime(p) }))
      .concat(st.players.filter((p) => p.place !== undefined).sort((a, b) => a.place! - b.place!)
        .map((p) => ({ p, n: p.place!, cls: `${p.place === 1 ? '' : 'gone'}${p.me ? ' me' : ''}`, time: p.best !== undefined ? fmt(p.best) : '–' }))));
  }
  /** The list: rows slide to their new place, and light up for a new time. */
  const rowOf = new Map<number, { el: HTMLLIElement; html: string; time: string }>();
  let listKey = '';
  function drawBoard(rows: { p: LivePlayer; n: number; cls: string; time: string }[]): void {
    const key = rows.map((x) => `${x.p.i}|${x.n}|${x.cls}|${x.time}|${x.p.name}`).join('\n');
    if (key === listKey) return;
    listKey = key;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, was = new Map([...rowOf].map(([i, x]) => [i, x.el.offsetTop]));
    for (const [i, x] of rowOf) if (!rows.some((y) => y.p.i === i)) x.el.remove(), rowOf.delete(i);
    rows.forEach((x, at) => {
      const row = rowOf.get(x.p.i) ?? { el: document.createElement('li'), html: '', time: '' }, isNew = !rowOf.has(x.p.i);
      rowOf.set(x.p.i, row);
      const h = `<u>${x.n}</u><b>${esc(x.p.name)}</b>${botMark(x.p)}<em>${x.time}</em>`;
      if (row.html !== h) row.el.innerHTML = row.html = h;
      if (row.el.className !== x.cls) row.el.className = x.cls;
      row.el.style.setProperty('--c', x.p.me ? 'var(--yellow)' : css(colourOf(x.p.i)));
      if (board.children[at] !== row.el) board.insertBefore(row.el, board.children[at] ?? null);
      if (!isNew && !calm && /^\d/.test(x.time) && x.time !== row.time) row.el.animate([{ filter: 'brightness(1.9)' }, { filter: 'none' }], 700);
      row.time = x.time;
    });
    if (!calm) for (const [i, x] of rowOf) {
      const by = (was.get(i) ?? x.el.offsetTop) - x.el.offsetTop;
      if (by !== 0) x.el.animate([{ translate: `0 ${by}px` }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(0.2, 1.2, 0.4, 1)' });
    }
  }

  return {
    get locked() {
      return !started() || resting() || watch.slot !== null;
    },
    get watching() { return watch.slot; },
    get winner() { return winner; },
    get cardOpen() {
      return !pop.hidden;
    },
    newTry() {
      done.hidden = true;
      run++;
      setOff = null;
    },
    finished(inputs, f) {
      void sync(); // the others see you cross the line
      const mine = me(), { time, voided } = f;
      if (voided || f.slow || !st || st.ended !== null || mine?.place !== undefined || clockNow() > cutAt(st.done) + st.grace) return showDone(f, 0, 0, 0); // (or the last chance was over)
      const round = st.done, before = myBest, place = () => alive().findIndex((p) => p.me) + 1, was = bestOf(mine!) === null ? 0 : place();
      myBest = Math.min(myBest ?? Infinity, time);
      showDone(f, was, place(), alive().length);
      void (async () => {
        let r = await online.liveFinish(d.room, inputs);
        if (!r) r = await online.liveFinish(d.room, inputs); // (a hiccup: once more; the same run only counts once)
        if (!r || r.error) {
          if (st?.done === round) myBest = before;
          if (r?.error !== 'over') say("That run didn't get through", r?.error === 'late' || r?.error === 'round' ? 'It came in after the round' : r ? 'The server refused it' : 'Check your connection');
        }
        void sync();
      })();
    },
    frame,
    leave,
    closeCard,
    setChat: chat.setOn,
  };
}
