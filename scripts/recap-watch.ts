// "Watch" a day's recap edit without a screen: replays every run in the video and says, shot by shot,
// what actually happens on screen (who leads and by how much, overtakes, crashes, jumps, who the
// camera follows), so the voiceover can be written about what's really there (step 2 of the script,
// see vault/Design/Recap Video v2.md).
// Usage: npm run recap:watch -- 2026-12-19     (reads recaps/2026-12-19.json, the edit /replay/ saved)
// Needs SUPABASE_ACCESS_TOKEN in .env.local (see scripts/db-push.ts). Only reads.
import { existsSync, readFileSync } from 'node:fs';
import { SIM } from '../src/config.ts';
import { replayRun, FLAG, PROGRESS_EVERY, type OverlayRun } from '../src/replay/runs.ts';
import { lineStartsOf, lengthOf, sayTime, startsOf, type Edit, type Shot } from '../src/replay/director.ts';
import { createWorld, newHit } from '../src/sim/world.ts';
import type { Track } from '../src/track/types.ts';

const token = process.env.SUPABASE_ACCESS_TOKEN
  ?? (existsSync('.env.local') ? /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'))?.[1] : undefined);
if (!token) throw new Error('No SUPABASE_ACCESS_TOKEN in .env.local.');
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];
async function sql<T>(query: string): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`Database: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json() as Promise<T[]>;
}
const sql2 = <T,>(q: string) => sql<T>(query(q));
// Runs on past mountains are marked (run_stats.past, 2026-12-21) and left out; before that column exists, there are none.
const hasPast = (await sql<{ n: number }>(`select count(*)::int n from information_schema.columns where table_name = 'run_stats' and column_name = 'past'`))[0]?.n > 0;
const query = (q: string) => (hasPast ? q : q.replace(/ and not (s\.|x\.)?past/g, ''));

const day = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) throw new Error('Usage: npm run recap:watch -- YYYY-MM-DD');
const track = JSON.parse(readFileSync(`public/tracks/${day}.json`, 'utf8')) as Track;
const world = createWorld(track);
const key = `${track.seed}.${track.reroll}.${track.generatorVersion}`;
const editFile = `recaps/${day}.json`;
if (!existsSync(editFile)) throw new Error(`No ${editFile}: open /replay/?date=${day} in Recap v2 first (it saves the edit there).`);
const edit = JSON.parse(readFileSync(editFile, 'utf8')) as Edit & { sig?: string };

// The cast, in the video's order (the board: fastest first, the first to set a time ahead on a tie).
const rows = await sql2<{ name: string; time: number; inputs: number[]; loadout: unknown; title: string | null; first: string }>(`
  select p.name, r.time, r.inputs, r.loadout, p.title,
    (select min(d) from (select min(day) d from runs where user_id = r.user_id union all select min(day) from run_stats where user_id = r.user_id and not past) m)::text as first
  from runs r join profiles p on p.id = r.user_id
  where r.day = '${day}' and r.track = '${key}' order by r.time, r.achieved_at limit 5000`); // everyone, as the video (2026-12-21)
const cast: (OverlayRun & { first: string })[] = [];
const wanted = edit.sig?.split('|').slice(1); // the names /replay/ had ticked, in order
for (const r of rows) {
  if (wanted && !wanted.includes(r.name)) continue;
  const o = replayRun(world, r);
  if (o) cast.push({ ...o, first: r.first });
}
const n = cast.length, RATE = SIM.tickRate;
const hit = newHit();
const sOf = (x: number, z: number) => world.nearRoute(x, z, hit).s;
const progAt = (r: OverlayRun, tick: number) => r.progress[Math.min(r.progress.length - 1, Math.max(0, Math.floor(tick / PROGRESS_EVERY)))];
/** When a run first got s metres down the course (ticks), or null. */
const tickAt = (r: OverlayRun, s: number) => {
  for (let i = 0; i < r.progress.length; i++) if (r.progress[i] >= s) return i * PROGRESS_EVERY;
  return null;
};
const done = (r: OverlayRun, tick: number) => tick >= r.finishTick;
/** The order at a tick: finished first (by time), then by distance down. */
function order(tick: number): number[] {
  return cast.map((_, i) => i).sort((a, b) => {
    const A = cast[a], B = cast[b];
    if (done(A, tick) || done(B, tick)) return done(A, tick) && done(B, tick) ? A.time - B.time : done(A, tick) ? -1 : 1;
    return progAt(B, tick) - progAt(A, tick);
  });
}
/** Seconds behind the leader at the same spot (where the trailing one is now). */
function gap(lead: number, other: number, tick: number): number | null {
  if (done(cast[other], tick)) return cast[other].time - cast[lead].time;
  const t = tickAt(cast[lead], progAt(cast[other], tick));
  return t === null ? null : (tick - t) / RATE;
}
const kmh = (ms: number) => Math.round(ms * 3.6);
const f1 = (v: number) => v.toFixed(1), f2 = (v: number) => v.toFixed(2);
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const L = track.finishS;

// --- The whole race
const out: string[] = [];
const say = (s = '') => out.push(s);
const crashes = cast.map((r) => r.mishaps.filter((m) => m.tick <= r.finishTick).length);
const times = cast.map((r) => r.time).sort((a, b) => a - b);
say(`# ${day}: ${n} skiers in the video, course ${Math.round(L)} m`);
say(`Winner ${cast[0].name} ${f2(cast[0].time)} s; 2nd ${cast[1]?.name} +${f2(cast[1].time - cast[0].time)}; 3rd ${cast[2]?.name} +${f2(cast[2].time - cast[0].time)}; 10th +${f2((cast[9]?.time ?? 0) - cast[0].time)}; median ${f2(times[Math.floor(n / 2)])} s; slowest ${f2(times[n - 1])} s`);
say(`First-timers in the video: ${cast.filter((r) => r.first === day).length} of ${n}; in the top 10: ${cast.slice(0, 10).filter((r) => r.first === day).map((r) => r.name).join(', ') || 'none'}`);
say(`Crash-free runs: ${crashes.filter((c) => c === 0).length} of ${n} (top 10: ${cast.slice(0, 10).map((r, i) => `${r.name} ${crashes[i]}`).join(', ')})`);
const fast = cast.map((r, i) => [i, r.topSpeed] as const).sort((a, b) => b[1] - a[1]);
const airs = cast.map((r, i) => [i, r.longestAir] as const).sort((a, b) => b[1] - a[1]);
say(`Top speed: ${fast.slice(0, 3).map(([i, v]) => `${cast[i].name} ${kmh(v)} km/h`).join(', ')}; winner ${kmh(cast[0].topSpeed)}`);
say(`Longest air: ${airs.slice(0, 3).map(([i, v]) => `${cast[i].name} ${f1(v)} s`).join(', ')}`);
// Who led where (by distance down), every second.
const leads: string[] = [];
let leader = -1;
for (let t = RATE; t < cast[0].finishTick; t += RATE / 2) {
  const o = order(t)[0];
  if (o !== leader) {
    leads.push(`${cast[o].name} @${f1(t / RATE)}s/${Math.round(progAt(cast[o], t))}m`);
    leader = o;
  }
}
say(`Leader changes: ${leads.join(' → ')}`);
for (const q of [0.25, 0.5, 0.75]) {
  const t = tickAt(cast[0], L * q)!;
  const o = order(t);
  say(`At ${q * 100}% (${Math.round(L * q)} m, winner's ${f1(t / RATE)} s): ${o.slice(0, 5).map((i) => `${cast[i].name}${i === o[0] ? '' : ` +${f2(gap(o[0], i, t) ?? 0)}`}`).join(', ')}`);
}
// Biggest climbs into the top 10 in the second half.
const half = tickAt(cast[0], L * 0.5)!, mid = order(half);
const climbs = cast.slice(0, 10).map((r, i) => ({ r, from: mid.indexOf(i) + 1, to: i + 1 })).filter((c) => c.from - c.to >= 3).sort((a, b) => (b.from - b.to) - (a.from - a.to));
say(`Second-half climbers (top 10): ${climbs.map((c) => `${c.r.name} ${c.from}→${c.to}`).join(', ') || 'none'}`);
say(`Shortcuts: ${track.shortcuts.map((sc, k) => `#${k} ${sc.kind ?? ''} ${cast.filter((r) => r.shortcuts.some((x) => x.i === k)).length}/${n} (top 10: ${cast.slice(0, 10).filter((r) => r.shortcuts.some((x) => x.i === k)).length})`).join('; ')}`);

// --- The day off the course: when the #1 changed hands, how hard people tried, who improved most,
// first-timers, devices, past winners (for stories the race alone doesn't tell).
const D = `'${day}'`;
const et = (col: string, f = 'HH24:MI') => `to_char(${col} at time zone 'America/New_York', '${f}')`;
const rec = await sql2<{ name: string; t: string; at: string }>(`with f as (select s.user_id, p.name, s.time, coalesce(s.created_at, s.updated_at) at from run_stats s join profiles p on p.id = s.user_id where s.day = ${D} and not s.past and s.finished and s.time is not null),
  o as (select *, min(time) over (order by at rows between unbounded preceding and 1 preceding) prev from f)
  select name, round(time::numeric, 2)::text t, ${et('at')} at from o where prev is null or time < prev order by o.at`);
say('');
say(`## The day (times US Eastern)`);
say(`#1 changed hands ${rec.length} times: ${rec.map((r) => `${r.name} ${r.t} @${r.at}`).join(' → ')}`);
const tops = await sql2<{ rk: number; name: string; device: string; best: string; attempts: number; first_finish: string; first_at: string; last_at: string; first_day: boolean }>(`
  with b as (select r.user_id, p.name, r.time, r.device, row_number() over (order by r.time, r.achieved_at) rk from runs r join profiles p on p.id = r.user_id where r.day = ${D} and r.track = '${key}')
  select b.rk, b.name, b.device, round(b.time::numeric, 2)::text best, count(s.*) attempts,
    round((array_agg(s.time order by coalesce(s.created_at, s.updated_at)) filter (where s.finished))[1]::numeric, 2)::text first_finish,
    ${et('min(coalesce(s.created_at, s.updated_at))')} first_at, ${et('max(coalesce(s.created_at, s.updated_at))')} last_at,
    not exists (select 1 from runs x where x.user_id = b.user_id and x.day < ${D}) and not exists (select 1 from run_stats x where x.user_id = b.user_id and x.day < ${D} and not x.past) first_day
  from b left join run_stats s on s.user_id = b.user_id and s.day = ${D} and not s.past where b.rk <= 15 group by b.rk, b.name, b.device, b.time, b.user_id order by 1`);
for (const r of tops) say(`  ${r.rk}. ${r.name} ${r.best} (${r.device ?? '?'}${r.first_day ? ', FIRST DAY' : ''}): ${r.attempts} attempts ${r.first_at}–${r.last_at}, first finish ${r.first_finish}`);
const most = await sql2<{ name: string; n: number; rk: number }>(`select p.name, count(*) n, (select rk from (select user_id, row_number() over (order by time) rk from runs where day = ${D}) x where x.user_id = s.user_id) rk
  from run_stats s join profiles p on p.id = s.user_id where s.day = ${D} and not s.past group by s.user_id, p.name order by n desc limit 5`);
say(`Most attempts: ${most.map((r) => `${r.name} ${r.n} (finished #${r.rk ?? '-'})`).join(', ')}`);
const up = await sql2<{ name: string; first: string; best: string; n: number }>(`with f as (select s.user_id, (array_agg(s.time order by coalesce(s.created_at, s.updated_at)))[1] first, min(s.time) best, count(*) n from run_stats s where s.day = ${D} and not s.past and s.finished group by 1)
  select p.name, round(first::numeric, 2)::text first, round(best::numeric, 2)::text best, n from f join profiles p on p.id = f.user_id order by first - best desc limit 4`);
say(`Biggest improvement (first finish → best): ${up.map((r) => `${r.name} ${r.first} → ${r.best} in ${r.n} finishes`).join(', ')}`);
const close = await sql2<{ rk: number; name: string; ahead: string; gap: string }>(`with b as (select p.name, r.time, row_number() over (order by r.time) rk, lag(p.name) over (order by r.time) ahead, r.time - lag(r.time) over (order by r.time) gap from runs r join profiles p on p.id = r.user_id where r.day = ${D})
  select rk, name, ahead, round(gap::numeric, 3)::text gap from b where gap is not null order by gap limit 3`);
say(`Closest on the board: ${close.map((r) => `#${r.rk} ${r.name} ${r.gap} s behind ${r.ahead}`).join(', ')}`);
const dev = await sql2<{ device: string; top10: number; n: number; best: number }>(`with b as (select device, row_number() over (order by time) rk from runs where day = ${D}) select device, count(*) filter (where rk <= 10) top10, count(*) n, min(rk) best from b group by 1`);
say(`Devices: ${dev.map((d) => `${d.device ?? '?'} ${d.n} (top 10: ${d.top10}, best #${d.best})`).join(', ')}`);
const past = await sql2<{ day: string; name: string }>(`select r.day::text, p.name from runs r join profiles p on p.id = r.user_id where r.day < ${D} and r.day >= ${D}::date - 7 and r.time = (select min(time) from runs x where x.day = r.day) order by 1`);
say(`Past winners: ${past.map((r) => `${r.day.slice(5)} ${r.name}`).join(', ')}`);

// --- Shot by shot
const starts = startsOf(edit);
edit.shots.forEach((sh: Shot, j) => {
  const a = sh.from, b = Math.round(sh.from + sh.length * sh.rate * RATE);
  say('');
  say(`## ${clock(starts[j])}–${clock(starts[j] + sh.length)} (${f1(sh.length)} s) ${sh.kind} / ${sh.cam}: ${sh.what}`);
  if (sh.stat) say(`   on screen: ${sh.stat.label} | ${sh.stat.big}${sh.stat.note ? ` | ${sh.stat.note}` : ''}`);
  if (sh.caption) say(`   caption: ${sh.caption}`);
  // The same fit check as the editor in /replay/ (sayTime, time until the next line), so both agree.
  const ls = lineStartsOf(edit), nextLine = edit.shots.findIndex((x, k) => k > j && x.line.trim());
  const free = (nextLine < 0 ? lengthOf(edit.shots) : ls[nextLine]) - ls[j], need = sh.words ? 0 : sayTime(sh.line); // a story's shots are cut to the real voice already
  say(`   line now: "${sh.line}"${sh.line.trim() ? ` (~${f1(need)} s to say, ${f1(free)} s before the next line${need > free ? ' · OVER' : ''})` : ''}`);
  if (sh.kind === 'ending') return;
  say(`   race clock ${f1(a / RATE)}–${f1(b / RATE)} s${sh.rate !== 1 ? ` (rate ${sh.rate})` : ''}`);
  const o0 = order(a), o1 = order(b);
  say(`   order at end: ${o1.slice(0, 5).map((i, k) => `${k + 1}. ${cast[i].name}${k ? ` +${f2(gap(o1[0], i, b) ?? 0)}` : ` ${Math.round(Math.min(progAt(cast[i], b), L))}m`}`).join(', ')}`);
  const moved = cast.slice(0, 10).map((_, i) => i).filter((i) => o0.indexOf(i) !== o1.indexOf(i) && Math.min(o0.indexOf(i), o1.indexOf(i)) < 10)
    .map((i) => `${cast[i].name} ${o0.indexOf(i) + 1}→${o1.indexOf(i) + 1}`);
  if (moved.length) say(`   top-10 moves: ${moved.join(', ')}`);
  const inShot = cast.flatMap((r, i) => r.mishaps.filter((m) => m.tick >= a && m.tick < b).map((m) => ({ i, m })));
  if (sh.spot) {
    const sp = sOf(sh.spot[0], sh.spot[1]);
    const passing = cast.filter((r) => { const t = tickAt(r, sp); return t !== null && t >= a && t < b; }).length;
    const near = inShot.filter(({ m }) => Math.hypot(m.x - sh.spot![0], m.z - sh.spot![1]) < 50);
    say(`   spot ${Math.round(sp)} m down (${Math.round((sp / L) * 100)}%): ${passing} skiers pass it in the shot; ${near.length} crash within 50 m${near.length ? ` (${near.slice(0, 6).map(({ i, m }) => `${cast[i].name}${m.fall ? ' fell' : ''}`).join(', ')})` : ''}`);
  }
  say(`   crashes anywhere in the shot: ${inShot.length}`);
  // Put back up the hill (a respawn): a jump in position from one tick to the next.
  const back = cast.flatMap((r) => {
    const f = r.frames, at: { name: string; t: number; to: number }[] = [];
    for (let t = Math.max(1, a); t < Math.min(b, f.length); t++) if (Math.hypot(f.x[t] - f.x[t - 1], f.z[t] - f.z[t - 1]) > 4) at.push({ name: r.name, t, to: sOf(f.x[t], f.z[t]) });
    return at;
  });
  if (back.length) say(`   put back up the hill in the shot: ${back.map((x) => `${x.name} @${f1(x.t / RATE)}s to ${Math.round(x.to)} m`).join(', ')}`);
  for (const w of [sh.who, ...(sh.also ?? [])].filter((w) => w >= 0)) {
    const r = cast[w];
    let air = 0, run = 0, tuck = 0, maxV = 0;
    for (let t = a; t < Math.min(b, r.frames.length); t++) {
      const fl = r.frames.flags[t];
      run = fl & FLAG.AIR ? run + 1 : 0;
      air = Math.max(air, run);
      if (fl & FLAG.TUCK) tuck++;
      maxV = Math.max(maxV, r.frames.speed[t]);
    }
    const mine = r.mishaps.filter((m) => m.tick >= a && m.tick < b).length;
    say(`   follows ${r.name} (#${w + 1} final, ${r.first === day ? 'first day ever' : `playing since ${r.first}`}): place ${o0.indexOf(w) + 1}→${o1.indexOf(w) + 1}, ${Math.round(progAt(r, a))}→${Math.round(progAt(r, b))} m, top ${kmh(maxV)} km/h, tuck ${Math.round((tuck / Math.max(1, b - a)) * 100)}%${air > 6 ? `, air ${f1(air / RATE)} s` : ''}${mine ? `, crashes ${mine}` : ''}${b >= r.finishTick && a <= r.finishTick ? `, FINISHES ${f2(r.time)}` : ''}`);
  }
});
console.log(out.join('\n'));
