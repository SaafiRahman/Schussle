// Feedback and bug reports sent from the game (Settings → Send feedback; send_feedback in
// supabase/schema.sql). Needs SUPABASE_ACCESS_TOKEN in .env.local (see scripts/db-push.ts).
//
// Usage: npm run feedback                    open messages, oldest first (read-only)
//        npm run feedback -- --all           everything from the last 30 days, handled ones too
//        npm run feedback -- --done 12 13    mark messages handled (they stop showing)
//        npm run feedback -- --undo 12       show a handled message again
import { existsSync, readFileSync } from 'node:fs';

function token(): string | undefined {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN;
  if (!existsSync('.env.local')) return undefined;
  return /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'))?.[1];
}
const tok = token();
if (!tok) {
  console.log('feedback: no SUPABASE_ACCESS_TOKEN in .env.local. See scripts/db-push.ts.');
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
  if (!res.ok) throw new Error(`feedback: query failed (${res.status}): ${JSON.stringify(body)}`);
  return body as T[];
}

const [flag, ...rest] = process.argv.slice(2);
if (flag === '--done' || flag === '--undo') {
  const ids = rest.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) {
    console.log(`Usage: npm run feedback -- ${flag} ID [ID…]`);
    process.exit(1);
  }
  const rows = await sql<{ id: number }>(`update feedback set done_at = ${flag === '--done' ? 'now()' : 'null'} where id in (${ids.join(',')}) returning id`, false);
  console.log(`${flag === '--done' ? 'Marked handled' : 'Showing again'}: ${rows.map((r) => `#${r.id}`).join(', ') || 'nothing (no such ids)'}`);
  process.exit(0);
}

type Row = { id: number; kind: string; message: string; contact: string | null; info: Record<string, unknown>; at: string; done: boolean; name: string | null; player: string | null };
const all = flag === '--all';
const rows = await sql<Row>(`
  select f.id, f.kind, f.message, f.contact, f.info, f.at, f.done_at is not null as done, p.name, left(f.user_id::text, 8) as player
  from feedback f left join profiles p on p.id = f.user_id
  where ${all ? "f.at > now() - interval '30 days'" : 'f.done_at is null'}
  order by f.at`, true);
const open = all ? rows.filter((r) => !r.done).length : rows.length;
if (!rows.length) {
  console.log(all ? 'No feedback in the last 30 days.' : 'No open feedback. 🎉');
  process.exit(0);
}
const when = (t: string) => new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
const tag = { bug: 'BUG ', idea: 'IDEA', other: 'NOTE' } as Record<string, string>;
for (const r of rows) {
  const i = r.info ?? {};
  const facts = [i.device, i.screen, i.graphics && `graphics ${i.graphics}`, i.day && `day ${i.day}`, i.version && `v${i.version}`].filter(Boolean).join(' · ');
  console.log(`\n#${r.id}  ${tag[r.kind] ?? r.kind}  ${when(r.at)}  ${r.name ?? `(no name, player ${r.player ?? '?'})`}${r.done ? '  [handled]' : ''}`);
  console.log(`  ${r.message.replace(/\n/g, '\n  ')}`);
  if (r.contact) console.log(`  Reply to: ${r.contact}`);
  console.log(`  ${facts}`);
  if (r.kind === 'bug' && typeof i.browser === 'string') console.log(`  ${i.browser}`);
}
console.log(`\n${open} open${all ? `, ${rows.length - open} handled` : ''}. Mark handled: npm run feedback -- --done ID`);
