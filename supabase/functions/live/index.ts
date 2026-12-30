// Checks runs of live matches: a Supabase Edge Function, like supabase/functions/run for the leaderboard.
//   POST /live  from the game, signed in: {room, inputs}   → {ok, time, best} or {error}
// The game sends only what was pressed; this skis it again with the game's own simulation. The rules
// (still in, not copied, time enough) are in live_finish in supabase/live.sql.
// Put online with npm run live:deploy: again after EVERY change to the simulation or its numbers.
import { decodeRLE } from '../../../src/sim/replay.ts';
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
const MAX_BYTES = 60_000;
const MAX_STEPS = 4000; // numbers of run-length encoded input
const MAX_TICKS = 60 * 330; // longer than a whole match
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

// Mountains, from the site. Kept while this copy of the function lives.
const worlds = new Map<string, World>();
async function mountain(map: string, track: string): Promise<World | null> {
  const key = `${map} ${track}`;
  const had = worlds.get(key);
  if (had) return had;
  const res = await fetch(`${SITE}/${map.startsWith('live-') ? 'live' : 'tracks'}/${map}.json`);
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
  const t = (await res.json()) as Track;
  if (`${t.seed}.${t.reroll}.${t.generatorVersion}` !== track) return null;
  if (worlds.size > 4) worlds.clear();
  const world = createWorld(t);
  worlds.set(key, world);
  return world;
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return reply(null, 204, origin);
  if (req.method !== 'POST') return reply({ error: 'not found' }, 404, origin);
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`${fn}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.json();
  };
  try {
    const text = await req.text();
    if (text.length > MAX_BYTES) return reply({ error: 'bad' }, 413, origin);
    let b: { room?: unknown; inputs?: unknown };
    try {
      b = JSON.parse(text);
    } catch {
      return reply({ error: 'bad' }, 400, origin);
    }
    const rle = b?.inputs as number[];
    if (typeof b?.room !== 'string' || !/^[A-Z0-9]{5}$/.test(b.room) || !Array.isArray(rle) || rle.length < 2 || rle.length > MAX_STEPS || rle.length % 2
      || !rle.every((n, i) => Number.isInteger(n) && (i % 2 ? n > 0 && n <= MAX_TICKS : n >= 0 && n <= ALL_INPUTS))
      || rle.reduce((a, n, i) => a + (i % 2 ? n : 0), 0) > MAX_TICKS) return reply({ error: 'bad' }, 400, origin);

    // Who's asking (Supabase checks the token) and which mountain, at the same time.
    const [auth, at] = await Promise.all([
      fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: req.headers.get('authorization') ?? '' } }),
      rpc('live_map', { p_room: b.room }) as Promise<{ map: string; track: string } | null>,
    ]);
    if (!auth.ok) return reply({ error: 'signin' }, 401, origin);
    if (!at) return reply({ error: 'gone' }, 200, origin);
    const user = (await auth.json()) as { id: string };
    const world = await mountain(at.map, at.track);
    if (!world) return reply({ error: 'track' }, 200, origin);

    const all = decodeRLE(rle);
    const s = createState(world);
    let ticks = 0;
    while (ticks < all.length && !s.finished) step(s, all[ticks++], world);
    if (!s.finished || s.voided) return reply({ error: 'unfinished' }, 200, origin);
    const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(all.slice(0, ticks)));
    const hash = [...new Uint8Array(digest).slice(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('');
    const time = raceTime(s);
    const res = await rpc('live_finish', { p_user: user.id, p_room: b.room, p_hash: hash, p_time: time, p_ticks: ticks });
    return reply({ ...res, time }, 200, origin);
  } catch (err) {
    console.error(err); // shows in Supabase's function logs; the caller only hears that it failed
    return reply({ error: 'failed' }, 500, origin);
  }
}

// On Supabase (the tests call handle() themselves).
const deno = (globalThis as { Deno?: { serve(h: (r: Request) => Promise<Response>): void; env: { toObject(): Record<string, string> } } }).Deno;
deno?.serve((r) => handle(r, deno.env.toObject() as unknown as Env));
