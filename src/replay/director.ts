// Recap v2: turns a day's runs into an edit, a list of shots (camera, which stretch of the race,
// who it's about) with a line of voiceover script each. The video goes down the course in order:
// everyone dropping in together, then cameras at spots along the way, the whole field and the
// leaders in turn, stopping at the places where people found something (a corner cut off the track,
// a shortcut, the tree everyone hit) with the number in the header. Up to two replays, at normal
// speed, for something special. It ends on the fight for 1st and the results. Everything can be
// changed by hand afterwards in /replay/. Pure: no drawing. Numbers in RECAP (config.ts).
import { OVERLAY, RECAP, SIM } from '../config.ts';
import { newHit, type World } from '../sim/world.ts';
import { analyse, type Analysis } from './analysis.ts';
import { FLAG, PROGRESS_EVERY, type OverlayRun } from './runs.ts';

const RATE = SIM.tickRate;
export type Cam = 'wide' | 'low' | 'front' | 'side' | 'chase' | 'overview' | 'drone';
export const CAMS: [Cam, string][] = [['wide', 'Wide (high, beside the course)'], ['low', 'Low (by the snow, facing up)'], ['front', 'Front (down the course, face-on)'], ['side', 'Side (long lens)'], ['chase', 'Chase (POV)'], ['overview', 'Overhead'], ['drone', 'Drone']];
/** A number to show in the header (in place of the clock): a small label over it, a note under it. */
export interface Stat { label: string; big: string; note?: string }

export interface Shot {
  kind: 'hook' | 'live' | 'replay' | 'ending'; // hook: the opening, everyone dropping in
  cam: Cam;
  from: number; // race tick when the shot starts
  rate: number; // race seconds per video second (1 = live, less = slow motion)
  length: number; // video seconds
  who: number; // the skier the camera follows (index in the cast, fastest first); -1: the whole field
  what: string; // what it shows, for the editor
  caption: string; // big words on screen (the hook)
  stat?: Stat; // a number in the header
  also?: number[]; // other skiers the shot keeps in frame (the finish: 2nd)
  line: string; // voiceover script (also shown as captions)
  delay?: number; // seconds into the shot the line is said (set by hand in /replay/; default 0)
  span?: [number, number]; // race ticks the moment itself covers (a jump: take-off to landing), for the side camera
  spot?: [number, number, number, number]; // fixed cameras: the place they film (x, z) and the way skiers come at it (dx, dz)
}
export interface Edit { shots: Shot[]; length: number }

/** When each shot starts, in video seconds. */
export function startsOf(e: Edit): number[] {
  let t = 0;
  return e.shots.map((s) => {
    const a = t;
    t += s.length;
    return a;
  });
}
/** When each shot's line is said, in video seconds (its start plus its delay). */
export function lineStartsOf(e: Edit): number[] {
  return startsOf(e).map((t, i) => t + Math.min(Math.max(0, e.shots[i].delay ?? 0), e.shots[i].length));
}
export const lengthOf = (shots: Shot[]): number => shots.reduce((t, s) => t + s.length, 0);

interface Moment {
  tick: number; // when it happens
  end: number; // when it's over (a jump's landing)
  who: number;
  score: number;
  cam: Cam;
  what: string;
  caption: string; // during its replay
  line: string; // voiceover for its replay
  hook: string; // on screen if the video opens on it
  hookLine: string; // … and said
  again?: string; // the line instead, when another of the same kind was already shown
  stat?: Stat; // its number, in the header
  spot?: [number, number, number, number]; // a fixed place to film (x, z) and the way skiers come at it (dx, dz)
  more?: { who: number; tick: number }[]; // more skiers doing the same thing there, shown one after another
}

const SHORTCUT: Record<string, string> = { trees: 'path through the trees', gully: 'ditch', cliff: 'cliff jump', fork: 'secret way round' }; // plain words: most viewers don't ski
const THING: Record<string, string> = { tree: 'tree', rock: 'rock', pylon: 'lift pylon', edge: 'edge' };
const fmt = (t: number) => t.toFixed(2);
/** A time the way you'd say it: "3", "1.9", "0.96", "0.3" (seconds). */
const spoken = (t: number) => (t >= 1 ? t.toFixed(1).replace(/\.0$/, '') : t.toFixed(2).replace(/0$/, ''));
const sec = (t: number) => `${t.toFixed(1)} ${t.toFixed(1) === '1.0' ? 'second' : 'seconds'}`;
// How many skiers did something, worded a different way each time it comes up (user, 2026-12-18:
// "we can't just keep repeating the same thing"). The moments write placeholders; once the edit is
// cut, wording() fills them in the order they appear in the video, so neighbours never match.
/** "8 of 25 Schusslers" or "32% of players" or "about a third of the field" …, as the start of a sentence. */
const crowd = (k: number, n: number) => `⟦c:${k}:${n}⟧`;
/** The big number in the header: "8/25" or "32%". */
const share = (k: number, n: number) => `⟦b:${k}:${n}⟧`;
const STYLES = ['count', 'pct', 'part', 'ratio'] as const;
const PARTS: [number, string][] = [[1 / 2, 'half the field'], [1 / 3, 'a third of the field'], [2 / 3, 'two thirds of the field'], [1 / 4, 'a quarter of the field'], [3 / 4, 'three quarters of the field']];
function crowdAs(style: (typeof STYLES)[number], k: number, n: number): string | null {
  const f = k / n, pct = Math.round(f * 100);
  if (style === 'count') return k === n ? `all ${n} Schusslers` : k === 1 ? 'only 1 Schussler' : `${k} of ${n} Schusslers`;
  if (style === 'pct') return k > 1 && k < n && n >= 4 ? `${pct}% of players` : null;
  if (style === 'part') {
    if (k > 1 && k < n && f >= 0.9) return 'nearly everyone';
    const near = PARTS.find(([x]) => Math.abs(f - x) <= 0.03);
    return near && k > 1 ? (Math.abs(f - near[0]) < 1e-9 ? near[1] : `about ${near[1]}`) : null;
  }
  if (k === 1) return n >= 4 ? `just 1 player out of ${n}` : null;
  return k < n && n / k >= 2.5 ? `1 in ${Math.round(n / k)} Schusslers` : null;
}
/** Fill in the placeholders, shot by shot, turning through the ways of saying it. */
export function wording(shots: Shot[], seed: number): void {
  let next = seed % STYLES.length, big = seed % 2, inHeader: string | null = null; // the way the header said it: 'count' (8/25) or 'pct' (32%)
  const say = (k: number, n: number) => {
    for (let i = 0; i < STYLES.length; i++) {
      const st = STYLES[(next + i) % STYLES.length], out = st === inHeader ? null : crowdAs(st, k, n);
      if (out) {
        next = (next + i + 1) % STYLES.length;
        return out;
      }
    }
    return `${k} of ${n} Schusslers`;
  };
  const fill = (text: string) => text.replace(/⟦([cb]):(\d+):(\d+)⟧/g, (_m, kind: string, a: string, b: string, at: number) => {
    const k = Number(a), n = Number(b);
    if (kind === 'b') {
      if (big++ % 2 === 0 || k === 1 || k === n) {
        inHeader = 'count';
        return `${k}/${n}`;
      }
      inHeader = 'pct';
      return `${Math.round((k / n) * 100)}%`;
    }
    const out = say(k, n);
    return at === 0 || /[.!?]\s*$/.test(text.slice(0, at)) ? out[0].toUpperCase() + out.slice(1) : out;
  });
  for (const s of shots) { // the header first, so the words can say it another way
    inHeader = null;
    if (s.stat) s.stat = { ...s.stat, big: fill(s.stat.big), note: s.stat.note && fill(s.stat.note) };
    s.caption = fill(s.caption);
    s.line = fill(s.line);
  }
}

/** When a run, past the line, has come to a stop (ticks). */
function stopTick(r: OverlayRun): number {
  let i = r.finishTick;
  while (i < r.frames.length - 1 && r.frames.speed[i] > 0.3) i++;
  return i;
}

/** The moments worth showing again, best first: what people found and what caught them out. */
function moments(world: World, runs: OverlayRun[], a: Analysis): Moment[] {
  const out: Moment[] = [], n = runs.length, name = (k: number) => runs[k].name;

  // Lines nobody planned: off the piste, not a shortcut, and faster. The best saver of each way round.
  const lines = a.off.filter((l) => l.saved >= RECAP.offSaveMin).sort((x, y) => y.saved - x.saved);
  const shown: typeof lines = [];
  for (const l of lines) {
    if (shown.length >= RECAP.offMax || shown.some((m) => m.side === l.side && m.s0 < l.s1 && m.s1 > l.s0)) continue;
    const found = l.also + 1, how = l.air >= 0.8 ? 'over the side' : 'off the track', who = name(l.who), saved = fmt(l.saved), say = spoken(l.saved);
    // In the user's own words (2026-12-18): who found it, who did it best, what it was worth.
    const line = found > 1 ? `${crowd(found, n)} cut this corner, but ${who} saved the most time, shaving off ${say} seconds.`
      : `${who} cut this corner ${how} and saved ${say} seconds.`;
    const again = !shown.length ? `But ${who} found the biggest cut of the day, a full ${say} seconds faster.` : `And ${who} found another cut here, ${say} seconds faster.`;
    shown.push(l);
    out.push({
      tick: l.from, end: l.to, who: l.who, cam: l.air >= RECAP.jumpMin ? 'side' : 'wide', score: 15 + l.saved * 3 + (found === 1 ? 2 : 0),
      stat: { label: 'Not a shortcut', big: `−${l.saved.toFixed(2)} s`, note: found > 1 ? `${crowd(found, n)} found it` : 'nobody else found it' },
      what: `Own line: ${who} saves ${saved} s (${found} of ${n})`,
      caption: `Not a shortcut · ${saved} s faster`,
      line, again,
      hook: found === 1 ? `${crowd(1, n)} found this line` : `This isn't a shortcut`,
      hookLine: found === 1 ? `Only one Schussler found this way down.` : `${found} Schusslers found this, and it's not on the map.`,
    });
  }

  // Air with no jump to make it: they found their own launch.
  const seen = new Set<number>();
  for (const j of [...a.air].sort((x, y) => y.air - x.air)) {
    if (seen.has(j.who) || seen.size >= 2) continue;
    seen.add(j.who);
    out.push({
      tick: j.tick, end: j.end, who: j.who, cam: 'wide', score: 11 + j.air * 2, // off a drop: from above (from the side it's all cliff)
      stat: { label: 'No jump here', big: `${j.air.toFixed(1)} s`, note: 'of air' },
      what: `Own launch: ${j.air.toFixed(1)} s (${name(j.who)})`,
      caption: `No jump here. ${j.air.toFixed(1)} s of air`,
      line: `${name(j.who)} found a jump that isn't there.`,
      again: `${name(j.who)} found another.`,
      hook: `There's no jump here`, hookLine: `There's no jump here.`,
    });
  }

  // Shortcuts: how many found it, what it's really worth, who it caught out. Shown on the best placed taker.
  const nobody: string[] = [];
  for (const st of a.shortcuts) {
    const sc = world.track.shortcuts[st.i], kind = SHORTCUT[sc.kind] ?? 'shortcut', m = st.takers.length;
    if (!m) {
      nobody.push(kind);
      continue;
    }
    const k = st.takers[0], t = runs[k].shortcuts.find((s) => s.i === st.i)!.tick, rare = m <= n / 3;
    const skipped = st.winnerSkipped ? ` ${name(0)} skipped it and still won.` : '';
    out.push({
      tick: t, end: t + RATE, who: k, cam: sc.kind === 'cliff' ? 'side' : 'wide', score: 14 + (rare ? 3 : 0) + (st.saved <= -0.15 || st.winnerSkipped ? 2 : 0),
      stat: { label: `Found the ${kind}`, big: share(m, n), note: Number.isFinite(st.saved) && Math.abs(st.saved) >= 0.15 ? (st.saved > 0 ? `saves ${st.saved.toFixed(1)} s` : `${(-st.saved).toFixed(1)} s slower`) : undefined },
      what: `Shortcut: ${kind} (${m} of ${n})`,
      caption: `${crowd(m, n)} found this ${kind}` + (Number.isFinite(st.saved) && Math.abs(st.saved) >= 0.15 ? ` · ${st.saved > 0 ? '−' : '+'}${Math.abs(st.saved).toFixed(1)} s` : ''),
      line: `${m / n >= 0.75 ? `The ${kind} was no secret: ${crowd(m, n)} took it.` : `${crowd(m, n)} found the ${kind}.`}${skipped || (st.saved <= -0.15 ? ` But it's actually ${spoken(-st.saved)} seconds slower.` : '') || (st.crashed.length > 1 ? ` ${st.crashed.length} of them crashed in it.` : '')}`,
      hook: rare ? `${crowd(m, n)} found this shortcut` : `Is the shortcut worth it?`, hookLine: rare ? `${crowd(m, n)} found this shortcut.` : `Is the shortcut even worth it?`,
    });
  }

  // The tree, rock or edge that caught the most people: their crashes there, one after another.
  for (const h of a.hotspots.slice(0, 2)) {
    const first = h.hits[0], r = runs[first.who], i0 = Math.max(0, first.tick - RATE / 2);
    let dx = h.x - r.frames.x[i0], dz = h.z - r.frames.z[i0];
    const d = Math.hypot(dx, dz) || 1;
    [dx, dz] = [dx / d, dz / d];
    const c = h.hits.length, thing = THING[h.kind];
    out.push({
      tick: first.tick, end: first.tick + RATE / 2, who: first.who, cam: 'low', score: 10 + c * 1.5,
      stat: { label: h.kind === 'edge' ? 'Went over this edge' : `Hit this ${thing}`, big: `${c}×` },
      what: `Hotspot: ${thing} (${c} crashes)`,
      caption: h.kind === 'edge' ? `${c} Schusslers went over this edge` : `This ${thing} was hit ${c} times`,
      line: h.kind === 'edge' ? `${c} players went over this exact edge today.` : `And this ${thing}. ${c} Schusslers hit it today.`,
      hook: h.kind === 'edge' ? `${c} Schusslers went over this edge` : `This ${thing} got hit ${c} times`, hookLine: h.kind === 'edge' ? `${c} Schusslers went over this edge.` : `This ${thing} got hit ${c} times today.`,
      spot: [h.x, h.z, dx, dz], more: h.hits.slice(1, RECAP.montageMax),
    });
  }

  // The day's biggest air, if nothing above already shows it.
  let big = { k: -1, tick: 0, len: 0 };
  runs.slice(0, RECAP.topRuns).forEach((r, k) => {
    const f = r.frames;
    for (let i = 0, start = -1; i < Math.min(f.length, r.finishTick); i++) {
      const up = !!(f.flags[i] & FLAG.AIR);
      if (up && start < 0) start = i;
      if (!up && start >= 0) {
        if (i - start > big.len) big = { k, tick: start, len: i - start };
        start = -1;
      }
    }
  });
  const s = big.len / RATE;
  if (big.k >= 0 && s >= RECAP.jumpMin && !out.some((m) => m.who === big.k && Math.abs(m.tick - big.tick) < RATE * 2)) out.push({
    tick: big.tick, end: big.tick + big.len, who: big.k, cam: 'side', score: 7 + s,
    stat: { label: 'Biggest air today', big: `${s.toFixed(1)} s` },
    what: `Biggest air: ${s.toFixed(1)} s (${name(big.k)})`,
    caption: `Biggest air today: ${s.toFixed(1)} s`,
    line: `The biggest air today: ${sec(s)}, from ${name(big.k)}.`,
    hook: `${s.toFixed(1)} seconds of air`, hookLine: `${sec(s)} of air.`,
  });

  if (nobody.length) out.push({ // not a replay: said over the race (see direct)
    tick: -1, end: -1, who: 0, cam: 'wide', score: -1, what: 'nobody', caption: '', hook: '', hookLine: '',
    line: `Nobody found the ${nobody.join(' or the ')} today.`,
  });
  return out.sort((x, y) => y.score - x.score);
}

/** A podium place (2nd or 3rd) taken at the very end: `by` was behind `from` for most of the race
 * (everyone starts together, so it's who was ahead on the mountain at the same moment) and passed
 * them in the last few seconds. The latest such pass, or null. */
function steal(runs: OverlayRun[]): { by: number; from: number; pass: number; end: number } | null {
  let best: { by: number; from: number; pass: number; end: number } | null = null;
  const pos = (k: number, t: number) => runs[k].progress[Math.min(runs[k].progress.length - 1, Math.floor(t / PROGRESS_EVERY))];
  for (let a = 1; a < Math.min(3, runs.length); a++) for (let b = a + 1; b < Math.min(a + 3, runs.length); b++) {
    const fin = runs[a].finishTick;
    let behind = 0, count = 0, last = -1;
    for (let t = 3 * RATE; t < fin; t += PROGRESS_EVERY) { // past the first seconds, when everyone's bunched up
      count++;
      if (pos(b, t) > pos(a, t)) {
        behind++;
        last = t;
      }
    }
    if (!count || behind < count * RECAP.stealShare || last < fin - RECAP.stealLate * RATE) continue;
    if (!best || last > best.pass) best = { by: a, from: b, pass: last + PROGRESS_EVERY, end: Math.max(fin, runs[b].finishTick) };
  }
  return best;
}

/** The edit for a cast (fastest first). endTick: where the race hands over to the winner's close-up
 * and the results (the classic video's ending, in race ticks). */
export function direct(world: World, runs: OverlayRun[], info: { mountain: string; dayNo: string }, endTick: number): Edit {
  const n = runs.length, win = runs[0], track = world.track, hit = newHit();
  const found = moments(world, runs, analyse(world, runs));
  const all = found.filter((m) => m.score >= 0), notes = found.filter((m) => m.score < 0);
  const ending = OVERLAY.winnerCard + OVERLAY.endCard - OVERLAY.swoop; // the winner card starts already close in (stage.ts)
  const say = (line: string) => line.split(/\s+/).filter(Boolean).length / RECAP.wordsPerSecond;
  const fit = (base: number, line: string) => Math.min(RECAP.shotMax, Math.max(base, say(line) + 0.3));
  const spotAt = (s: number): [number, number, number, number] => {
    world.routeAt(s, hit);
    return [hit.x, hit.z, hit.dx, hit.dz];
  };
  const posAt = (k: number, tick: number) => runs[k].progress[Math.max(0, Math.min(runs[k].progress.length - 1, Math.floor(tick / PROGRESS_EVERY)))];
  /** When skier k gets to course position s (ticks; NaN if they never do). */
  const passTick = (k: number, s: number) => {
    const p = runs[k].progress;
    let i = 0;
    while (i < p.length - 1 && p[i] < s) i++;
    return p[i] >= s ? i * PROGRESS_EVERY : NaN;
  };
  /** The stretch of `len` ticks when the most skiers come past s. */
  const busiest = (s: number, len: number) => {
    const ts = runs.map((_, k) => passTick(k, s)).filter(Number.isFinite).sort((x, y) => x - y);
    let best = 0, at = ts[0] ?? 0;
    for (let i = 0, j = 0; i < ts.length; i++) {
      while (ts[i] - ts[j] > len) j++;
      if (i - j + 1 > best) [best, at] = [i - j + 1, ts[j]];
    }
    return Math.max(0, Math.round(at - RECAP.lead * RATE));
  };

  const finishFrom = posAt(0, win.finishTick - RECAP.finish * RATE) - 20; // where the finish shot picks the winner up

  // Where things happen, down the course. Moments first (the best that fit), then spots in between.
  type Stop = { s: number; shots: Shot[] };
  const stops: Stop[] = [];
  const shot = (o: Partial<Shot> & Pick<Shot, 'cam' | 'from' | 'length' | 'who' | 'what'>): Shot => ({ kind: 'live', rate: 1, caption: '', line: '', ...o });
  // Moments get the time left after a few shots of the field and the leaders (fillMin) are kept back.
  // A podium place stolen at the line: told over the finish shot (no replay: user, 2026-12-18), with time kept for it.
  const st = steal(runs), stName = (k: number) => runs[k].name;
  const stLine = st ? `Now watch the fight for ${st.by === 1 ? 'second' : 'third'}: ${stName(st.from)} held it almost the whole way… until ${stName(st.by)} stole it right at the line!` : '';
  const stLen = st ? Math.max(RECAP.shotMin, (st.end - st.pass) / RATE + 3, say(stLine) + 0.3) : 0; // as long as its line needs: earlier shows more of them side by side
  let budget = RECAP.length - RECAP.hook - ending - RECAP.finish - (stopTick(win) - win.finishTick) / RATE - RECAP.finishHold - RECAP.fillMin * RECAP.shotLen - stLen, replays = 0;
  const kept: Moment[] = [];
  for (const m of all) {
    if (kept.length >= RECAP.momentsMax) break;
    if (kept.some((c) => c.who === m.who && Math.abs(c.tick - m.tick) < RECAP.replayGap * RATE)) continue;
    const s = posAt(m.who, m.tick);
    if (s > finishFrom && m.who === 0) continue; // the winner on the last stretch: that's the finish shot (others' moments there go just before it)
    const len = fit(Math.max(RECAP.shotMin, (m.end - m.tick) / RATE + RECAP.lead + 0.8), m.line);
    const more = (m.more ?? []).map((h) => shot({ cam: m.cam, spot: m.spot, who: h.who, from: Math.round(h.tick - RECAP.lead * RATE), length: RECAP.montage, what: `… and ${runs[h.who].name}`, span: [h.tick, h.tick + RATE / 2], stat: m.stat }));
    const special = m.score >= RECAP.replayScore && replays < RECAP.replaysMax;
    const again = special ? fit((m.end - m.tick) / RATE + 2, '') : 0;
    const cost = len + more.reduce((t, x) => t + x.length, 0) + again;
    if (cost > budget) continue;
    budget -= cost;
    kept.push(m);
    const main = shot({ cam: m.cam, spot: m.spot ?? spotAt(s), who: m.who, from: Math.max(0, Math.round(m.tick - RECAP.lead * RATE)), length: len, what: m.what, line: m.line, stat: m.stat, span: [m.tick, m.end] });
    const shots = [main, ...more];
    if (special) {
      replays++;
      shots.push(shot({ kind: 'replay', cam: 'chase', who: m.who, from: Math.max(0, Math.round(m.tick - RATE)), length: again, what: `Replay: ${m.what}`, span: [m.tick, m.end] }));
    }
    stops.push({ s, shots });
  }

  // In between: the whole field and the leaders in turn, at spots spread down the course.
  const from = track.startS + RECAP.firstSpot, to = finishFrom - RECAP.spotGap / 2;
  const free = (s: number) => !stops.some((x) => Math.abs(x.s - s) < RECAP.spotGap);
  const count = Math.max(0, Math.floor((budget + RECAP.fillMin * RECAP.shotLen) / RECAP.shotLen));
  const spots: number[] = [];
  for (let i = 0; i < count * 3 && spots.length < count; i++) { // evenly, skipping spots next to a moment
    const s = from + ((to - from) * ((i * 0.618034) % 1));
    if (free(s) && !spots.some((x) => Math.abs(x - s) < RECAP.spotGap)) spots.push(s);
  }
  spots.sort((a, b) => a - b).forEach((s, i) => {
    const leaders = i % 2 === 1, len = RECAP.shotLen;
    const cams: Cam[] = leaders ? ['side', 'low', 'wide'] : ['wide', 'overview', 'low'];
    const cam = cams[Math.floor(i / 2) % cams.length];
    stops.push({
      s, shots: [leaders
        ? shot({ cam, spot: spotAt(s), who: 0, from: Math.max(0, Math.round(passTick(0, s) - RECAP.lead * RATE)), length: len, what: `The leaders (${win.name})` })
        : shot({ cam, spot: spotAt(s), who: -1, from: busiest(s, len * RATE), length: len, what: 'Everyone' })],
    });
  });
  stops.sort((a, b) => a.s - b.s);

  // The opening: everyone dropping in at once, from high above the start, with the hook.
  const hook = all[0];
  const shots: Shot[] = [shot({
    kind: 'hook', cam: 'front', spot: spotAt(track.startS), who: -1, from: 0, length: RECAP.hook, what: 'Opening: everyone drops in',
    caption: hook?.hook ?? `${n} Schusslers, one mountain`,
    // Every video opens the same way (user, 2026-12-17); the hook is on screen meanwhile and said next.
    line: info.dayNo.startsWith('Day') ? `Welcome to day ${info.dayNo.slice(4)} of Schussle.` : `Welcome to Schussle, ${info.dayNo}.`,
  })];
  for (const st of stops) shots.push(...st.shots);

  // The finish: one long shot from in front of the line, looking back up the course, keeping the
  // winner (and 2nd, when it's close) in frame; then the winner's own view as they cross.
  const close = n > 1 && runs[1].time - win.time < RECAP.closeFinish;
  const fA = Math.max(0, Math.round(win.finishTick - RECAP.finish * RATE)), fC = Math.round(win.finishTick - RECAP.finishPov * RATE);
  const fB = Math.round(Math.max(win.finishTick + RECAP.finishAfter * RATE, close ? runs[1].finishTick + RATE * 0.4 : 0));
  const late = all.find((m) => m.who === 0 && posAt(0, m.tick) > finishFrom); // the winner's own moment on the way in: its number goes up
  const fX = Math.round(win.finishTick + RECAP.finishAfter * RATE), stop = stopTick(win);
  let slideFrom = fX;
  if (st) {
    // A stolen place: one longer shot from in front of the line on the winner and both chasers, till
    // they're all across, told as it happens; then straight to the winner's slide (time never goes back).
    const to = st.end + Math.round(RATE * 0.6), from = Math.max(0, Math.min(fA, Math.round(to - stLen * RATE)));
    shots.push(shot({ cam: 'front', spot: spotAt(track.finishS - RECAP.finishBack), who: 0, also: [st.by, st.from], from, length: (to - from) / RATE,
      what: `Finish: ${win.name} in, ${stName(st.by)} steals ${st.by === 1 ? '2nd' : '3rd'} from ${stName(st.from)}`, line: stLine, span: [st.pass, st.end], stat: late?.stat }));
    slideFrom = to;
  } else {
    shots.push(shot({ cam: 'front', spot: spotAt(track.finishS - RECAP.finishBack), who: 0, also: close ? [1] : [], from: fA, length: (fC - fA) / RATE, what: `Finish: ${win.name}${close ? ` and ${runs[1].name}` : ''} coming in`, stat: late?.stat }));
    // Their own view through the line, then a low camera where they come to a stop, for the slide and the sideways pose.
    shots.push(shot({ cam: 'chase', who: 0, from: fC, length: (fX - fC) / RATE, what: `Finish: ${win.name} crosses (their view)` }));
  }
  const ax = win.frames.x[win.finishTick], az = win.frames.z[win.finishTick], sx = win.frames.x[stop], sz = win.frames.z[stop], sd = Math.hypot(sx - ax, sz - az) || 1;
  shots.push(shot({ cam: 'low', spot: [sx, sz, (sx - ax) / sd, (sz - az) / sd], who: 0, from: slideFrom, length: Math.max((stop - slideFrom) / RATE + RECAP.finishHold, (fB - slideFrom) / RATE, RECAP.finishHold), what: `Finish: ${win.name} slides to a stop` }));
  shots.push({ kind: 'ending', cam: 'overview', from: endTick, rate: 1, length: ending, who: 0, what: 'Winner and results', caption: '', line: '' });

  // The script: the opening, the finish, the sign-off, and anything with no shot of its own.
  const first = shots.find((s) => s.kind === 'live' && !s.line);
  if (first) first.line = hook?.hookLine ?? `${n} Schusslers, one mountain.`;
  for (const note of notes) {
    const quiet = shots.find((s) => s.kind === 'live' && !s.line && s.who < 0 && s !== first);
    if (quiet) quiet.line = note.line;
  }
  const seen = new Set<string>();
  for (const s of shots) { // the second of a kind is worded differently
    const k = s.what.split(':')[0], m = kept.find((x) => x.what === s.what);
    if (m?.again && seen.has(k)) s.line = m.again;
    seen.add(k);
  }
  shots.find((x) => x.what.endsWith('slides to a stop'))!.line = close // once they're both across: on the slide to a stop
    ? `${win.name} holds off ${runs[1].name} by just ${spoken(runs[1].time - win.time)} seconds!`
    : `${win.name} crosses the line in ${fmt(win.time)}.`;
  shots[shots.length - 1].line = `${win.name} takes ${info.dayNo.startsWith('Day') ? `day ${info.dayNo.slice(4)}` : 'the day'}! New mountain tomorrow.`;
  wording(shots, [...track.date].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) >>> 0); // a different start each day
  return { shots, length: lengthOf(shots) };
}
