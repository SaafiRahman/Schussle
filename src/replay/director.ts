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
import type { DayTotals } from '../net/online.ts';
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
  anon?: boolean; // no name tag on who it follows (crashes: never single out a player who crashed, user 2026-12-19)
  line: string; // voiceover script (also shown as captions)
  delay?: number; // seconds into the shot the line is said (set by hand in /replay/; default 0)
  span?: [number, number]; // race ticks the moment itself covers (a jump: take-off to landing), for the side camera
  spot?: [number, number, number, number]; // fixed cameras: the place they film (x, z) and the way skiers come at it (dx, dz)
  // Story recaps only (scripts/recap-story.ts):
  words?: { at: number; text: string }[]; // captions, a few words at a time: seconds into the shot
  board?: { rows: { name: string; time: string; at: number }[] }; // times that were #1, oldest first; at: seconds in when it pops up (0: already there)
  top?: { name: string; time: string }[]; // the day's final top 3, 1st first, in place of the board
  hits?: number[]; // seconds in when the skier it's about crashes (for the sound)
  reveal?: number; // the answer: who it's about is tagged "?" until this many seconds in, when the voice names them
  end?: boolean; // the closing shot: where to play, over the race
  // Short clips only (clip.ts):
  rig?: Rig; // a camera standing exactly here, in place of `cam`
  count?: boolean; // count the hits, big
  timer?: [number, number]; // … or the seconds between these race ticks
  race?: { keep: number; had: number; shut: number; past: number[] }; // the elimination race: how many get through, out of how many, when the line shuts and when each gets past it (seconds in)
  left?: number; // … or just how many are left
  last?: { at: number; gap: number; who: number; other: number }; // … and its finish: when, by how much, who won, who was 2nd
  auto?: Hand; // what the director first gave the fields you can change, so a Rebuild keeps only your changes
}
/** A camera that stands still, gliding `push` (share of the way) closer over its shot. */
export interface Rig { from: [number, number, number]; look: [number, number, number]; fov: number; push: number }
/** The parts of a shot you change by hand in /replay/. */
export interface Hand { line: string; caption: string; cam: Cam; delay?: number; stat?: Stat }
export const handOf = (s: Shot): Hand => ({ line: s.line, caption: s.caption, cam: s.cam, delay: s.delay, stat: s.stat && { ...s.stat } });
/** style 'story': one story told by the voice, made by scripts/recap-story.ts (its own words on screen); 'clip': the short daily clip (clip.ts). */
export interface Edit { shots: Shot[]; length: number; style?: 'story' | 'clip'; lines?: Line[] }
/** A line of the elimination race: it shuts at a race tick, and who isn't past it is out. */
export interface Line { tick: number; x: number; z: number; dx: number; dz: number; half: number; out: number[] }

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
/** Roughly how long the voice takes to say a line, in seconds. A number is said digit by digit-ish
 * ("1,965" is five words, "27.47" five), so it counts a word per digit, one more for a decimal point
 * (fitted to the Kokoro voice, 2026-12-21: within about a second). */
export function sayTime(line: string): number {
  const words = line.split(/\s+/).filter(Boolean).reduce((n, w) => {
    const digits = (w.match(/\d/g) ?? []).length;
    return n + (digits ? digits + (/\d[.]\d/.test(w) ? 1 : 0) : 1);
  }, 0);
  return words / RECAP.wordsPerSecond;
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
  more?: { who: number; tick: number; spot?: Shot['spot'] }[]; // more skiers doing the same thing there, shown one after another
  anon?: boolean; // about a spot, not a player: no names (see Shot.anon)
  alt?: { who: number; tick: number; end: number }; // another player doing the same, for its second look (not the same run twice: user, 2026-12-19)
}

const SHORTCUT: Record<string, string> = { trees: 'path through the trees', gully: 'ditch', cliff: 'cliff jump', fork: 'secret way round' }; // plain words: most viewers don't ski
const THING: Record<string, string> = { tree: 'tree', rock: 'rock', pylon: 'lift pylon', edge: 'edge' };
const fmt = (t: number) => t.toFixed(2);
/** A time the way you'd say it: "3", "1.9", "0.96", "0.3" (seconds). */
const spoken = (t: number) => (t >= 1 ? t.toFixed(1).replace(/\.0$/, '') : t.toFixed(2).replace(/0$/, ''));
/** The same, with its unit: "1 second", "2.5 seconds". */
const secs = (t: number) => `${spoken(t)} ${spoken(t) === '1' ? 'second' : 'seconds'}`;
const sec = (t: number) => `${t.toFixed(1)} ${t.toFixed(1) === '1.0' ? 'second' : 'seconds'}`;
// Several ways to say each line (user, 2026-12-19: Dec 18's script read the same as Dec 17's). Each
// kind of line moves on to its next wording every day, so two days running never sound alike; `key`
// staggers the kinds so they don't all start on their first wording together.
/** Days since 1970 of a track date (YYYY-MM-DD). */
const dayOf = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 864e5) || 0;
type Chooser = (key: number, ways: string[]) => string;
const picker = (day: number): Chooser => {
  const used = new Map<number, number>(); // a kind said twice in one video (two shortcuts) takes its next wording the second time
  return (key, ways) => {
    const u = used.get(key) ?? 0;
    used.set(key, u + 1);
    return ways[(day + key + u) % ways.length];
  };
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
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
function moments(world: World, runs: OverlayRun[], a: Analysis, pick: Chooser): Moment[] {
  const out: Moment[] = [], n = runs.length, name = (k: number) => runs[k].name;

  // Lines nobody planned: off the piste, not a shortcut, and faster. The best saver of each way round.
  const lines = a.off.filter((l) => l.saved >= RECAP.offSaveMin).sort((x, y) => y.saved - x.saved);
  const shown: typeof lines = [];
  for (const l of lines) {
    if (shown.length >= RECAP.offMax || shown.some((m) => m.side === l.side && m.s0 < l.s1 && m.s1 > l.s0)) continue;
    if (l.who === 0 && lines.some((o) => o.who !== 0 && o.side === l.side && o.s0 < l.s1 && o.s1 > l.s0 && o.saved >= l.saved - RECAP.tieSlack)) continue; // a near tie with the winner: show the other one
    const found = l.also + 1, how = l.air >= 0.8 ? 'over the side' : 'off the track', who = name(l.who), saved = fmt(l.saved);
    // In the user's own words (2026-12-18): who found it, who did it best, what it was worth.
    const c = crowd(found, n), s = secs(l.saved);
    const line = found > 1 ? pick(0, [
      `${c} cut this corner, but ${who} saved the most time, shaving off ${s}.`,
      `${c} skipped this bend. ${who} did it best, ${s} faster than the rest.`,
      `Look at this corner: ${c} went straight off the track here, and ${who} gained ${s} doing it.`,
      `This corner isn't a shortcut, but ${c} cut it anyway. ${who} made the most of it: ${s} saved.`,
    ]) : pick(1, [
      `${who} cut this corner ${how} and saved ${s}.`,
      `Nobody else tried this: ${who} went ${how} here and gained ${s}.`,
      `${who} found their own way round this corner, ${s} faster.`,
      `Off the map, ${who} went ${how} and came out ${s} ahead.`,
    ]);
    const again = !shown.length ? pick(2, [
      `But ${who} found the biggest cut of the day, a full ${s} faster.`,
      `The biggest cut of the day went to ${who}: ${s} faster, right here.`,
      `And the best cut of all? ${who}, ${s} faster through here.`,
    ]) : pick(3, [
      `And ${who} found another cut here, ${s} faster.`,
      `Another one: ${who} cuts this corner, ${s} faster.`,
      `${who} found one more, worth ${s}.`,
    ]);
    shown.push(l);
    out.push({
      tick: l.from, end: l.to, who: l.who, cam: l.air >= RECAP.jumpMin ? 'side' : 'wide', score: 15 + l.saved * 3 + (found === 1 ? 2 : 0),
      stat: { label: 'Not a shortcut', big: `−${l.saved.toFixed(2)} s`, note: found > 1 ? `${crowd(found, n)} found it` : 'nobody else found it' },
      what: `Own line: ${who} saves ${saved} s (${found} of ${n})`,
      caption: `Not a shortcut · ${saved} s faster`,
      line, again,
      alt: ((o) => (o ? { who: o.who, tick: o.from, end: o.to } : undefined))(lines.find((o) => o !== l && o.who !== l.who && o.side === l.side && o.s0 < l.s1 && o.s1 > l.s0)),
      hook: found === 1 ? `${crowd(1, n)} found this line` : `This isn't a shortcut`,
      hookLine: found === 1 ? pick(4, [`Only one Schussler found this way down.`, `One Schussler found a way down nobody else saw.`, `Just one Schussler spotted this.`])
        : pick(4, [`${found} Schusslers found this, and it's not on the map.`, `${found} Schusslers found a way the map doesn't show.`, `This isn't a shortcut. ${found} Schusslers took it anyway.`]),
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
      line: pick(5, [
        `${name(j.who)} found a jump that isn't there.`,
        `There's no jump here, but ${name(j.who)} still got ${secs(j.air)} of air.`,
        `${name(j.who)} turned a bump into a ${spoken(j.air)} second jump.`,
        `No ramp, no problem: ${name(j.who)} flew for ${secs(j.air)}.`,
      ]),
      again: pick(6, [`${name(j.who)} found another.`, `And ${name(j.who)} did it too.`, `${name(j.who)} found one too.`]),
      hook: `There's no jump here`, hookLine: pick(7, [`There's no jump here.`, `Wait, there's no jump here.`, `Nobody built a jump here.`]),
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
    // On whoever was quickest through it, but not the winner, who has the finish (user, 2026-12-19: spread it round).
    const k = st.quick.find((x) => x !== 0) ?? st.takers[0], t = runs[k].shortcuts.find((s) => s.i === st.i)!.tick, rare = m <= n / 3;
    const c = crowd(m, n), cr = st.crashed.length;
    const found = m / n >= 0.75
      ? pick(8, [`The ${kind} was no secret: ${c} took it.`, `No secret here: ${c} took the ${kind}.`, `${c} went for the ${kind}.`])
      : pick(9, [`${c} found the ${kind}.`, `${c} spotted the ${kind}.`, `The ${kind}? ${c} found it.`]);
    const tail = st.winnerSkipped ? pick(10, [` ${name(0)} skipped it and still won.`, ` ${name(0)} didn't bother, and won anyway.`])
      : st.saved <= -RECAP.scSay ? pick(11, [` But it's actually ${secs(-st.saved)} slower.`, ` The catch: it's ${secs(-st.saved)} slower.`, ` Funny thing is, it's ${secs(-st.saved)} slower.`])
        : cr > 1 ? pick(12, [` ${cr} of them crashed in it.`, ` ${cr} of them didn't make it out clean.`, ` It caught out ${cr} of them.`])
          : st.saved >= RECAP.scSay ? pick(13, [` It saves ${secs(st.saved)}.`, ` Worth ${secs(st.saved)}.`, ` That's ${secs(st.saved)} saved.`]) : '';
    const quick = m < 2 || !st.quick.length ? ''
      : st.quick[0] === k ? pick(25, [` ${name(k)} was quickest through it.`, ` Nobody did it faster than ${name(k)}.`, ` ${name(k)} flew through it fastest.`])
        : pick(25, [` ${name(k)} was one of the quickest through it.`, ` ${name(k)} flew through it too.`, ` Here's ${name(k)} doing it.`]);
    out.push({
      tick: t, end: t + RATE, who: k, cam: sc.kind === 'cliff' ? 'side' : 'wide', score: 14 + (rare ? 3 : 0) + (st.saved <= -RECAP.scSay || st.winnerSkipped ? 2 : 0) + (st.saved >= RECAP.scSay ? Math.min(5, st.saved) : 0), // one that saves a lot is the day's story
      stat: { label: `Found the ${kind}`, big: share(m, n), note: Number.isFinite(st.saved) && Math.abs(st.saved) >= RECAP.scSay ? (st.saved > 0 ? `saves ${st.saved.toFixed(1)} s` : `${(-st.saved).toFixed(1)} s slower`) : undefined },
      what: `Shortcut: ${kind} (${m} of ${n})`,
      caption: `${crowd(m, n)} found this ${kind}` + (Number.isFinite(st.saved) && Math.abs(st.saved) >= RECAP.scSay ? ` · ${st.saved > 0 ? '−' : '+'}${Math.abs(st.saved).toFixed(1)} s` : ''),
      line: found + tail + quick,
      alt: ((j) => {
        const at = j === undefined ? undefined : runs[j].shortcuts.find((x) => x.i === st.i)?.tick;
        return j === undefined || at === undefined ? undefined : { who: j, tick: at, end: at + RATE };
      })(st.quick.find((x) => x !== 0 && x !== k)),
      hook: rare ? `${crowd(m, n)} found this shortcut` : `Is the shortcut worth it?`,
      hookLine: rare ? pick(14, [`${c} found this shortcut.`, `Did you find this shortcut? ${c} did.`, `Here's a shortcut ${c} found.`])
        : pick(14, [`Is the shortcut even worth it?`, `Shortcut or trap?`, `Does this shortcut actually pay off?`]),
    });
  }

  // The tree, rock or edge that caught the most people: their crashes there, one after another.
  for (const h of a.hotspots.slice(0, 1)) { // one: a second crash montage is too much of the same
    // Each crash filmed from the way that Schussler came at it (user, 2026-12-19: the second crash
    // came from another side, the tree hid it and the camera fell back to another view).
    const toward = (hit: { who: number; tick: number }): [number, number, number, number] => {
      const r = runs[hit.who], i0 = Math.max(0, hit.tick - RATE / 2), dx = h.x - r.frames.x[i0], dz = h.z - r.frames.z[i0], d = Math.hypot(dx, dz) || 1;
      return [h.x, h.z, dx / d, dz / d];
    };
    // Only crashes where they stay in shot: some are put back up the hill (a checkpoint) a second
    // after, and the camera loses them halfway (user, 2026-12-19). Then their other hit there, if any.
    const stays = (x: { who: number; tick: number }, len: number) => {
      const f = runs[x.who].frames, a = Math.max(1, x.tick - RECAP.lead * RATE), b = Math.min(f.length - 1, x.tick + (len - RECAP.lead) * RATE);
      for (let i = a; i <= b; i++) if (Math.hypot(f.x[i] - f.x[i - 1], f.z[i] - f.z[i - 1]) > RECAP.jumpGap) return false;
      return true;
    };
    const shown = h.hits.map((x) => h.every.find((y) => y.who === x.who && stays(y, RECAP.montage + 1.5))).filter((x) => !!x);
    if (!shown.length) continue;
    const first = shown[0];
    const c = h.hits.length, thing = THING[h.kind];
    out.push({
      tick: first.tick, end: first.tick + RATE / 2, who: first.who, cam: 'low', score: 10 + c * 1.5,
      stat: { label: h.kind === 'edge' ? 'Went over this edge' : `Hit this ${thing}`, big: `${c}×` },
      what: `Hotspot: ${thing} (${c} crashes)`,
      caption: h.kind === 'edge' ? `${c} Schusslers went over this edge` : `This ${thing} was hit ${c} times`,
      line: h.kind === 'edge'
        ? pick(15, [`${c} players went over this exact edge yesterday.`, `This edge sent ${c} Schusslers flying.`, `${c} Schusslers went over the side right here.`])
        : pick(16, [`And this ${thing}. ${c} Schusslers hit it yesterday.`, `This ${thing} took out ${c} Schusslers yesterday.`, `Watch out for this ${thing}: ${c} players ran into it.`, `That's ${c} crashes on one ${thing}.`]),
      hook: h.kind === 'edge' ? `${c} Schusslers went over this edge` : `This ${thing} got hit ${c} times`,
      hookLine: h.kind === 'edge' ? pick(17, [`${c} Schusslers went over this edge.`, `This edge caught ${c} Schusslers.`])
        : pick(17, [`This ${thing} got hit ${c} times yesterday.`, `${c} crashes into this one ${thing}.`, `This ${thing} caught ${c} players yesterday.`]),
      spot: toward(first), more: shown.slice(1, RECAP.montageMax).map((x) => ({ ...x, spot: toward(x) })), anon: true,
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
    stat: { label: 'Biggest air of the day', big: `${s.toFixed(1)} s` },
    what: `Biggest air: ${s.toFixed(1)} s (${name(big.k)})`,
    caption: `Biggest air of the day: ${s.toFixed(1)} s`,
    line: pick(18, [`The biggest air yesterday: ${sec(s)}, from ${name(big.k)}.`, `${name(big.k)} had the biggest air of the day: ${sec(s)}.`, `Biggest jump yesterday? ${name(big.k)}, ${sec(s)} in the air.`]),
    hook: `${s.toFixed(1)} seconds of air`, hookLine: pick(19, [`${sec(s)} of air.`, `${cap(sec(s))} in the air.`]),
  });

  if (nobody.length) out.push({ // not a replay: said over the race (see direct)
    tick: -1, end: -1, who: 0, cam: 'wide', score: -1, what: 'nobody', caption: '', hook: '', hookLine: '',
    line: pick(20, [`Nobody found the ${nobody.join(' or the ')} yesterday.`, `Not a single Schussler found the ${nobody.join(' or the ')}.`, `And the ${nobody.join(' or the ')}? Nobody found it.`]),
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
export function direct(world: World, runs: OverlayRun[], info: { mountain: string; dayNo: string; totals?: DayTotals | null }, endTick: number): Edit {
  const n = runs.length, win = runs[0], track = world.track, hit = newHit();
  const pick = picker(dayOf(track.date));
  const found = moments(world, runs, analyse(world, runs), pick);
  const ending = OVERLAY.winnerCard + OVERLAY.endCard - OVERLAY.swoop; // the winner card starts already close in (stage.ts)
  const say = sayTime;
  const fit = (base: number, line: string) => Math.min(RECAP.shotMax, Math.max(base, say(line) + 0.3));
  const spotAt = (s: number): [number, number, number, number] => {
    world.routeAt(s, hit);
    return [hit.x, hit.z, hit.dx, hit.dz];
  };
  const routeHit = newHit(), posAtXZ = (x: number, z: number) => world.nearRoute(x, z, routeHit).s; // metres down the course
  const posAt = (k: number, tick: number) => runs[k].progress[Math.max(0, Math.min(runs[k].progress.length - 1, Math.floor(tick / PROGRESS_EVERY)))];
  // Variety first: the second of a kind (another corner cut) counts for less than something new.
  // The winner's own moments a little lower too: they have the finish (user, 2026-12-19: spread it round).
  // A corner cut right beside a shortcut gives way to the shortcut: it's what the track was built with.
  const kindOf = (m: Moment) => m.what.split(':')[0], had = new Map<string, number>();
  const spotOf = (m: Moment) => posAt(m.who, m.tick);
  const real = found.filter((m) => m.score >= 0), cuts = real.filter((m) => kindOf(m) === 'Shortcut');
  const all = real
    .filter((m) => kindOf(m) !== 'Own line' || !cuts.some((c) => Math.abs(spotOf(c) - spotOf(m)) < RECAP.spotGap / 2))
    .map((m) => ({ m, rank: m.score - (m.who === 0 ? RECAP.winnerDip : 0) }))
    .sort((x, y) => y.rank - x.rank)
    .map(({ m, rank }) => {
      const c = had.get(kindOf(m)) ?? 0;
      had.set(kindOf(m), c + 1);
      return { m, rank: rank - (kindOf(m) === 'Shortcut' ? 0 : c * RECAP.sameKind) }; // each shortcut is its own thing
    }).sort((x, y) => y.rank - x.rank).map((x) => x.m), notes = found.filter((m) => m.score < 0);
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
  const pl = st?.by === 1 ? 'second' : 'third';
  const stLine = st ? pick(21, [
    `Now watch the fight for ${pl}: ${stName(st.from)} held it almost the whole way… until ${stName(st.by)} stole it right at the line!`,
    `Keep an eye on ${pl} place: ${stName(st.from)} had it nearly all the way down, but ${stName(st.by)} snatched it at the very end!`,
    `The fight for ${pl}: ${stName(st.from)} led it for most of the run… then ${stName(st.by)} stole it right at the finish!`,
  ]) : '';
  const stLen = st ? Math.max(RECAP.shotMin, (st.end - st.pass) / RATE + 3, say(stLine) + 0.3) : 0; // as long as its line needs: earlier shows more of them side by side
  // The opening: "Welcome to day X", then how many finished: the skiers in the video (user, 2026-12-20:
  // "126 raced" over 96 on screen read wrong). Never how many were new (user, 2026-12-22).
  const tot = info.totals, fmtN = (k: number) => k.toLocaleString('en-US');
  const many = tot && tot.finishers > 0 ? tot.finishers : n;
  const welcome = info.dayNo.startsWith('Day') ? `Welcome to day ${info.dayNo.slice(4)} of Schussle.` : `Welcome to Schussle, ${info.dayNo}.`;
  const counted = pick(29, [` Yesterday, ${fmtN(many)} Schusslers made it down this mountain.`, ` ${fmtN(many)} Schusslers finished yesterday's mountain.`, ` Yesterday's mountain: ${fmtN(many)} Schusslers made it down.`]).trim();
  // The opening ends before anyone is put back near the start (user, 2026-12-20: it lingered on a
  // player reset to the top who skied down again). If the line is longer, it runs on over the next shot,
  // which then says nothing of its own (the hook is still on screen there).
  const startS = track.startS;
  let backAt = Infinity;
  for (const r of runs) {
    const f = r.frames;
    for (let i = RATE; i < Math.min(f.length, backAt); i++) {
      if (Math.hypot(f.x[i] - f.x[i - 1], f.z[i] - f.z[i - 1]) > RECAP.jumpGap && posAtXZ(f.x[i], f.z[i]) < startS + RECAP.hookBackNear) { backAt = i; break; }
    }
  }
  const hookMax = Math.max(RECAP.hook, backAt / RATE - RECAP.hookCutBefore);
  const openLine = `${welcome} ${counted}`, fits = say(openLine) + 0.3 <= hookMax;
  const hookLen = Math.min(hookMax, Math.max(RECAP.hook, say(openLine) + 0.3));
  let budget = RECAP.length - hookLen - ending - RECAP.finish - (stopTick(win) - win.finishTick) / RATE - RECAP.finishHold - RECAP.fillMin * RECAP.shotLen - stLen, replays = 0;
  const kept: Moment[] = [];
  for (const m of all) {
    if (kept.length >= RECAP.momentsMax) break;
    if (kept.some((c) => c.who === m.who && Math.abs(c.tick - m.tick) < RECAP.replayGap * RATE)) continue;
    // Spread the video round the field (user, 2026-12-19): a few moments each at most; the winner has the finish too.
    if (!m.anon && kept.filter((c) => c.who === m.who && !c.anon).length >= RECAP.perPlayer - (m.who === 0 ? 1 : 0)) continue;
    const s = posAt(m.who, m.tick);
    // One moment a spot: two in a row at the same place look the same.
    const near = kept.find((c) => Math.abs(posAt(c.who, c.tick) - s) < RECAP.spotGap / 2);
    if (near) continue;
    if (s > finishFrom && m.who === 0) continue; // the winner on the last stretch: that's the finish shot (others' moments there go just before it)
    const len = fit(Math.max(RECAP.shotMin, (m.end - m.tick) / RATE + RECAP.lead + 0.8), m.line);
    // The other crashes at a hotspot: shown, not narrated (user, 2026-12-21: "and another, and another" is the worst line).
    const more = (m.more ?? []).map((h) => shot({ line: '', cam: m.cam, spot: h.spot ?? m.spot, who: h.who, from: Math.round(h.tick - RECAP.lead * RATE), length: RECAP.montage, what: `… and ${runs[h.who].name}`, span: [h.tick, h.tick + RATE / 2], stat: m.stat, anon: m.anon }));
    // A second look, from the chase camera, at another player doing the same (the same run twice looked like a repeat).
    const special = !!m.alt && m.score >= RECAP.replayScore && replays < RECAP.replaysMax;
    const altName = m.alt ? runs[m.alt.who].name : '';
    const altLine = m.alt ? pick(28, [`Here's ${altName} taking it too.`, `${altName} took it as well.`, `And here's ${altName} doing the same.`]) : '';
    const again = special ? fit((m.alt!.end - m.alt!.tick) / RATE + 2, altLine) : 0;
    const cost = len + more.reduce((t, x) => t + x.length, 0) + again;
    if (cost > budget) continue;
    budget -= cost;
    kept.push(m);
    const main = shot({ cam: m.cam, spot: m.spot ?? spotAt(s), who: m.who, from: Math.max(0, Math.round(m.tick - RECAP.lead * RATE)), length: len, what: m.what, line: m.line, stat: m.stat, span: [m.tick, m.end], anon: m.anon });
    const shots = [main, ...more];
    if (special) {
      replays++;
      shots.push(shot({ cam: 'chase', who: m.alt!.who, from: Math.max(0, Math.round(m.alt!.tick - RATE)), length: again, what: `Also: ${altName} (${m.what})`, line: altLine, span: [m.alt!.tick, m.alt!.end] }));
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
  // The hook's big words show over the first shot after the title (stage.ts): when that shot is a
  // moment, the hook is that moment's (its own line says it); else the day's best moment, said there.
  const lead = stops[0]?.shots[0], leadM = lead ? kept.find((m) => m.what === lead.what) : undefined;
  const hook = leadM ?? all[0];
  const shots: Shot[] = [shot({
    kind: 'hook', cam: 'front', spot: spotAt(track.startS), who: -1, from: 0, length: hookLen, what: 'Opening: everyone drops in',
    caption: hook?.hook ?? `${n} Schusslers, one mountain`,
    // Every video opens the same way (user, 2026-12-17); the hook is on screen meanwhile and said next.
    line: openLine,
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
  if (first && !leadM && fits) first.line = hook?.hookLine ?? pick(22, [`${n} Schusslers took on one mountain.`, `${n} Schusslers took on yesterday's mountain.`]);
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
  // A big winning margin is worth saying (user, 2026-12-19), and so is never being caught: the winner
  // got to every point down the course first (to within RECAP.ledSlack), everyone having started together.
  const gap = n > 1 ? runs[1].time - win.time : 0;
  let ledAll = n > 1;
  for (let s = track.startS + RECAP.firstSpot; ledAll && s < track.finishS; s += 25) {
    if (track.shortcuts.some((sc) => s > sc.s0 - 25 && s < sc.s1 + 25)) continue; // course positions jump on a shortcut: not comparable there
    const w = passTick(0, s);
    for (let k = 1; k < n && ledAll; k++) if (passTick(k, s) < w - RECAP.ledSlack * RATE) ledAll = false;
  }
  shots.find((x) => x.what.endsWith('slides to a stop'))!.line = close // once they're both across: on the slide to a stop
    ? pick(23, [
      `${win.name} holds off ${runs[1].name} by just ${secs(runs[1].time - win.time)}!`,
      `${win.name} beats ${runs[1].name} by only ${secs(runs[1].time - win.time)}!`,
      `So close! ${win.name} wins it over ${runs[1].name} by ${secs(runs[1].time - win.time)}.`,
      `${runs[1].name} pushed hard, but ${win.name} is ${secs(runs[1].time - win.time)} faster!`,
    ])
    : gap >= RECAP.bigWin ? (ledAll
      ? pick(23, [
        `${win.name} led from start to finish and won by ${secs(gap)}.`,
        `Nobody caught ${win.name}: in front from the very start, and ${secs(gap)} clear at the line.`,
        `${win.name} led the whole way down and won by ${secs(gap)}. Nobody got close.`,
      ])
      : pick(23, [
        `${win.name} crosses the line in ${secs(win.time)}, a full ${secs(gap)} ahead of ${runs[1].name}.`,
        `${win.name} wins by ${secs(gap)}, a huge gap on a run this short.`,
        `${win.name} stops the clock at ${secs(win.time)}, ${secs(gap)} clear of ${runs[1].name}.`,
      ]))
    : pick(23, [`${win.name} crosses the line in ${secs(win.time)}.`, `${win.name} stops the clock at ${secs(win.time)}.`, `And ${win.name} finishes in ${secs(win.time)}.`]);
  const day = info.dayNo.startsWith('Day') ? `day ${info.dayNo.slice(4)}` : 'the day';
  shots[shots.length - 1].line = pick(24, [
    `${win.name} takes ${day}! Today's mountain is already up.`,
    `${cap(day)} goes to ${win.name}! See you on today's mountain.`,
    `That's ${day}, and it belongs to ${win.name}! Today's mountain is waiting.`,
    `${win.name} wins ${day}. Today's mountain is already waiting.`,
  ]);
  // Quiet shots of the field and the leaders get a line where the voice would otherwise stop (user,
  // 2026-12-19: "a lot of dead time"): the day's totals over the field (counts, never a name), how
  // the leaders stand at that point over the leaders. Only where the last line is done and this one
  // fits before the next.
  const facts: string[] = [];
  if (tot && tot.attempts > many) facts.push(pick(30, [`There were ${fmtN(tot.attempts)} attempts in all.`, `Schusslers made ${fmtN(tot.attempts)} attempts.`, `This mountain got ${fmtN(tot.attempts)} attempts.`]));
  if (tot && tot.crashes > 0) facts.push(pick(31, [`There were ${fmtN(tot.crashes)} crashes in total.`, `All together, Schusslers crashed ${fmtN(tot.crashes)} times.`, `There were ${fmtN(tot.crashes)} crashes along the way.`]));
  const clean = runs.filter((r) => !r.mishaps.some((m) => m.tick <= r.finishTick)).length;
  if (n >= 4 && clean < n) facts.push(pick(32, [`Only ${clean} of the ${n} finishers never crashed.`, `Just ${clean} of the ${n} finishers had a clean run.`]));
  if (tot && tot.played - tot.finishers >= 3) facts.push(pick(33, [`Another ${fmtN(tot.played - tot.finishers)} never reached the finish.`, `Another ${fmtN(tot.played - tot.finishers)} never made it down.`]));
  const onShortcut = (sv: number) => track.shortcuts.some((sc) => sv > sc.s0 - 25 && sv < sc.s1 + 25);
  let leaderNo = 0;
  const standing = (sh: Shot): string => { // at the spot the leaders shot is about: who's ahead of whom, by how much
    const sv = posAt(0, sh.from + RECAP.lead * RATE), a = leaderNo++ % 2 === 0 ? 0 : 1, b = a + 1;
    if (n <= b || onShortcut(sv)) return '';
    const ta = passTick(a, sv), tb = passTick(b, sv), gap = (tb - ta) / RATE, A = runs[a].name, B = runs[b].name;
    if (!Number.isFinite(gap)) return '';
    if (gap > 0.3) return a === 0
      ? pick(34, [`${A} leads by ${secs(gap)}.`, `${A} is ${secs(gap)} ahead of ${B}.`, `${B} is ${secs(gap)} back.`])
      : pick(35, [`${A} holds second, ${secs(gap)} ahead.`, `${A} is second here.`]);
    if (gap >= -0.3) return pick(36, [`${A} and ${B} are neck and neck.`, `There's nothing between ${A} and ${B}.`]);
    return pick(37, [`${B} is ahead here!`]);
  };
  {
    const at: number[] = [];
    shots.reduce((t, sh) => (at.push(t), t + sh.length), 0);
    let done = 0; // when the last line said ends
    shots.forEach((sh, i) => {
      if (sh.line) {
        done = Math.max(done, at[i] + (sh.delay ?? 0) + say(sh.line));
        return;
      }
      if (sh.kind !== 'live' || at[i] < done - 0.2) return;
      const leaders = sh.what.startsWith('The leaders'), field = sh.who < 0 && sh.what === 'Everyone';
      if (!leaders && !field) return;
      const next = shots.findIndex((x, j) => j > i && !!x.line), room = (next < 0 ? at[at.length - 1] + shots[shots.length - 1].length : at[next]) - at[i];
      const tryLine = (t: string) => !!t && say(t) + 0.3 <= room;
      let line = '';
      if (leaders) line = standing(sh);
      if (!tryLine(line)) line = facts.find(tryLine) ?? '';
      if (!line) return;
      if (facts.includes(line)) facts.splice(facts.indexOf(line), 1);
      sh.line = line;
      done = at[i] + say(line);
    });
  }
  wording(shots, [...track.date].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) >>> 0); // a different start each day
  for (const s of shots) s.auto = handOf(s);
  return { shots, length: lengthOf(shots) };
}
