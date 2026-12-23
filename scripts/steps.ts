// How far players got on a day, from the step log (the steps table, log_step in supabase/schema.sql).
// Read-only. Needs SUPABASE_ACCESS_TOKEN in .env.local (see scripts/db-push.ts).
//
// Usage: npm run steps                       today (US Eastern, like the game)
//        npm run steps -- 2026-12-16         another day
//        npm run steps -- --players          also every player's path that day
import { existsSync, readFileSync } from 'node:fs';

const STEPS = ['open', 'bunny_start', 'bunny_done', 'race_start', 'race_finish', 'race_2', 'race_5', 'race_10'];
const LABEL: Record<string, string> = {
  open: 'Opened the game',
  bunny_start: 'Started the bunny hill',
  bunny_done: 'Finished the bunny hill',
  race_start: 'Started a run',
  race_finish: 'Finished a run',
  race_2: 'Skied 2 runs',
  race_5: 'Skied 5 runs',
  race_10: 'Skied 10 runs',
};

function token(): string | undefined {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN;
  if (!existsSync('.env.local')) return undefined;
  return /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'))?.[1];
}
const tok = token();
if (!tok) {
  console.log('steps: no SUPABASE_ACCESS_TOKEN in .env.local. See scripts/db-push.ts.');
  process.exit(1);
}
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];

async function sql<T>(query: string): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`steps: query failed (${res.status}): ${JSON.stringify(body)}`);
  return body as T[];
}

const args = process.argv.slice(2);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const day = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? today;
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–');

// One row per player that day: which steps, where from, which device, name, and whether they'd come before.
type Row = { uid: string; steps: string[]; src: string | null; device: string | null; name: string | null; back: boolean; first: string };
const rows = await sql<Row>(`
  select s.user_id uid, array_agg(s.step order by s.at) steps, max(s.src) src, max(s.device) device, p.name,
    exists (select 1 from steps o where o.user_id = s.user_id and o.day < '${day}') back,
    to_char(min(s.at) at time zone 'America/New_York', 'HH24:MI') first
  from steps s left join profiles p on p.id = s.user_id
  where s.day = '${day}' group by s.user_id, p.name order by min(s.at)`);

console.log(`\nSchussle steps for ${day}${day === today ? ' (today, so far)' : ''} · ${rows.length} players\n`);
if (!rows.length) process.exit(0);

const opened = rows.filter((r) => r.steps.includes('open')).length || rows.length;
console.log('How far players got');
console.table(STEPS.map((s) => {
  const n = rows.filter((r) => r.steps.includes(s)).length;
  return { step: LABEL[s], players: n, 'of opened': pct(n, opened) };
}));

/** Opened / started / finished / 5 runs, per group (source or device). */
function by(key: (r: Row) => string, title: string): void {
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
  console.log(title);
  console.table([...groups].sort((a, b) => b[1].length - a[1].length).map(([g, rs]) => {
    const has = (s: string) => rs.filter((r) => r.steps.includes(s)).length;
    return { [title.split(' ')[1]]: g, players: rs.length, 'started a run': pct(has('race_start'), rs.length), 'finished one': pct(has('race_finish'), rs.length), '5+ runs': pct(has('race_5'), rs.length), named: pct(rs.filter((r) => r.name).length, rs.length) };
  }));
}
by((r) => r.src ?? '(unknown)', 'By source');
by((r) => (r.device === 'mobile' ? 'phone' : r.device === 'pc' ? 'computer' : '(unknown)'), 'By device');

const did = (s: string) => rows.filter((r) => r.steps.includes(s)).length;
console.log(`Calendar: ${did('calendar')} opened it, ${did('cal_locked')} picked a locked mountain, ${did('cal_pack')} went on to the supporter pack`);
const back = rows.filter((r) => r.back).length;
console.log(`Came back from an earlier day: ${back} of ${rows.length} (${pct(back, rows.length)})`);
console.log(`Picked a name: ${rows.filter((r) => r.name).length} of ${rows.length}`);

if (args.includes('--players')) {
  console.log('\nEvery player (times US Eastern)');
  console.table(rows.map((r) => ({ at: r.first, name: r.name ?? '(no name)', from: r.src ?? '', device: r.device ?? '', back: r.back ? 'yes' : '', furthest: LABEL[STEPS[Math.max(...r.steps.map((x) => STEPS.indexOf(x)))]] ?? '' })));
}
