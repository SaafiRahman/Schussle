// Put the daily analytics email online (supabase/functions/report) and schedule it for every night, just after the day closes.
// Needs in .env.local: SUPABASE_ACCESS_TOKEN, RESEND_API_KEY (resend.com → API Keys) and REPORT_TO
// (where to send it; without your own domain on Resend, it has to be the email you signed up with).
// Makes REPORT_KEY (the password pg_cron uses to call the function) and saves it to .env.local.
// Also needs supabase/report.sql pushed (npm run db). Safe to run again.
// Usage: npm run report:deploy
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

let env = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '';
const read = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*"?([^"\\r\\n]*?)"?\\s*$`, 'm').exec(env)?.[1] ?? '';
const stop = (why: string): never => { console.error(`report: ${why}`); process.exit(1); };
const token = read('SUPABASE_ACCESS_TOKEN'), resend = read('RESEND_API_KEY'), to = read('REPORT_TO');
if (!token || !resend || !to) stop('SUPABASE_ACCESS_TOKEN, RESEND_API_KEY and REPORT_TO have to be in .env.local.');
let key = read('REPORT_KEY');
if (!key) {
  key = randomBytes(24).toString('hex');
  appendFileSync('.env.local', `${env.endsWith('\n') || !env ? '' : '\n'}REPORT_KEY=${key}\n`);
  env = readFileSync('.env.local', 'utf8');
}
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];
async function api(path: string, init: RequestInit): Promise<string> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) stop(`Supabase ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  return text;
}
const sql = (query: string) => api('database/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) });
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

// 1. Its secrets.
const secrets = [['RESEND_API_KEY', resend], ['REPORT_TO', to], ['REPORT_KEY', key], ...(read('REPORT_FROM') ? [['REPORT_FROM', read('REPORT_FROM')]] : [])];
await api('secrets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(secrets.map(([name, value]) => ({ name, value }))) });

// 2. The function (it checks REPORT_KEY itself).
const form = new FormData();
form.append('metadata', JSON.stringify({ name: 'report', entrypoint_path: 'index.ts', verify_jwt: false }));
for (const f of ['index.ts', 'email.ts'])
  form.append('file', new Blob([readFileSync(`supabase/functions/report/${f}`, 'utf8')], { type: 'application/typescript' }), f);
await api('functions/deploy?slug=report', { method: 'POST', body: form });
console.log('report: function online');

// 3. Every night at 12:30 am US Eastern, once the day's last runs are in (closed_day, 12:20 am): pg_cron calls it through pg_net, with the key kept in the database's vault.
// (Its clock is UTC, where that is 04:30 in summer and 05:30 in winter: it tries both, and only the one that is half past midnight sends.)
await sql(`create extension if not exists pg_cron; create extension if not exists pg_net;
  select vault.update_secret(id, ${lit(key)}) from vault.secrets where name = 'report_key';
  select vault.create_secret(${lit(key)}, 'report_key') where not exists (select 1 from vault.secrets where name = 'report_key');
  select cron.schedule('daily-report', '30 4,5 * * *', $job$
    select net.http_post(
      url := 'https://${ref}.supabase.co/functions/v1/report',
      headers := jsonb_build_object('content-type', 'application/json', 'x-report-key', (select decrypted_secret from vault.decrypted_secrets where name = 'report_key')),
      body := '{}'::jsonb, timeout_milliseconds := 60000)
    where extract(hour from now() at time zone 'America/New_York') = 0;
  $job$);`);
console.log(`report: scheduled every night at 12:30 am US Eastern, for the day that just ended. Send one now with npm run report -- --send`);
