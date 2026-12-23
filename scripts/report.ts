// The daily analytics email (supabase/report.sql, supabase/functions/report). Read-only here.
// Usage: npm run report                    preview yesterday's email in the browser (nothing is sent)
//        npm run report -- 2026-12-22      preview another day
//        npm run report -- --send [day]    have the function send it now (same as the morning one)
// Needs SUPABASE_ACCESS_TOKEN in .env.local (and REPORT_KEY for --send, set by npm run report:deploy).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exec } from 'node:child_process';
import { email, subject } from '../supabase/functions/report/email.ts';

const env = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '';
const read = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*"?([^"\\r\\n]*?)"?\\s*$`, 'm').exec(env)?.[1] ?? '';
const token = read('SUPABASE_ACCESS_TOKEN');
if (!token) throw new Error('No SUPABASE_ACCESS_TOKEN in .env.local.');
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];

const args = process.argv.slice(2);
const send = args.includes('--send');
const et = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const yesterday = new Date(Date.parse(`${et}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
const day = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? yesterday;

if (send) {
  const key = read('REPORT_KEY');
  if (!key) throw new Error('No REPORT_KEY in .env.local: run npm run report:deploy first.');
  const res = await fetch(`https://${ref}.supabase.co/functions/v1/report`, {
    method: 'POST', headers: { 'x-report-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ day }),
  });
  console.log(`report: ${res.status} ${await res.text()}`);
} else {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: `select daily_report('${day}') r` }),
  });
  if (!res.ok) throw new Error(`Database: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const r = ((await res.json()) as { r: unknown }[])[0].r;
  const file = join(tmpdir(), `schussle-report-${day}.html`);
  writeFileSync(file, email(r).replace('<body', `<body data-subject="${subject(r).replace(/"/g, '&quot;')}"`));
  console.log(`${subject(r)}\n${file}`);
  if (!args.includes('--no-open')) exec(process.platform === 'win32' ? `start "" "${file}"` : `open "${file}"`);
}
