// Yesterday's podium (asked for by a player, 2026-12-24): a short ceremony that plays once when the game is
// opened on a new day, on a stage of its own, and can be dismissed at any moment. The last finished day's top three jump onto the
// podium in the outfits they raced in (render/podium3d.ts). main.ts decides when.
import type { WebGLRenderer } from 'three';
import { AUDIO, PODIUM, UI } from './config.ts';
import { cleanLoadout, defaultLoadout } from './cosmetics.ts';
import * as online from './net/online.ts';
import type { Sound } from './audio.ts';
import { ORD, type Card, type Stat } from './render/bigScreen.ts';
import { PodiumView, type Part } from './render/podium3d.ts';
import type { Track } from './track/types.ts';
import { titleTag } from './titleTag.ts';

const $ = (id: string) => document.getElementById(id)!;

export interface PodiumUI {
  /** Ask the server who's on it, and dress them. Resolves either way. */
  load(): Promise<void>;
  /** Ready to play, and really yesterday's as seen from `today` ('' = whichever day it is). */
  ready(today: string): boolean;
  play(): void;
  /** Dismissed: a quick fade, and today's mountain is there. */
  stop(): void;
  /** Each frame: draws the stage, if it's on. False: draw the mountain. */
  draw(renderer: WebGLRenderer, dt: number): boolean;
}

export function setupPodium(renderer: WebGLRenderer, sound: Sound, smooth: () => boolean): PodiumUI {
  let day: online.PodiumDay | null = null;
  let view: PodiumView | null = null;
  let dressed = false;
  let on = false; // on the screen
  let going = false; // dismissed, and fading
  let asked: Promise<void> | null = null;
  let tags: HTMLElement[] = [];
  let boards: { mountain: Card; places: Card[] }; // what the big screen says
  let part = ''; // which bit of the ceremony the words are at
  let shown: Part | '' = ''; // … and the big screen
  let rolling = false; // the drum roll has started
  let lit = 0; // starting lights heard
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  async function load(): Promise<void> {
    const d = await online.podium();
    if (!d || d.rows?.length !== 3) return;
    day = d;
    const date = new Date(`${d.day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
    const track = await fetch(`/tracks/${d.day}.json`).then((r) => (r.ok ? (r.json() as Promise<Track>) : null)).catch(() => null);
    boards = write(d, track);
    const fans = (d.fans ?? []).map(cleanLoadout).filter((l) => l !== null);
    view = new PodiumView(d.rows.map((r) => cleanLoadout(r.loadout) ?? defaultLoadout()), d.rows.map((r) => r.emote ?? null), `${date.split(', ')[1]} · ${d.players.toLocaleString('en-US')} Schusslers`, fans, track);
    $('podium-day').textContent = date;
    void sound.loadPodium();
    await view.ready;
    await view.prepare(renderer, smooth);
    dressed = true;
  }
  /** The big screen, part by part: the mountain, and the picture and numbers of whoever is up. */
  function write(d: online.PodiumDay, track: Track | null): { mountain: Card; places: Card[] } {
    const [a, b] = d.rows, name = track?.name ?? 'Schussle', whole = (v: number) => Math.round(v).toLocaleString('en-US');
    const card = (i: number): Card => {
      const r = d.rows[i], stats: Stat[] = [i === 0 ? { label: 'Won by', value: b.time - a.time, show: (v) => `${v.toFixed(UI.timeDecimals)} s` }
        : { label: 'Behind 1st', value: r.time - a.time, show: (v) => `+${v.toFixed(UI.timeDecimals)}` }];
      if (r.attempts) stats.push({ label: 'Runs', value: r.attempts, show: whole });
      if (r.topSpeed) stats.push({ label: 'Top speed', value: r.topSpeed * 3.6, show: (v) => `${whole(v)} km/h` });
      if (i === 0 && r.wins) stats.push({ label: 'Wins', value: r.wins, show: whole });
      else if (r.podiums) stats.push({ label: 'Podiums', value: r.podiums, show: whole });
      return { picture: i, place: i + 1, over: `${ORD[i]} · ${name}`, title: r.name, stats };
    };
    const stats: Stat[] = [{ label: 'Skiers', value: d.players, show: whole }];
    if (track) stats.push({ label: 'Gates', value: track.gates.length, show: whole });
    if (track?.medals) stats.push({ label: 'Gold time', value: track.medals.gold, show: (v) => v.toFixed(2) });
    const day = new Date(`${d.day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
    const mountain: Card = { picture: 'course', over: day, title: name, stats };
    return { mountain, places: d.rows.map((_, i) => card(i)) };
  }
  /** The dark sheet between the stage and the mountain: in (covers), out (clears). */
  function cover(way: 'in' | 'out'): void {
    $('pod-cover').className = way;
  }
  /** Name, title and time, popping up as they land. */
  function show(i: number): void {
    const r = day!.rows[i], el = document.createElement('div');
    el.className = `pod-tag${i === 0 ? ' first' : ''}`;
    el.style.transform = 'translate(-999px, 0)'; // until it's placed
    el.innerHTML = `<div><b></b>${titleTag(r.title)}<i>${r.time.toFixed(UI.timeDecimals)}</i></div>`;
    el.querySelector('b')!.textContent = r.name;
    $('podium-tags').append(el);
    tags[i] = el;
    sound.podium(i === 0 ? 'land-win' : 'land');
    sound.podium((['roar', 'cheer-second', 'cheer-third'] as const)[i], { delay: i === 0 ? 0.05 : 0.1 });
    if (i === 0) {
      sound.podium('fanfare', { delay: 0.25 });
      sound.podium('cannons', { delay: 0.05 });
      sound.podium('fireworks', { delay: 1.6 });
    }
  }
  /** The words at the top, the darkness and the drum roll follow the clock. */
  function follow(t: number): void {
    const P = PODIUM;
    const now = still || t >= PodiumView.reveal ? 'all' : t >= P.drum ? 'drum' : t >= P.arrive[1] - P.camMove[0] ? 'second' : 'third';
    if (now !== part) {
      part = now;
      $('podium').dataset.part = now;
      const h = $('podium-title');
      h.textContent = { third: 'In third place…', second: 'In second place…', drum: 'And the winner is…', all: "Yesterday's podium" }[now];
      h.style.animation = 'none'; // pop in again
      void h.offsetWidth;
      h.style.animation = '';
      $('podium-go').firstElementChild!.textContent = now === 'all' ? "TODAY'S MOUNTAIN" : 'SKIP';
    }
    // The big screen: the mountain's name, then its line slides over to each one as they land.
    const up: Part = still || t >= PodiumView.reveal + P.hold ? 'all' : t >= PodiumView.reveal ? 'gold' : t >= P.drum ? 'drum'
      : t >= P.arrive[1] + P.jump[1] ? 'second' : t >= P.arrive[1] - P.camMove[0] + 0.25 ? 'next' : t >= P.arrive[2] + P.jump[2] ? 'third' : 'hello';
    if (up !== shown) {
      shown = up;
      view!.show(up, boards);
      if (up === 'gold') sound.podium('slide-gold', { pan: [-0.8, 0.8] });
      else if (up !== 'hello' && up !== 'drum') sound.podium('slide', { pan: up === 'second' ? [-0.7, 0.4] : [0.7, -0.4] });
    }
    // The crowd goes quiet for the drum roll and the starting lights.
    const A = AUDIO.podium;
    if (now === 'drum') sound.podiumCrowd(A.waiting * A.hush, A.hush);
    else sound.podiumCrowd(now === 'all' ? 1 : A.waiting, 1);
    if (now === 'drum' && !rolling && sound.awake) {
      rolling = true;
      sound.podium('drumroll', { from: t - P.drum });
    }
    if (view!.lit > lit) sound.podiumLight();
    lit = view!.lit;
    $('podium-sound').hidden = sound.awake || sound.muted; // (browsers keep the game silent until the first click)
  }
  return {
    load: () => (asked ??= load()),
    ready(today) {
      if (!day || !view || !dressed) return false;
      return !today || Date.parse(today) - Date.parse(day.day) === 864e5;
    },
    play() {
      $('podium-tags').replaceChildren();
      tags = [];
      part = '';
      shown = '';
      rolling = false;
      lit = 0;
      sound.wake();
      view!.play();
      on = true;
      cover('out');
      follow(0);
      void view!.dressFans(renderer);
    },
    stop() {
      going = true;
      sound.podiumEnd();
      cover('in');
      delete $('podium').dataset.part;
      setTimeout(() => {
        on = going = dressed = false;
        view?.remove();
        view = null;
        cover('out');
      }, 260);
    },
    draw(renderer, dt) {
      if (!view || !on) return false;
      const w = window.innerWidth, h = window.innerHeight;
      view.update(dt, w / h, going ? () => {} : show);
      renderer.render(view.scene, view.camera);
      if (going) return true;
      follow(view.t);
      tags.forEach((el, i) => {
        const p = view!.head(i).project(view!.camera);
        el.style.transform = `translate(${(((p.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - p.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%)`;
      });
      return true;
    },
  };
}
