// Turns a day's story (recaps/DATE.story.json: one line of voiceover per shot, who it's about, where
// on the course) into the edit /replay/ plays (recaps/DATE.json). Each shot is cut to how long its
// line really takes to say (scripts/recap_audio.py voice), so the voice never stops and never runs over.
// Usage: npm run recap:story -- 2026-12-22     See vault/Design/Recap Stories.md.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { OVERLAY, RECAP, SIM } from '../src/config.ts';
import { stand } from '../src/replay/clip.ts';
import { lengthOf, type Cam, type Edit, type Shot } from '../src/replay/director.ts';
import { PROGRESS_EVERY, replayRun, type OverlayRun } from '../src/replay/runs.ts';
import { createWorld, newHit } from '../src/sim/world.ts';
import type { Track } from '../src/track/types.ts';

interface StoryShot {
  line: string; caption?: string; who: string; cam: Cam;
  open?: boolean; // the opening title: the mountain, DAY N, everyone dropping in
  also?: string[]; // others to name and keep in the picture
  at?: number; // how far down the course the shot is (0 start … 1 finish)
  close?: boolean; // the field from a low camera right by the spot (RECAP.storyClose), in place of `cam`
  finish?: boolean; // the skier crossing the line
  secret?: boolean; // the answer to the hook: tagged "?" (and no new #1) until the voice says their name
  end?: boolean; // the closing shot: where to play, over the race
  top?: boolean; // the day's final top 3, names and times (user, 2026-12-28): on the line that says who won
  board?: string[]; // times that were #1, oldest first ("name 24.06"); + in front: pops in during the shot
}
const day = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) throw new Error('Usage: npm run recap:story -- YYYY-MM-DD');
const story = JSON.parse(readFileSync(`recaps/${day}.story.json`, 'utf8')) as { shots: StoryShot[] };
// Every video has the title over everyone dropping in, "Welcome to day N of Schussle." (user, 2026-12-24). It comes second, after the hook
// (tried from Dec 24's video on: strangers decide in the first second). Put the open shot first in the story file to have it first.
if (!story.shots.some((s) => s.open)) {
  const n = Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${OVERLAY.dayOne}T12:00:00Z`)) / 86_400_000) + 1;
  story.shots.splice(1, 0, { open: true, line: `Welcome to day ${n} of Schussle.`, who: '', cam: 'overview' });
  writeFileSync(`recaps/${day}.story.json`, JSON.stringify(story, null, 2));
}
const kokoro = process.env.KOKORO_PYTHON ?? `${homedir()}/kokoro/Scripts/python.exe`;
const said = spawnSync(kokoro, ['-W', 'ignore', 'scripts/recap_audio.py', 'voice', day], { encoding: 'utf8' });
if (said.status !== 0) throw new Error(`The voice failed:\n${said.stderr}`);
const py = readFileSync('scripts/recap_audio.py', 'utf8'), [, voice, speed] = /VOICE, SPEED = "(\w+)", ([\d.]+)/.exec(py)!;
const lines = JSON.parse(readFileSync(`recaps/audio/${day}/lines.json`, 'utf8')) as Record<string, { seconds: number; words: [number, string][] }>;
const spokenOf = (line: string) => lines[createHash('sha1').update(`${voice}|${speed}|${line}`).digest('hex').slice(0, 12)];

// The runs, as /replay/ gets them (the same public calls), in the board's order.
const track = JSON.parse(readFileSync(`public/tracks/${day}.json`, 'utf8')) as Track, world = createWorld(track);
const net = readFileSync('src/net/online.ts', 'utf8');
const token = /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '')?.[1];
if (!token) throw new Error('No SUPABASE_ACCESS_TOKEN in .env.local.');
const res = await fetch(`https://api.supabase.com/v1/projects/${/https:\/\/([a-z0-9]+)\.supabase\.co/.exec(net)![1]}/database/query`, {
  method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({ query: `select p.name, r.time, r.inputs, r.loadout, p.title from runs r join profiles p on p.id = r.user_id where r.day = '${day}' and r.track = '${track.seed}.${track.reroll}.${track.generatorVersion}' order by r.time, r.achieved_at limit 5000` }),
});
if (!res.ok) throw new Error(`Database: ${res.status}`);
const old = existsSync(`recaps/${day}.json`) ? (JSON.parse(readFileSync(`recaps/${day}.json`, 'utf8')) as { sig?: string }) : {};
const ticked = old.sig?.split('|').slice(1); // who /replay/ had ticked, in order
const runs = ((await res.json()) as Parameters<typeof replayRun>[1][]).filter((r) => !ticked || ticked.includes(r.name)).map((r) => replayRun(world, r)).filter((r) => !!r) as OverlayRun[];

const RATE = SIM.tickRate, hit = newHit();
const passTick = (r: OverlayRun, s: number) => Math.max(0, r.progress.findIndex((p) => p >= s)) * PROGRESS_EVERY;
const spotAt = (s: number): Shot['spot'] => (world.routeAt(s, hit), [hit.x, hit.z, hit.dx, hit.dz]);
const shots: Shot[] = story.shots.map((o, i) => {
  const v = spokenOf(o.line), who = o.who ? runs.findIndex((r) => r.name === o.who) : -1;
  if (o.who && who < 0) throw new Error(`Shot ${i + 1}: nobody called "${o.who}" is in the video.`);
  const also = (o.also ?? []).map((name) => {
    const k = runs.findIndex((r) => r.name === name);
    if (k < 0) throw new Error(`Shot ${i + 1}: nobody called "${name}" is in the video.`);
    return k;
  });
  const length = Math.round((v.seconds + (o.end ? RECAP.storyEnd : RECAP.storyGap)) * 60) / 60, s = track.startS + (track.finishS - track.startS) * (o.at ?? 1);
  let from: number;
  if (o.open) from = RECAP.storyOpen * RATE;
  else if (o.finish) from = runs[who].finishTick - (length - RECAP.finishAfter) * RATE; // across the line just before the cut
  else if (who >= 0) from = passTick(runs[who], s) - (length / 2) * RATE;
  else { // the field: the stretch when the most skiers come past
    const ts = runs.map((r) => passTick(r, s)).sort((a, b) => a - b), span = length * RATE;
    let best = 0;
    from = 0;
    for (let a = 0, b = 0; b < ts.length; b++) {
      while (ts[b] - ts[a] > span) a++;
      if (b - a > best) [best, from] = [b - a, ts[a] - (o.close ? -RECAP.storyCloseIn : RECAP.lead * 0.5) * RATE];
    }
  }
  from = Math.max(0, Math.round(from));
  // Captions: a few words at a time, as they're said.
  const words: Shot['words'] = [], text = o.line.split(/\s+/);
  let w = 0;
  const strip = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const startOf = text.map((t) => { // when each written word is said (the voice's own word list splits some differently)
    for (let k = w; k < Math.min(v.words.length, w + 5); k++) if (strip(v.words[k][1]) && strip(t).startsWith(strip(v.words[k][1]))) return (w = k + 1, v.words[k][0]);
    return NaN;
  });
  for (let a = 0; a < text.length;) {
    let b = a + 1;
    while (b < text.length && b - a < RECAP.capWords && !/[.,!?]$/.test(text[b - 1]) && text.slice(a, b + 1).join(' ').length <= RECAP.capChars) b++;
    const at = startOf.slice(a, b).find((x) => !Number.isNaN(x)) ?? (a / text.length) * v.seconds;
    words.push({ at: Math.round(at * 100) / 100, text: text.slice(a, b).join(' ') });
    a = b;
  }
  let rig: Shot['rig'];
  if (o.close) {
    const [x, z, dx, dz] = spotAt(s)!;
    rig = stand(world, x, z, dx, dz, [-14, -7, 0].map((b) => ({ x: x + dx * b, y: world.height(x + dx * b, z + dz * b) + 4, z: z + dz * b })), RECAP.storyClose);
  }
  const first = strip(o.who.split(/\s+/)[0]), named = o.secret ? text.findIndex((t) => strip(t) === first) : -1;
  if (o.secret && named < 0) throw new Error(`Shot ${i + 1} is secret, but its line never says "${o.who}".`);
  const reveal = o.secret ? (Number.isNaN(startOf[named]) ? (named / text.length) * v.seconds : startOf[named]) : undefined;
  const fresh = (o.board ?? []).filter((b) => b[0] === '+').length;
  let k = 0;
  return {
    kind: o.open ? 'hook' : 'live', cam: o.cam, from, rate: 1, length, who, also: also.length ? also : undefined, what: o.open ? 'Opening: everyone drops in' : `${o.finish ? 'Finish: ' : o.end ? 'Closing: ' : ''}${o.who || 'Everyone'}`, caption: o.caption ?? '', line: o.line, words,
    spot: o.open ? spotAt(track.startS) : o.finish ? spotAt(track.finishS - RECAP.finishBack) : spotAt(s), end: o.end || undefined, reveal, rig,
    board: o.board && { rows: o.board.map((b) => {
      const m = /^(\+?)(.+) (\d+\.\d+)$/.exec(b);
      if (!m) throw new Error(`Shot ${i + 1}: "${b}" should look like "name 24.06".`);
      return { name: m[2], time: m[3], at: m[1] && reveal !== undefined ? reveal : m[1] ? Math.round(length * (0.12 + (0.7 * k++) / Math.max(1, fresh)) * 100) / 100 : 0 };
    }) },
    top: o.top ? runs.slice(0, 3).map((r) => ({ name: r.name, time: r.time.toFixed(3) })) : undefined,
    hits: who >= 0 ? runs[who].mishaps.filter((m) => !m.fall && m.tick > from && m.tick < from + length * RATE).map((m) => (m.tick - from) / RATE) : [],
  };
});
const edit: Edit = { style: 'story', shots, length: lengthOf(shots) };
if (edit.length > RECAP.hardMax) throw new Error(`${edit.length.toFixed(1)} s: over ${RECAP.hardMax}. Cut some words.`);
writeFileSync(`recaps/${day}.json`, JSON.stringify({ sig: old.sig ?? `v16|${runs.map((r) => r.name).join('|')}`, at: Date.now(), style: 'story', shots }, null, 2));
let t = 0;
for (const s of shots) {
  console.log(`${t.toFixed(1).padStart(5)}  ${s.length.toFixed(1)} s  ${s.cam.padEnd(6)} ${s.what.padEnd(22)} race ${(s.from / RATE).toFixed(1)} s  ${s.line}`);
  t += s.length;
}
console.log(`${t.toFixed(1)} s, ${runs.length} skiers. Open /replay/?date=${day}`);
