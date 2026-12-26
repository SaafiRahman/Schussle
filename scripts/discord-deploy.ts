// Put the Discord posts (nightly results, runs shared from the game) online (supabase/discord.sql and supabase/functions/discord) and schedule the nightly one.
// Needs in .env.local: SUPABASE_ACCESS_TOKEN, DISCORD_HOOK_DAILY, _REPLAYS, _RECORDS and _DEV (scripts/discord-setup.ts makes them) and
// REPORT_KEY, with its copy in the database's vault (npm run report:deploy makes both). Safe to run again. This switches the posts on.
// New members get the Schussler role: needs DISCORD_BOT_TOKEN, and Server Members Intent on in the bot's settings.
// Usage: node --experimental-strip-types --no-warnings scripts/discord-deploy.ts
import { readFileSync } from 'node:fs';

const here = (f: string) => decodeURI(new URL(`../${f}`, import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, ''); // this copy's files, wherever .env.local is
const env = readFileSync('.env.local', 'utf8');
const read = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*"?([^"\\r\\n]*?)"?\\s*$`, 'm').exec(env)?.[1] ?? '';
const stop = (why: string): never => { console.error(`discord: ${why}`); process.exit(1); };
const token = read('SUPABASE_ACCESS_TOKEN'), hook = read('DISCORD_HOOK_DAILY'), replays = read('DISCORD_HOOK_REPLAYS'), records = read('DISCORD_HOOK_RECORDS'), dev = read('DISCORD_HOOK_DEV'), bot = read('DISCORD_BOT_TOKEN');
if (!token || !hook || !replays || !records || !dev || !bot || !read('REPORT_KEY')) stop('SUPABASE_ACCESS_TOKEN, DISCORD_HOOK_DAILY, _REPLAYS, _RECORDS, _DEV, DISCORD_BOT_TOKEN and REPORT_KEY have to be in .env.local.');
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];
async function api(path: string, init: RequestInit): Promise<string> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) stop(`Supabase ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  return text;
}
const json = { 'content-type': 'application/json' };
const sql = (query: string) => api('database/query', { method: 'POST', headers: json, body: JSON.stringify({ query }) });

// The server, and the role new members get.
const discord = async <T>(path: string): Promise<T> => {
  const res = await fetch(`https://discord.com/api/v10${path}`, { headers: { authorization: `Bot ${bot}` } });
  if (!res.ok) stop(`Discord ${path.replace(/\d{5,}/g, '…')} failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
};
const servers = await discord<{ id: string }[]>('/users/@me/guilds');
if (servers.length !== 1) stop(`the bot is in ${servers.length} servers, expected 1.`);
const server = servers[0].id, player = (await discord<{ id: string; name: string }[]>(`/guilds/${server}/roles`)).filter((r) => r.name === 'Schussler');
if (player.length !== 1) stop('no single role called Schussler: run scripts/discord-setup.ts first.');
await discord(`/guilds/${server}/members?limit=1`); // (stops here if the bot may not see the members)

if (JSON.parse(await sql(`select 1 from vault.secrets where name = 'report_key'`)).length !== 1) stop('no report_key in the database: run npm run report:deploy first.');
await sql(readFileSync(here('supabase/discord.sql'), 'utf8'));
await api('secrets', { method: 'POST', headers: json, body: JSON.stringify([{ name: 'DISCORD_HOOK_DAILY', value: hook }, { name: 'DISCORD_HOOK_REPLAYS', value: replays }, { name: 'DISCORD_HOOK_RECORDS', value: records }, { name: 'DISCORD_HOOK_DEV', value: dev },
  { name: 'DISCORD_BOT_TOKEN', value: bot }, { name: 'DISCORD_SERVER', value: server }, { name: 'DISCORD_ROLE_PLAYER', value: player[0].id }]) });
const form = new FormData();
form.append('metadata', JSON.stringify({ name: 'discord', entrypoint_path: 'index.ts', verify_jwt: false })); // (it checks REPORT_KEY itself)
for (const f of ['index.ts', 'post.ts']) form.append('file', new Blob([readFileSync(here(`supabase/functions/discord/${f}`), 'utf8')], { type: 'application/typescript' }), f);
await api('functions/deploy?slug=discord', { method: 'POST', body: form });
console.log('discord: function online');
// (pg_cron's clock is UTC: midnight Eastern is 04:00 in summer and 05:00 in winter, so it tries both and the hour check picks one.)
await sql(`select cron.schedule('discord-daily', '30,45 4,5 * * *', $job$
    select net.http_post(
      url := 'https://${ref}.supabase.co/functions/v1/discord',
      headers := jsonb_build_object('content-type', 'application/json', 'x-report-key', (select decrypted_secret from vault.decrypted_secrets where name = 'report_key')),
      body := '{}'::jsonb, timeout_milliseconds := 60000)
    where extract(hour from now() at time zone 'America/New_York') = 0;
  $job$);`);
console.log('discord: scheduled every night at 12:30 am US Eastern (and 12:45 if that failed)');
// While the day is on: asks the database every minute, and only calls the function when there's something to post.
await sql(`select cron.schedule('discord-watch', '* * * * *', $job$
    select net.http_post(
      url := 'https://${ref}.supabase.co/functions/v1/discord',
      headers := jsonb_build_object('content-type', 'application/json', 'x-report-key', (select decrypted_secret from vault.decrypted_secrets where name = 'report_key')),
      body := '{"watch":true}'::jsonb, timeout_milliseconds := 60000)
    where public.discord_due();
  $job$);`);
console.log('discord: watching for a new #1, the last hour and feedback');
// Its own job, so neither can hold up the other.
await sql(`select cron.schedule('discord-roles', '* * * * *', $job$
    select net.http_post(
      url := 'https://${ref}.supabase.co/functions/v1/discord',
      headers := jsonb_build_object('content-type', 'application/json', 'x-report-key', (select decrypted_secret from vault.decrypted_secrets where name = 'report_key')),
      body := '{"roles":true}'::jsonb, timeout_milliseconds := 60000);
  $job$);`);
console.log('discord: new members get the Schussler role within a minute');
