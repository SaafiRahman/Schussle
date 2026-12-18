// Name reports from the leaderboard's "!" button (report_name in supabase/schema.sql), and names
// that were taken away. Needs SUPABASE_ACCESS_TOKEN in .env.local (see scripts/db-push.ts).
//
// Usage: npm run reports                         reported names, and hidden ones (read-only)
//        npm run reports -- --hide "name"        take a name away now (it can't be picked again)
//        npm run reports -- --restore "Schussler 1234"   give a hidden name back (a wrong call)
//        npm run reports -- --dismiss "name"     clear a name's reports (they were wrong)
import { existsSync, readFileSync } from 'node:fs';

function token(): string | undefined {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN;
  if (!existsSync('.env.local')) return undefined;
  return /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'))?.[1];
}
const tok = token();
if (!tok) {
  console.log('reports: no SUPABASE_ACCESS_TOKEN in .env.local. See scripts/db-push.ts.');
  process.exit(1);
}
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];

async function sql<T>(query: string, readOnly: boolean): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, read_only: readOnly }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`reports: query failed (${res.status}): ${JSON.stringify(body)}`);
  return body as T[];
}
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

const [flag, name] = process.argv.slice(2);
if (flag) {
  if (!name || !['--hide', '--restore', '--dismiss'].includes(flag)) {
    console.log('Usage: npm run reports -- --hide|--restore|--dismiss "name"');
    process.exit(1);
  }
  const who = `(select id from profiles where lower(name) = lower(${lit(name)}))`;
  const q = flag === '--hide' ? `select hide_name(${who}) as r`
    : flag === '--restore' ? `select restore_name(${who}) as r`
    : `with d as (delete from name_reports where target = ${who} and name = (select name from profiles where id = ${who}) returning 1) select count(*)::text as r from d`;
  const [row] = await sql<{ r: string | null }>(q, false);
  console.log(
    flag === '--hide' ? (row.r ? `${name} is now ${row.r}.` : `No visible skier called ${name}.`)
    : flag === '--restore' ? (row.r ? `Gave ${row.r} back.` : `${name} isn't a hidden name, or the old name is taken now.`)
    : `Cleared ${row.r} report(s) for ${name}.`);
  process.exit(0);
}

const reported = await sql<{ name: string; reports: number; by: string; last: string }>(`
  select p.name, count(*)::int as reports, string_agg(rp.name, ', ' order by r.at) as by, max(r.at)::timestamp(0)::text as last
  from name_reports r join profiles p on p.id = r.target and p.name = r.name join profiles rp on rp.id = r.reporter
  where p.name_hidden_at is null
  group by p.name order by count(*) desc, max(r.at) desc`, true);
const hidden = await sql<{ name: string; was: string; at: string }>(`
  select name, hidden_name as was, name_hidden_at::timestamp(0)::text as at
  from profiles where name_hidden_at is not null order by name_hidden_at desc`, true);
console.log('\nReported names');
if (!reported.length) console.log('  none');
for (const r of reported) console.log(`  ${r.name.padEnd(17)} ${r.reports}  by ${r.by}  (last ${r.last} UTC)`);
console.log('\nHidden names (the player picks a new one)');
if (!hidden.length) console.log('  none');
for (const h of hidden) console.log(`  ${h.was.padEnd(17)} now ${h.name}  since ${h.at} UTC`);
console.log('');
