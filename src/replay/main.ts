// /replay/: makes the daily overlay video. Pick a day (yesterday unless ?date=YYYY-MM-DD), untick
// anyone who shouldn't be in it, watch it, and save it as a video file.
import { dayTotals, gameDate, profile, type DayTotals, type Profile } from '../net/online.ts';
import { RECAP } from '../config.ts';
import { createWorld } from '../sim/world.ts';
import type { Track } from '../track/types.ts';
import { analyse } from './analysis.ts';
import { findClips, type Clip } from './clip.ts';
import { CAMS, direct, handOf, lengthOf, lineStartsOf, sayTime, startsOf, type Cam, type Edit, type Hand, type Shot } from './director.ts';
import { fetchRuns, replayRun, type OverlayRun, type RawRun } from './runs.ts';
import { Stage } from './stage.ts';
import { canRender, renderVideo } from './video.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const HIDDEN = 'skidle.overlayHide'; // names left out of the video, kept on this device
const MODE = 'skidle.overlayMode'; // 'classic', 'recap' or 'clip'
const EDITS = 'skidle.recap.'; // + date: your changes to that day's Recap v2 edit
const query = new URLSearchParams(location.search);
const say = (text: string): void => {
  $('status').textContent = text;
};
const breathe = () => new Promise((r) => setTimeout(r)); // lets the page update

function shift(date: string, by: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}
const wanted = query.get('date');
const date = wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) ? wanted : shift(gameDate(), -1);

function goTo(day: string): void {
  if (!day) return;
  const q = new URLSearchParams(location.search);
  q.set('date', day);
  location.search = q.toString();
}

function loadHidden(): Set<string> {
  try {
    const a: unknown = JSON.parse(localStorage.getItem(HIDDEN) ?? '[]');
    return new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

async function main(): Promise<void> {
  const day = $<HTMLInputElement>('day');
  day.value = date;
  day.max = gameDate();
  day.addEventListener('change', () => goTo(day.value));
  $('day-prev').addEventListener('click', () => goTo(shift(date, -1)));
  $<HTMLButtonElement>('day-next').disabled = date >= gameDate();
  $('day-next').addEventListener('click', () => goTo(shift(date, 1)));

  say('Loading the mountain …');
  const res = await fetch(`/tracks/${date}.json`);
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return say('There is no mountain for this day.');
  const world = createWorld((await res.json()) as Track);

  let raws: RawRun[];
  const lost: string[] = [];
  let totals: DayTotals | null = null; // for the recap's voiceover (how many played, how many new …); null: not said
  const crowd = import.meta.env.DEV ? Number(query.get('crowd') ?? 0) : 0;
  if (import.meta.env.DEV && crowd > 0) {
    say(`Making up ${crowd} players …`);
    await breathe();
    raws = await (await import('./crowd.ts')).crowd(world, crowd, (k) => say(`Making up ${crowd} players … ${k}`));
  } else {
    say('Getting the runs …');
    const [got, tot] = await Promise.all([fetchRuns(world, (n) => say(`Getting the runs … ${n}`)), dayTotals(date)]);
    totals = tot;
    if (!got) return say("Couldn't reach the leaderboard. Reload to try again.");
    raws = got.runs;
    lost.push(...got.failed);
  }
  const all: OverlayRun[] = [];
  for (let i = 0; i < raws.length; i++) {
    const r = replayRun(world, raws[i]);
    if (r) all.push(r);
    else lost.push(raws[i].name);
    if (i % 5 === 4) {
      say(`Replaying the runs … ${i + 1} of ${raws.length}`);
      await breathe();
    }
  }
  if (lost.length) {
    $('lost').hidden = false;
    $('lost').textContent = `Left out because the run couldn't be loaded or no longer replays: ${lost.join(', ')}`;
  }
  if (!all.length) return say('Nobody has a run to show for this day.');

  say('Building the mountain …');
  await breathe();
  const fonts = ['italic 900 80px "Sofia Sans Extra Condensed"', '800 80px "Sofia Sans Extra Condensed"', '700 40px "Sofia Sans"', '800 40px "Sofia Sans"'];
  await Promise.allSettled(fonts.map((f) => document.fonts.load(f, 'Schussle 0123'))); // offline: a plain font
  const stage = new Stage(world);
  if (import.meta.env.DEV) (window as unknown as { recapStage: Stage }).recapStage = stage; // for checking cameras from the dev tools
  $('view').append(stage.canvas);

  // --- Who's in it.
  const hidden = loadHidden();
  for (const r of all) {
    const row = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !hidden.has(r.name);
    const name = document.createElement('span');
    name.textContent = r.name;
    const time = document.createElement('b');
    time.textContent = r.time.toFixed(2);
    row.append(box, name, time);
    box.addEventListener('change', () => {
      if (box.checked) hidden.delete(r.name);
      else hidden.add(r.name);
      try {
        localStorage.setItem(HIDDEN, JSON.stringify([...hidden]));
      } catch {
        /* storage blocked: lasts this visit only */
      }
      void recast();
    });
    $('cast').append(row);
  }

  // --- Playing.
  const play = $<HTMLButtonElement>('play'), seek = $<HTMLInputElement>('seek'), rec = $<HTMLButtonElement>('record');
  let time = 0, playing = false, last = 0, ready = false, casting = 0;
  let making = false; // the video file is being made: that does the drawing
  const setPlaying = (on: boolean) => {
    playing = on;
    play.textContent = on ? 'Pause' : 'Play';
  };
  const profiles = new Map<string, Profile | null>(); // the winner's, for the end (none for a made-up crowd)
  const sayLength = () => {
    const n = stage.runs.length;
    say(n ? `${n} ${n === 1 ? 'Schussler' : 'Schusslers'}, ${Math.round(stage.length)} seconds${stage.edit ? `, ${stage.edit.shots.length} shots` : ''}` : 'Nobody is ticked.');
  };

  // --- Recap v2: the director's edit, which you can change shot by shot (kept on this device per day).
  let recap = localStorage.getItem(MODE) === 'recap', clipping = query.has('clip') || localStorage.getItem(MODE) === 'clip';
  if (clipping) recap = false;
  const sig = () => 'v16|' + stage.runs.map((r) => r.name).join('|'); // v2: edits saved before the camera fixes are rebuilt
  // Saved on this device, and in dev also in recaps/DATE.json (see vite.config.ts), so the edit can be
  // read and changed there: the page picks up changes to the file at once. User, 2026-12-19.
  type Saved = { sig: string; at?: number; style?: Edit['style']; shots: Shot[] };
  const fileUrl = `/__recap/${date}`;
  let disk: Saved | null = null, diskTimer = 0;
  async function readDisk(): Promise<Saved | null> {
    if (!import.meta.env.DEV) return null;
    try {
      const r = await fetch(fileUrl, { cache: 'no-store' });
      return r.ok ? ((await r.json()) as Saved) : null;
    } catch {
      return null;
    }
  }
  disk = await readDisk();
  function saveEdit(): void {
    if (!stage.edit || clipping) return;
    const saved: Saved = { sig: sig(), at: Date.now(), style: stage.edit.style, shots: stage.edit.shots };
    disk = saved;
    try {
      localStorage.setItem(EDITS + date, JSON.stringify(saved));
    } catch {
      /* storage full or blocked: this visit only */
    }
    if (!import.meta.env.DEV) return;
    clearTimeout(diskTimer);
    diskTimer = window.setTimeout(() => void fetch(fileUrl, { method: 'PUT', body: JSON.stringify(saved, null, 2) }).catch(() => {}), 400);
  }
  /** The newest save of this day's edit: on this device or in the file. */
  function lastSave(): Saved | null {
    let local: Saved | null = null;
    try {
      local = JSON.parse(localStorage.getItem(EDITS + date) ?? 'null') as Saved | null;
    } catch {
      /* ignore a broken save */
    }
    const ok = (s: Saved | null) => !!s && Array.isArray(s.shots) && s.shots.length > 0;
    if (!ok(disk)) return ok(local) ? local : null;
    if (!ok(local)) return disk;
    return (local!.at ?? 0) > (disk!.at ?? 0) ? local : disk;
  }
  /** Carry your changes over to a new edit: each shot matched by what it shows (kind and name). A
   * field counts as yours where it differs from what the director first gave it (for saves from
   * before that was kept: from what the director gives it now). */
  function keepHand(shots: Shot[], old: Shot[]): void {
    const left = [...old];
    for (const s of shots) {
      const i = left.findIndex((o) => o.kind === s.kind && o.what === s.what);
      if (i < 0) continue;
      const o = left.splice(i, 1)[0], was: Hand = o.auto ?? handOf(s);
      if (o.line !== was.line) s.line = o.line;
      if (o.caption !== was.caption) s.caption = o.caption;
      if (o.cam !== was.cam) s.cam = o.cam;
      if ((o.delay ?? 0) !== (was.delay ?? 0)) s.delay = o.delay;
      if (s.stat && o.stat && JSON.stringify(o.stat) !== JSON.stringify(was.stat)) s.stat = { ...o.stat };
    }
  }
  /** A story keeps its shots when the cast changes: only who each is about moves (places shift as people are unticked). */
  function sameStory(s: Saved): Shot[] {
    const was = s.sig.split('|').slice(1), now = (k: number) => (k < 0 ? -1 : stage.runs.findIndex((r) => r.name === was[k]));
    return s.shots.map((x) => ({ ...x, who: now(x.who), also: x.also?.map(now).filter((k) => k >= 0) }));
  }
  /** Fresh: let the director pick again (keeping your text unless `drop`). */
  function buildEdit(fresh = false, drop = false): void {
    if (!recap || !stage.runs.length) {
      stage.setEdit(null);
      renderShots();
      return;
    }
    let edit: Edit | null = null;
    const saved = drop ? null : lastSave();
    if (!fresh && saved?.sig === sig()) edit = { style: saved.style, shots: saved.shots, length: lengthOf(saved.shots) };
    if (!fresh && !edit && saved?.style === 'story') {
      edit = { style: 'story', shots: sameStory(saved), length: lengthOf(saved.shots) };
      stage.setEdit(edit);
      saveEdit();
    }
    if (!edit) {
      edit = direct(world, stage.runs, { ...stage.info, totals }, stage.endTick);
      if (saved) keepHand(edit.shots, saved.shots); // the cast or the director changed: keep your text
      fresh = true;
    }
    if (import.meta.env.DEV) { // what the analysis found, for tuning RECAP
      const a = analyse(world, stage.runs), nm = (k: number) => stage.runs[k].name;
      console.info('[recap] off-piste', a.off.map((l) => `${nm(l.who)} ${(l.from / 60).toFixed(1)}s ${((l.to - l.from) / 60).toFixed(1)}s long, s ${l.s0.toFixed(0)}→${l.s1.toFixed(0)} side ${l.side}, saved ${l.saved.toFixed(2)}, air ${l.air.toFixed(1)}, +${l.also}`).join(' | '));
      console.info('[recap] own air', a.air.map((j) => `${nm(j.who)} ${j.air.toFixed(1)}s`).join(' | '));
      console.info('[recap] shortcuts', a.shortcuts.map((s) => `#${s.i} ${s.takers.length} took, ${s.crashed.length} crashed, saves ${s.saved.toFixed(2)}${s.winnerSkipped ? ', winner skipped' : ''}`).join(' | '));
      console.info('[recap] hotspots', a.hotspots.map((h) => `${h.kind} ×${h.hits.length}`).join(' | '));
    }
    stage.setEdit(edit);
    if (fresh || !disk) saveEdit(); // and the first time, so the file has it
    renderShots();
  }
  const clockOf = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  function fits(): void {
    const e = stage.edit;
    if (!e) return;
    const starts = lineStartsOf(e);
    document.querySelectorAll<HTMLElement>('#shots .shot').forEach((li, i) => {
      const s = e.shots[i], note = li.querySelector('small')!;
      if (!s.line.trim()) {
        note.textContent = '';
        return;
      }
      let free = e.length - starts[i];
      for (let j = i + 1; j < e.shots.length; j++) if (e.shots[j].line.trim()) {
        free = starts[j] - starts[i];
        break;
      }
      if (e.style === 'story') { // cut to the real voice, so it always fits, unless the words changed since
        note.textContent = s.words ? '' : 'Changed: press Update voice to hear it';
        note.classList.toggle('over', !s.words);
        return;
      }
      const need = sayTime(s.line);
      note.textContent = `${s.delay ? `Said at ${clockOf(starts[i])}. ` : ''}About ${need.toFixed(1)} s to say, ${free.toFixed(1)} s before the next line`;
      note.classList.toggle('over', need > free);
    });
  }
  function renderShots(): void {
    $('recap').hidden = !recap;
    document.body.classList.toggle('recap', recap);
    $('mode-classic').classList.toggle('on', !recap && !clipping);
    $('mode-clip').classList.toggle('on', clipping);
    $('clip').hidden = !clipping;
    $('cast').hidden = clipping;
    $('mode-recap').classList.toggle('on', recap);
    const list = $('shots'), e = stage.edit;
    storyRow();
    list.innerHTML = '';
    if (!e) return;
    const starts = startsOf(e);
    e.shots.forEach((s, i) => {
      const li = document.createElement('li');
      li.className = `shot ${s.kind}`;
      const head = document.createElement('div');
      head.className = 'head';
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'go';
      go.textContent = clockOf(starts[i]);
      go.title = 'Jump here';
      go.addEventListener('click', () => {
        setPlaying(false);
        time = startsOf(stage.edit!)[i] + 0.01;
      });
      const what = document.createElement('span');
      const used = stage.camFor(s), label = (c: Cam) => CAMS.find(([v]) => v === c)?.[1] ?? c;
      what.textContent = `${s.what} · ${s.length.toFixed(1)} s` + (used.why ? ` · ${label(s.cam)} ${used.why}, using ${label(used.cam)}` : '');
      what.title = what.textContent;
      // Say the line a little into the shot (user, 2026-12-18): when the line before needs more room.
      const delay = document.createElement('input');
      delay.type = 'number';
      delay.className = 'delay';
      delay.min = '0';
      delay.max = String(Math.floor(s.length * 10) / 10);
      delay.step = '0.5';
      delay.value = String(s.delay ?? 0);
      delay.title = 'Say the line this many seconds into the shot';
      delay.addEventListener('input', () => {
        const v = Number(delay.value);
        s.delay = Number.isFinite(v) && v > 0 ? Math.min(v, s.length) : undefined;
        saveEdit();
        fits();
      });
      head.append(go, delay, what);
      if (s.kind !== 'ending') {
        const cam = document.createElement('select');
        for (const [v, label] of CAMS) cam.add(new Option(label, v, false, v === s.cam));
        cam.addEventListener('change', () => {
          s.cam = cam.value as Cam;
          saveEdit();
        });
        head.append(cam);
      }
      li.append(head);
      const input = (placeholder: string, value: string, set: (v: string) => void) => {
        const el = document.createElement('input');
        el.placeholder = placeholder;
        el.value = value;
        el.addEventListener('input', () => {
          set(el.value);
          saveEdit();
        });
        li.append(el);
      };
      if (e.style === 'story' ? s.kind !== 'hook' && !s.end : s.kind === 'hook') input('Words on screen', s.caption, (v) => (s.caption = v));
      if (s.stat) {
        const st = s.stat;
        input('Header label (e.g. Found the ditch)', st.label, (v) => (st.label = v));
        input('Big number (e.g. 8/25)', st.big, (v) => (st.big = v));
        input('Note under it (optional)', st.note ?? '', (v) => (st.note = v || undefined));
      }
      const line = document.createElement('textarea');
      line.rows = 2;
      line.placeholder = 'Voiceover (leave empty for none)';
      line.value = s.line;
      line.addEventListener('input', () => {
        s.line = line.value;
        if (e.style === 'story') s.words = undefined; // timed to the old words: npm run recap:story makes them again
        saveEdit();
        fits();
        storyRow();
      });
      li.append(line, document.createElement('small'));
      list.append(li);
    });
    fits();
  }
  // --- A story's sound (scripts/recap_audio.py, through the dev server): played along with the preview,
  // so the whole video can be watched before it's made (user, 2026-12-23).
  const clipSoundOn = $<HTMLInputElement>('clip-sound');
  const sound = new Audio(), soundOn = $<HTMLInputElement>('story-sound');
  let working = false, soundUrl = '';
  const isStory = () => recap && stage.edit?.style === 'story';
  const stale = () => !!stage.edit?.shots.some((s) => s.line.trim() && !s.words);
  const hears = () => (clipping ? clipSoundOn.checked : isStory() && soundOn.checked && !stale()) && !!soundUrl && !making;
  async function loadSound(): Promise<void> {
    if (!import.meta.env.DEV) return;
    const r = await fetch(`/__story/${date}/${clipping ? 'clip-sound' : 'sound'}`, { cache: 'no-store' }).catch(() => null);
    if (soundUrl) URL.revokeObjectURL(soundUrl);
    soundUrl = r?.ok ? URL.createObjectURL(await r.blob()) : '';
    if (soundUrl) sound.src = soundUrl;
    storyRow();
  }
  function storyRow(): void {
    $('story').hidden = !isStory();
    $('recap-tools').hidden = isStory(); // the v2 director's: they would replace the story
    $('story-note').textContent = working ? 'Making the voice …' : stale() ? 'Words changed: update the voice' : soundUrl ? '' : 'No sound yet: update the voice';
    $<HTMLButtonElement>('story-make').disabled = working || making;
  }
  soundOn.addEventListener('change', () => {
    if (!soundOn.checked) sound.pause();
  });
  $('story-make').addEventListener('click', async () => {
    if (working || !stage.edit) return;
    setPlaying(false);
    working = true;
    ready = false; // nothing to play or change till the new cut is in
    storyRow();
    clearTimeout(diskTimer); // the server writes the file now
    document.querySelectorAll<HTMLInputElement>('#shots input, #shots textarea, #shots select, #cast input').forEach((x) => (x.disabled = true));
    say('Making the voice and cutting the shots to it … about a minute');
    let done = 'The voice could not be made: is this npm run video?';
    try {
      const r = await fetch(`/__story/${date}/make`, { method: 'POST', body: JSON.stringify(stage.edit.shots.map((s) => ({ line: s.line.trim(), caption: s.caption, cam: s.cam }))) });
      done = await r.text();
      if (r.ok) {
        const f = await readDisk();
        if (f) {
          disk = f;
          stage.setEdit({ style: f.style, shots: f.shots, length: lengthOf(f.shots) });
          saveEdit();
        }
        await loadSound();
        seek.max = String(stage.length);
        time = 0;
        done = 'New voice ready. Press Play.';
      }
    } catch (e) {
      console.error(e);
    }
    working = false;
    ready = true;
    document.querySelectorAll<HTMLInputElement>('#cast input').forEach((x) => (x.disabled = false));
    renderShots();
    say(done);
  });
  let shown = -1;
  function markShot(): void {
    const e = stage.edit;
    if (!e) return;
    const starts = startsOf(e);
    let i = starts.length - 1;
    while (i > 0 && starts[i] > time) i--;
    if (i === shown) return;
    shown = i;
    document.querySelectorAll('#shots .shot').forEach((li, k) => li.classList.toggle('now', k === i));
    if (playing) document.querySelectorAll('#shots .shot')[i]?.scrollIntoView({ block: 'nearest' });
  }
  // --- The short daily clip: one moment, picked from the list (clip.ts).
  let clips: Clip[] = [], clip: Clip | null = null;
  async function pickClip(c: Clip): Promise<void> {
    const token = ++casting;
    clip = c;
    ready = false;
    setPlaying(false);
    time = 0;
    $<HTMLInputElement>('clip-words').value = c.headline;
    $('clips').querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', clips[i] === c));
    say('Building the clip …');
    await breathe();
    const { cast, edit } = c.build();
    stage.setEdit(null);
    await stage.setRuns(cast);
    if (token !== casting) return;
    stage.setEdit(edit);
    seek.max = String(stage.length);
    let note = '';
    if (import.meta.env.DEV) {
      const r = await fetch(`/__story/${date}/clip-make`, { method: 'POST', body: JSON.stringify({ kind: c.kind, shots: edit.shots }) }).catch(() => null);
      if (token !== casting) return;
      if (r?.ok) await loadSound();
      else [soundUrl, note] = ['', ' No sound: making it failed.'];
      if (token !== casting) return;
    }
    ready = true;
    for (const b of [play, rec, seek]) b.disabled = false;
    say(`${c.what}, ${stage.length.toFixed(1)} seconds.${note}`);
  }
  function showClips(all: OverlayRun[]): void {
    clips = findClips(world, all);
    renderShots();
    $('clips').replaceChildren(...clips.map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.what;
      b.addEventListener('click', () => void pickClip(c));
      return b;
    }));
  }
  $('clip-words').addEventListener('input', () => {
    if (!clip) return;
    clip.headline = $<HTMLInputElement>('clip-words').value;
    for (const s of stage.edit?.shots ?? []) s.caption = clip.headline;
  });
  clipSoundOn.addEventListener('change', () => {
    if (!clipSoundOn.checked) sound.pause();
  });
  $('mode-clip').addEventListener('click', () => {
    if (making || clipping) return;
    clipping = true;
    recap = false;
    try {
      localStorage.setItem(MODE, 'clip');
    } catch {
      /* this visit only */
    }
    time = 0;
    void recast();
  });
  const setMode = async (on: boolean) => {
    recap = on;
    try {
      localStorage.setItem(MODE, on ? 'recap' : 'classic');
    } catch {
      /* this visit only */
    }
    setPlaying(false);
    time = 0;
    if (clipping) { // back to the whole cast
      clipping = false;
      await recast();
      return void loadSound();
    }
    buildEdit();
    seek.max = String(stage.length);
    sayLength();
  };
  $('mode-classic').addEventListener('click', () => void setMode(false));
  $('mode-recap').addEventListener('click', () => void setMode(true));
  $('recap-rebuild').addEventListener('click', () => {
    buildEdit(true);
    seek.max = String(stage.length);
    sayLength();
  });
  $('recap-reset').addEventListener('click', () => {
    if (!confirm('Throw away all your changes to this day\'s edit?')) return;
    buildEdit(true, true);
    seek.max = String(stage.length);
    sayLength();
  });
  // The file was changed outside the page (by hand, or by Claude): use it now, staying where you are.
  import.meta.hot?.on('recap-file', async (d: { date: string }) => {
    if (d.date !== date || !recap) return;
    const f = await readDisk();
    if (!f || !Array.isArray(f.shots) || !f.shots.length) return;
    if (working) return; // our own new cut: taken when the sound is ready too
    disk = { ...f, at: Date.now() };
    stage.setEdit({ style: f.style, shots: f.shots, length: lengthOf(f.shots) });
    saveEdit();
    renderShots();
    seek.max = String(stage.length);
    time = Math.min(time, stage.length);
    sayLength();
    say('Edit reloaded from recaps/' + date + '.json');
  });
  const download = (name: string, text: string, type: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const lines = () => {
    const e = stage.edit!, starts = lineStartsOf(e);
    return e.shots.map((s, i) => ({ at: Math.round(starts[i] * 100) / 100, text: s.line.trim() })).filter((l) => l.text).sort((a, b) => a.at - b.at);
  };
  $('recap-script').addEventListener('click', () => {
    if (!stage.edit) return;
    const head = `Schussle recap · ${stage.info.mountain} · ${date} · ${stage.length.toFixed(1)} s`;
    download(`schussle-${date}-script.txt`, [head, '', ...lines().map((l) => `${clockOf(l.at)}  ${l.text}`)].join('\n') + '\n', 'text/plain');
  });
  $('recap-voice').addEventListener('click', () => {
    if (!stage.edit) return;
    download(`schussle-${date}-voice.json`, JSON.stringify({ date, length: stage.length, lines: lines() }, null, 2), 'application/json');
  });
  async function recast(): Promise<void> {
    const token = ++casting;
    ready = false;
    setPlaying(false);
    const runs = all.filter((r) => !hidden.has(r.name));
    if (clipping) {
      showClips(runs);
      if (clips.length) await pickClip(clips[0]);
      return;
    }
    await stage.setRuns(runs);
    const first = runs[0]?.name;
    if (first !== undefined && !crowd && !profiles.has(first)) {
      const p = await profile(first);
      if (typeof p !== 'string') profiles.set(first, p);
    }
    if (token !== casting) return; // another tick of a box since
    stage.profile = profiles.get(first ?? '') ?? null;
    buildEdit();
    seek.max = String(stage.length);
    time = Math.min(time, stage.length);
    ready = true;
    for (const b of [play, rec, seek]) b.disabled = !runs.length;
    sayLength();
  }
  const frame = (now: number) => {
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    if (ready && !making) {
      // With sound, the sound is the clock: picture and voice can't drift apart, however slow the drawing.
      const heard = playing && hears() && time < sound.duration - 0.05;
      if (heard) {
        if (sound.paused || Math.abs(sound.currentTime - time) > 0.4) {
          sound.currentTime = time;
          void sound.play().catch(() => ((clipping ? clipSoundOn : soundOn).checked = false));
        } else time = sound.currentTime;
      } else {
        if (!sound.paused) sound.pause();
        if (playing) time += dt;
      }
      if (playing && time >= stage.length) {
        time = stage.length;
        setPlaying(false);
      }
      stage.draw(time);
      seek.value = String(time);
      $('clock').textContent = `${time.toFixed(1)} / ${stage.length.toFixed(1)} s${stage.length > RECAP.hardMax ? ' · OVER 60 s, cut it' : ''}`;
      $('clock').style.color = stage.length > RECAP.hardMax ? '#ff5a5a' : '';
      markShot();
    }
    requestAnimationFrame(frame);
  };
  const toggle = () => {
    if (making || !ready || !stage.runs.length) return;
    if (!playing && time >= stage.length) time = 0;
    setPlaying(!playing);
  };
  play.addEventListener('click', toggle);
  seek.addEventListener('input', () => {
    setPlaying(false);
    time = Number(seek.value);
  });
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || (e.target as HTMLElement).closest('button, a, input:not([type=range]), textarea, select, [contenteditable]')) return; // typing: a space is a space
    e.preventDefault();
    toggle();
  });

  // --- Making the file.
  const controls = [...document.querySelectorAll<HTMLInputElement | HTMLButtonElement>('#panel input, #panel button')].filter((c) => c !== rec);
  async function makeVideo(): Promise<void> {
    if (!ready || !stage.runs.length) return;
    if (!canRender()) return say("This browser can't make video files. Use Chrome.");
    // Videos over 60 s get claimed on YouTube (user, 2026-12-22): never make one.
    if (isStory() && (stale() || !soundUrl)) return say('Press Update voice first: the words and the sound have to match.');
    if (stage.length > RECAP.hardMax) return say(`This video is ${stage.length.toFixed(1)} s. Cut it to ${RECAP.hardMax} s or less first (YouTube claims anything over 60 s).`);
    const before = controls.map((c) => c.disabled);
    controls.forEach((c) => (c.disabled = true));
    setPlaying(false);
    making = true;
    stage.captions = false; // TikTok makes the captions (user, 2026-12-18): the file has none
    rec.textContent = 'Cancel';
    say('Making the video …');
    try {
      const blob = await renderVideo(stage.canvas, stage.length, (t, step) => stage.draw(t, step), (k) => say(`Making the video … ${Math.round(k * 100)}%`), () => !making);
      let kept = '';
      if (blob && (isStory() || (clipping && soundUrl))) { // the sound goes in, and the finished video lands on the Desktop
        say('Adding the sound …');
        const r = await fetch(`/__story/${date}/${clipping ? 'clip-video' : 'video'}`, { method: 'POST', body: blob }).catch(() => null);
        kept = r?.ok ? await r.text() : '';
      }
      if (blob && !kept) {
        const a = $<HTMLAnchorElement>('file');
        if (a.href) URL.revokeObjectURL(a.href);
        a.href = URL.createObjectURL(blob);
        a.download = `schussle-${date}${clipping ? '-clip' : stage.edit ? '-recap' : ''}.mp4`;
        a.textContent = `${a.download} (${(blob.size / 1e6).toFixed(0)} MB)`;
        a.hidden = false;
        a.click();
      }
      say(kept ? `Saved with sound: ${kept}` : blob ? (isStory() || clipping ? 'Saved to your downloads WITHOUT sound: adding it failed.' : 'Saved to your downloads.') : 'Cancelled.');
    } catch (e) {
      console.error(e);
      say('Making the video failed. Try again.');
    }
    making = false;
    stage.captions = true;
    controls.forEach((c, i) => (c.disabled = before[i]));
    rec.textContent = 'Make video';
  }
  rec.addEventListener('click', () => (making ? (making = false) : void makeVideo()));

  await recast();
  if (!clipping) await loadSound();
  requestAnimationFrame(frame);
  if (import.meta.env.DEV) {
    (window as unknown as { overlay: unknown }).overlay = {
      stage, all,
      seek: (t: number) => {
        setPlaying(false);
        time = t;
        stage.draw(t);
      },
    };
  }
}

main().catch((e: unknown) => {
  console.error(e);
  say('Something went wrong. Reload to try again.');
});
