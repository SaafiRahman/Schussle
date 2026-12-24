// Posts to the Discord server: a Supabase Edge Function. pg_cron calls it every night at 12:30 am US Eastern,
// and again at 12:45 in case that failed (scripts/discord-deploy.ts sets that up). A day is only ever posted once.
//   POST /discord/share  { day }  from the game, signed in: post your own best run of today to #replays.
//   POST /discord  { day?: 'YYYY-MM-DD' }  with header x-report-key: REPORT_KEY. No day = yesterday (US Eastern).
import { dailyPost, sharePost, type Daily, type Mountain, type Shared } from './post.ts';

type Env = Record<string, string | undefined>;
const SITE = 'https://schussle.com';
const ORIGINS = [SITE, 'https://www.schussle.com', 'http://localhost:5173', 'http://localhost:5174'];
const next = (day: string, by: number) => new Date(Date.parse(`${day}T12:00:00Z`) + by * 864e5).toISOString().slice(0, 10);

type Rpc = (fn: string, body: unknown) => Promise<unknown>;
const database = (env: Env): Rpc => async (fn, body) => {
  const key = env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn} ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
};
const mountain = async (d: string): Promise<Mountain> => {
  const res = await fetch(`${SITE}/tracks/${d}.json`);
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) throw new Error(`no mountain for ${d}`);
  return (await res.json()) as Mountain;
};
const send = (hook: string, post: unknown) => fetch(`${hook}?wait=true`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(post) });

/** The game only says which day it is: the name, time and text all come from the database. */
async function share(req: Request, env: Env): Promise<Response> {
  const origin = req.headers.get('origin');
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin && ORIGINS.includes(origin)) Object.assign(headers, {
    'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST', vary: 'Origin',
  });
  const reply = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return reply(null, 204);
  if (req.method !== 'POST') return reply({ error: 'not found' }, 404);
  try {
    if (!env.DISCORD_HOOK_REPLAYS) throw new Error('no DISCORD_HOOK_REPLAYS');
    const day = ((await req.json().catch(() => null)) as { day?: unknown } | null)?.day;
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return reply({ error: 'bad' }, 400);
    // Who's asking: the sign-in token is checked by Supabase, never trusted as it is.
    const auth = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY ?? '', authorization: req.headers.get('authorization') ?? '' } });
    if (!auth.ok) return reply({ error: 'signin' }, 401);
    const user = (await auth.json()) as { id: string };
    const rpc = database(env);
    const m = await mountain(day);
    const r = (await rpc('discord_share', { p_user: user.id, p_day: day })) as Shared | { error: string };
    if ('error' in r) return reply(r);
    const sent = await send(env.DISCORD_HOOK_REPLAYS, sharePost(r, day, m.name));
    if (!sent.ok) {
      await rpc('discord_unshare', { p_id: r.id });
      throw new Error(`discord ${sent.status} ${(await sent.text()).slice(0, 200)}`);
    }
    return reply({ ok: true });
  } catch (err) {
    console.error(err);
    return reply({ error: 'failed' }, 502);
  }
}

export async function handle(req: Request, env: Env, now = new Date()): Promise<Response> {
  if (new URL(req.url).pathname.endsWith('/share')) return share(req, env);
  if (req.method !== 'POST' || !env.REPORT_KEY || req.headers.get('x-report-key') !== env.REPORT_KEY) return new Response('no', { status: 403 });
  if (!env.DISCORD_HOOK_DAILY) return new Response('no DISCORD_HOOK_DAILY', { status: 500 });
  const asked = ((await req.json().catch(() => null)) as { day?: string } | null)?.day;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now);
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : next(today, -1);
  if (day >= today) return new Response('that day is not over', { status: 400 });

  const rpc = database(env);
  try {
    const [r, was, is] = await Promise.all([rpc('discord_daily', { p_day: day }) as Promise<Daily>, mountain(day), mountain(next(day, 1))]);
    const post = dailyPost(r, was, is);
    if (!(await rpc('discord_claim', { p_kind: 'daily', p_day: day }))) return new Response(`${day} was posted already`);
    // If the connection drops here we can't tell whether it was posted, so it stays claimed: better none than two.
    const sent = await send(env.DISCORD_HOOK_DAILY, post);
    if (!sent.ok) {
      await rpc('discord_unclaim', { p_kind: 'daily', p_day: day });
      throw new Error(`discord ${sent.status} ${(await sent.text()).slice(0, 200)}`);
    }
    return new Response(`posted ${day}`);
  } catch (err) {
    console.error(err);
    return new Response('failed, see the logs', { status: 502 });
  }
}

// On Supabase (tests call handle() themselves).
const deno = (globalThis as { Deno?: { serve(h: (r: Request) => Promise<Response>): void; env: { toObject(): Env } } }).Deno;
deno?.serve((r) => handle(r, deno.env.toObject()));
