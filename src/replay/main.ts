// /replay/: makes the daily overlay video. Pick a day (yesterday unless ?date=YYYY-MM-DD), untick
// anyone who shouldn't be in it, watch it, and save it as a video file.
import { gameDate, profile, type Profile } from '../net/online.ts';
import { createWorld } from '../sim/world.ts';
import type { Track } from '../track/types.ts';
import { fetchRuns, replayRun, type OverlayRun, type RawRun } from './runs.ts';
import { Stage } from './stage.ts';
import { canRender, renderVideo } from './video.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const HIDDEN = 'skidle.overlayHide'; // names left out of the video, kept on this device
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
  const crowd = import.meta.env.DEV ? Number(query.get('crowd') ?? 0) : 0;
  if (import.meta.env.DEV && crowd > 0) {
    say(`Making up ${crowd} skiers …`);
    await breathe();
    raws = (await import('./crowd.ts')).crowd(world, crowd);
  } else {
    say('Getting the runs …');
    const got = await fetchRuns(world, (n, of) => say(`Getting the runs … ${n} of ${of}`));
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
  async function recast(): Promise<void> {
    const token = ++casting;
    ready = false;
    setPlaying(false);
    const runs = all.filter((r) => !hidden.has(r.name));
    await stage.setRuns(runs);
    const first = runs[0]?.name;
    if (first !== undefined && !crowd && !profiles.has(first)) {
      const p = await profile(first);
      if (typeof p !== 'string') profiles.set(first, p);
    }
    if (token !== casting) return; // another tick of a box since
    stage.profile = profiles.get(first ?? '') ?? null;
    seek.max = String(stage.cut.length);
    time = Math.min(time, stage.cut.length);
    ready = true;
    for (const b of [play, rec, seek]) b.disabled = !runs.length;
    say(runs.length ? `${runs.length} ${runs.length === 1 ? 'skier' : 'skiers'}, ${Math.round(stage.cut.length)} seconds` : 'Nobody is ticked.');
  }
  const frame = (now: number) => {
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    if (ready && !making) {
      if (playing) time += dt;
      if (playing && time >= stage.cut.length) {
        time = stage.cut.length;
        setPlaying(false);
      }
      stage.draw(time);
      seek.value = String(time);
      $('clock').textContent = `${time.toFixed(1)} / ${stage.cut.length.toFixed(1)} s`;
    }
    requestAnimationFrame(frame);
  };
  const toggle = () => {
    if (making || !ready || !stage.runs.length) return;
    if (!playing && time >= stage.cut.length) time = 0;
    setPlaying(!playing);
  };
  play.addEventListener('click', toggle);
  seek.addEventListener('input', () => {
    setPlaying(false);
    time = Number(seek.value);
  });
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || (e.target as HTMLElement).closest('button, a, input:not([type=range])')) return;
    e.preventDefault();
    toggle();
  });

  // --- Making the file.
  const controls = [...document.querySelectorAll<HTMLInputElement | HTMLButtonElement>('#panel input, #panel button')].filter((c) => c !== rec);
  async function makeVideo(): Promise<void> {
    if (!ready || !stage.runs.length) return;
    if (!canRender()) return say("This browser can't make video files. Use Chrome.");
    const before = controls.map((c) => c.disabled);
    controls.forEach((c) => (c.disabled = true));
    setPlaying(false);
    making = true;
    rec.textContent = 'Cancel';
    say('Making the video …');
    try {
      const blob = await renderVideo(stage.canvas, stage.cut.length, (t, step) => stage.draw(t, step), (k) => say(`Making the video … ${Math.round(k * 100)}%`), () => !making);
      if (blob) {
        const a = $<HTMLAnchorElement>('file');
        if (a.href) URL.revokeObjectURL(a.href);
        a.href = URL.createObjectURL(blob);
        a.download = `schussle-${date}.mp4`;
        a.textContent = `${a.download} (${(blob.size / 1e6).toFixed(0)} MB)`;
        a.hidden = false;
        a.click();
      }
      say(blob ? 'Saved to your downloads.' : 'Cancelled.');
    } catch (e) {
      console.error(e);
      say('Making the video failed. Try again.');
    }
    making = false;
    controls.forEach((c, i) => (c.disabled = before[i]));
    rec.textContent = 'Make video';
  }
  rec.addEventListener('click', () => (making ? (making = false) : void makeVideo()));

  await recast();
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
