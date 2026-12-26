// Posts to the Discord server: a Supabase Edge Function. pg_cron calls it every night at 12:30 am US Eastern,
// and again at 12:45 in case that failed (scripts/discord-deploy.ts sets that up). A day is only ever posted once.
//   POST /discord/share  { day }  from the game, signed in: post your own best run of today to #replays.
//   POST /discord  { watch: true }  with the same header, while the day is on: a new #1, one hour left, feedback from the game.
//   POST /discord  { roles: true }  with the same header, every minute: new members get the Schussler role.
//   POST /discord  { day?: 'YYYY-MM-DD' }  with header x-report-key: REPORT_KEY. No day = yesterday (US Eastern).
import { dailyPost, feedbackPost, hourPost, leadPost, sharePost, type Daily, type Feedback, type Lead, type Mountain, type Shared } from './post.ts';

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

/** Whatever is waiting to be posted while the day is on. The public ones are claimed before they're sent, so never twice. */
async function watch(env: Env, now: Date): Promise<Response> {
  const rpc = database(env), clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', hour: '2-digit', hour12: false });
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now), done: string[] = [], failed: string[] = [];
  const post = async (what: string, hook: string, body: unknown, undo: () => Promise<unknown>) => {
    const sent = await send(hook, body);
    if (sent.ok) return void done.push(what);
    await undo();
    throw new Error(`discord ${sent.status} ${(await sent.text()).slice(0, 200)}`);
  };
  const jobs: Record<string, () => Promise<void>> = {
    async lead() {
      const hook = env.DISCORD_HOOK_RECORDS, r = hook ? ((await rpc('discord_lead', { p_day: today })) as Lead | null) : null;
      if (!hook || !r) return;
      const m = await mountain(today);
      if (await rpc('discord_lead_claim', { p_day: today, p_user: r.user, p_time: r.time })) await post('lead', hook, leadPost(r, today, m.name), () => rpc('discord_lead_unclaim', { p_day: today, p_time: r.time }));
    },
    async hour() {
      const hook = env.DISCORD_HOOK_DAILY;
      if (!hook || clock.format(now) !== '23') return;
      const [r, m] = await Promise.all([rpc('discord_daily', { p_day: today }) as Promise<Daily>, mountain(today)]);
      if (r.top.length < 3 || !(await rpc('discord_claim', { p_kind: 'hour', p_day: today }))) return;
      await post('hour', hook, hourPost(r, m.name), () => rpc('discord_unclaim', { p_kind: 'hour', p_day: today }));
    },
    async feedback() {
      const hook = env.DISCORD_HOOK_DEV;
      if (!hook) return;
      for (const f of (await rpc('discord_feedback', {})) as Feedback[]) { // marked after it's sent: rather twice than lost
        await post('feedback', hook, feedbackPost(f), async () => {});
        await rpc('discord_feedback_done', { p_id: f.id });
      }
    },
  };
  for (const [name, job] of Object.entries(jobs)) await job().catch((err) => { console.error(name, err); failed.push(name); }); // one failing doesn't stop the others
  return new Response(`posted ${done.join(', ') || 'nothing'}${failed.length ? `; failed ${failed.join(', ')}` : ''}`, { status: failed.length ? 502 : 200 });
}

/** New members of the server get the Schussler role (user, 2026-12-26). Only someone with no role at all, so a role
 * set by hand is never undone; bots and people who haven't accepted the rules yet are left alone. */
interface Member { user: { id: string; bot?: boolean }; roles: string[]; pending?: boolean }
const ROLES_AT_ONCE = 20; // the rest a minute later: Discord limits how fast
async function giveRoles(env: Env): Promise<Response> {
  const { DISCORD_BOT_TOKEN: bot, DISCORD_SERVER: server, DISCORD_ROLE_PLAYER: role } = env;
  if (!bot || !server || !role) return new Response('no DISCORD_BOT_TOKEN, _SERVER or _ROLE_PLAYER', { status: 500 });
  const api = async (path: string, method = 'GET') => {
    const res = await fetch(`https://discord.com/api/v10/guilds/${server}/${path}`, { method, headers: { authorization: `Bot ${bot}` } });
    if (!res.ok) throw new Error(`discord ${method} ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  };
  let given = 0;
  try {
    const fresh: Member[] = [];
    for (let after = '0'; fresh.length < ROLES_AT_ONCE;) {
      const page = (await (await api(`members?limit=1000&after=${after}`)).json()) as Member[];
      fresh.push(...page.filter((m) => !m.user.bot && !m.pending && !m.roles.length));
      if (page.length < 1000) break;
      after = page[page.length - 1].user.id;
    }
    for (const m of fresh.slice(0, ROLES_AT_ONCE)) {
      await api(`members/${m.user.id}/roles/${role}`, 'PUT');
      given++;
    }
    return new Response(`roles given: ${given}`);
  } catch (err) {
    console.error(err);
    return new Response(`roles given: ${given}, then failed`, { status: 502 });
  }
}

export async function handle(req: Request, env: Env, now = new Date()): Promise<Response> {
  if (new URL(req.url).pathname.endsWith('/share')) return share(req, env);
  if (req.method !== 'POST' || !env.REPORT_KEY || req.headers.get('x-report-key') !== env.REPORT_KEY) return new Response('no', { status: 403 });
  const body = (await req.json().catch(() => null)) as { day?: string; watch?: boolean; roles?: boolean } | null, asked = body?.day;
  if (body?.roles) return giveRoles(env);
  if (!env.DISCORD_HOOK_DAILY) return new Response('no DISCORD_HOOK_DAILY', { status: 500 });
  if (body?.watch) return watch(env, now);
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
