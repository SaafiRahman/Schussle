// See what the nightly Discord post says for a day. Only reads: nothing is sent and nothing is saved.
// Usage: node --experimental-strip-types --no-warnings scripts/discord.ts [YYYY-MM-DD]   (no day = yesterday)
// Needs SUPABASE_ACCESS_TOKEN in .env.local. Works before supabase/discord.sql is pushed: it runs the query itself.
import { readFileSync } from 'node:fs';
import { dailyPost, type Daily, type Mountain } from '../supabase/functions/discord/post.ts';

const token = /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'))?.[1];
if (!token) throw new Error('No SUPABASE_ACCESS_TOKEN in .env.local.');
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];
const add = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const day = process.argv.slice(2).find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? add(today, -1);

const body = /function public\.discord_daily[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(readFileSync('supabase/discord.sql', 'utf8'))![1];
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({ query: `select (${body.replaceAll('p_day', `date '${day}'`)}) r` }),
});
if (!res.ok) throw new Error(`Database: ${res.status} ${(await res.text()).slice(0, 300)}`);
const r = ((await res.json()) as { r: Daily }[])[0].r;
const track = (d: string) => JSON.parse(readFileSync(`public/tracks/${d}.json`, 'utf8')) as Mountain;
for (const e of dailyPost(r, track(day), track(add(day, 1))).embeds) console.log(`[${e.title}]\n${e.description}\n`);
