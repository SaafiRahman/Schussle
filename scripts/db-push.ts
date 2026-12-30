// Push the database setup to Supabase, so nothing has to be pasted into the SQL Editor by hand.
// Regenerates supabase/shop.sql, medals.sql and quests.sql from the code and track files, then runs
// every SQL file that changed since the last push (all of them are safe to run again).
//
// Needs a Supabase personal access token (supabase.com → Account → Access Tokens) in .env.local:
//   SUPABASE_ACCESS_TOKEN=sbp_...
// .env.local is git-ignored. Without a token this prints a note and does nothing.
//
// Usage: npm run db            push what changed
//        npm run db -- --all   push every file again
// Also runs by itself after npm run gen (the "postgen" script).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FILES = ['supabase/schema.sql', 'supabase/shop.sql', 'supabase/medals.sql', 'supabase/quests.sql', 'supabase/report.sql', 'supabase/live.sql', 'supabase/live-tracks.sql', 'supabase/live-bots.sql']; // in this order
const STATE = 'supabase/.pushed.local'; // hashes of what was last pushed (git-ignored)

function token(): string | undefined {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN;
  if (!existsSync('.env.local')) return undefined;
  const m = /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'));
  return m?.[1];
}

/** The project ref, from the URL the game itself uses. */
function projectRef(): string {
  const m = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'));
  if (!m) throw new Error('No Supabase URL found in src/net/online.ts');
  return m[1];
}

const tok = token();
if (!tok) {
  console.log('db: no SUPABASE_ACCESS_TOKEN in .env.local, so nothing was pushed. See scripts/db-push.ts.');
  process.exit(0);
}

const node = (script: string) =>
  execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', script], { stdio: 'inherit' });
node('scripts/shop-sql.ts');
node('scripts/medals-sql.ts');
node('scripts/quests-sql.ts');
execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/live-tracks.ts', '--sql'], { stdio: 'inherit' });

const all = process.argv.includes('--all');
const pushed: Record<string, string> = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const ref = projectRef();
let failed = false;
for (const f of FILES) {
  const sql = readFileSync(f, 'utf8');
  const hash = createHash('sha256').update(sql).digest('hex');
  if (!all && pushed[f] === hash) {
    console.log(`db: ${f} unchanged`);
    continue;
  }
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  if (!res.ok) {
    console.error(`db: ${f} FAILED (${res.status}): ${(await res.text()).slice(0, 500)}`);
    failed = true;
    break; // later files may depend on this one
  }
  pushed[f] = hash;
  writeFileSync(STATE, JSON.stringify(pushed, null, 2));
  console.log(`db: ${f} pushed`);
}
process.exit(failed ? 1 : 0);
