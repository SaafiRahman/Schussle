// Checks runs: a Supabase Edge Function, the only way a run gets into the database.
//   POST /run  from the game, signed in: {day, track, board, loadout, runs: [{id, inputs}]}
//              board: put the best one on the leaderboard (otherwise only the stats count)
// The game sends only what was pressed. This skis every run again with the game's own simulation and
// takes the time and the stats from that, so a made-up time or stat can't be posted. The rules (today
// only, one best per player, copies, coins) are in post_runs in schema.sql.
// Put online with npm run run:deploy, which packs src/sim into it: again after EVERY change to the
// simulation or its numbers, or honest runs are refused (npm run build stops if it was forgotten).
import { decodeRLE, encodeRLE } from '../../../src/sim/replay.ts';
import { measureRun } from '../../../src/sim/runStats.ts';
import { createState, raceTime, step } from '../../../src/sim/skier.ts';
import { createWorld, type World } from '../../../src/sim/world.ts';
import type { Track } from '../../../src/track/types.ts';

interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
}

const SITE = 'https://schussle.com';
const ORIGINS = [SITE, 'https://www.schussle.com', 'http://localhost:5173'];
const MAX_BYTES = 400_000; // one request (a run is about 600 bytes)
const MAX_RUNS = 20;
const MAX_STEPS = 20_000; // pieces of run-length encoded input in one run
const MAX_TICKS = 220_000; // all runs of a request together: about an hour of skiing
const ALL_INPUTS = 31; // every key at once (INPUT in src/sim/skier.ts)

function reply(body: unknown, status = 200, origin: string | null = null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin && ORIGINS.includes(origin)) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-headers'] = 'authorization, apikey, content-type';
    headers['access-control-allow-methods'] = 'POST';
    headers['access-control-max-age'] = '86400';
    headers.vary = 'Origin';
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

// The day's mountain, from the site. Kept while this copy of the function lives.
const worlds = new Map<string, { key: string; world: World }>();
async function mountain(day: string, key: string): Promise<World | null> {
  const had = worlds.get(day);
  if (had?.key === key) return had.world;
  const res = await fetch(`${SITE}/tracks/${day}.json`);
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
  const t = (await res.json()) as Track;
  if (`${t.seed}.${t.reroll}.${t.generatorVersion}` !== key) return null;
  if (worlds.size > 3) worlds.clear();
  const world = createWorld(t);
  worlds.set(day, { key, world });
  return world;
}

const isRLE = (a: unknown): a is number[] =>
  Array.isArray(a) && a.length >= 2 && a.length <= MAX_STEPS && a.length % 2 === 0
  && a.every((n, i) => Number.isInteger(n) && (i % 2 ? n > 0 && n <= 54_000 : n >= 0 && n <= ALL_INPUTS));

export interface Checked {
  id: string;
  hash: string;
  time: number | null;
  ticks: number;
  inputs: number[];
  stats: ReturnType<typeof measureRun>;
  extra?: number; // seconds it took beyond the skiing, by the server's clock (runs.extra in schema.sql)
  device?: 'pc' | 'mobile'; // what the game says it was played on: looks only (the leaderboard shows it)
}
const hashOf = async (inputs: number[]): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(inputs));
  return [...new Uint8Array(digest).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
/** Ski a run again. time: null if it never finishes or misses a gate. */
export async function check(world: World, id: string, inputs: number[]): Promise<Checked> {
  const all = decodeRLE(inputs);
  const s = createState(world);
  let ticks = 0;
  while (ticks < all.length && !s.finished) step(s, all[ticks++], world);
  const used = all.slice(0, ticks); // anything after the finish is cut off
  return { id, hash: await hashOf(used), time: s.finished && !s.voided ? raceTime(s) : null, ticks, inputs: encodeRLE(used), stats: measureRun(world, used) };
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return reply(null, 204, origin);
  if (req.method !== 'POST') return reply({ error: 'not found' }, 404, origin);
  try {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return reply({ error: 'bad' }, 413, origin);
    const text = await req.text();
    if (text.length > MAX_BYTES) return reply({ error: 'bad' }, 413, origin);
    let b: { day?: unknown; track?: unknown; board?: unknown; loadout?: unknown; runs?: unknown };
    try {
      b = JSON.parse(text);
    } catch {
      return reply({ error: 'bad' }, 400, origin);
    }
    const runs = b?.runs as { id?: unknown; inputs?: unknown }[];
    if (typeof b?.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.day) || typeof b.track !== 'string' || b.track.length > 64
      || !Array.isArray(runs) || runs.length < 1 || runs.length > MAX_RUNS
      || !runs.every((r) => typeof r?.id === 'string' && /^[\w-]{1,40}$/.test(r.id) && isRLE(r.inputs))) return reply({ error: 'bad' }, 400, origin);
    let total = 0;
    for (const r of runs) for (let i = 1; i < (r.inputs as number[]).length; i += 2) total += (r.inputs as number[])[i];
    if (total > MAX_TICKS) return reply({ error: 'bad' }, 400, origin);

    // Who's asking: the sign-in token is checked by Supabase, never trusted as it is.
    const auth = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, authorization: req.headers.get('authorization') ?? '' },
    });
    if (!auth.ok) return reply({ error: 'signin' }, 401, origin);
    const user = (await auth.json()) as { id: string };

    // For the leaderboard: when the server heard this run start. Asked before anything slow, and never in the way of the run.
    const service = env.SUPABASE_SERVICE_ROLE_KEY;
    const mark = b.board !== true ? null : await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/run_mark`, {
      method: 'POST', headers: { apikey: service, authorization: `Bearer ${service}`, 'content-type': 'application/json' }, body: JSON.stringify({ p_user: user.id }),
    }).then((r) => (r.ok ? (r.json() as Promise<{ ticks: number; hash: string; ago: number } | null>) : null)).catch(() => null);

    const world = await mountain(b.day, b.track);
    if (!world) return reply({ error: 'track' }, 200, origin);
    const checked: Checked[] = [];
    for (const r of runs) {
      const c = await check(world, r.id as string, r.inputs as number[]);
      const d = (r as { device?: unknown }).device;
      if (d === 'pc' || d === 'mobile') c.device = d;
      if (mark && c.ticks > mark.ticks && (await hashOf(decodeRLE(r.inputs as number[]).slice(0, mark.ticks))) === mark.hash) {
        const extra = mark.ago - (c.ticks - mark.ticks) / 60;
        if (extra < 600) c.extra = Math.round(extra * 100) / 100; // (later than that: sent again after a lost connection)
      }
      checked.push(c);
    }

    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/post_runs`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_user: user.id, p_day: b.day, p_track: b.track, p_runs: checked, p_board: b.board === true, p_loadout: b.loadout ?? null }),
    });
    if (!res.ok) throw new Error(`post_runs: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return reply(await res.json(), 200, origin);
  } catch (err) {
    console.error(err); // shows in Supabase's function logs; the caller only hears that it failed
    return reply({ error: 'failed' }, 500, origin);
  }
}

// On Supabase (the tests call handle() themselves).
const deno = (globalThis as { Deno?: { serve(h: (r: Request) => Promise<Response>): void; env: { toObject(): Record<string, string> } } }).Deno;
deno?.serve((r) => handle(r, deno.env.toObject() as unknown as Env));
