// Give a hand-given (secret) title to players, for a one-off moment (e.g. Dead Heat: two players
// shown tied for first). The title must be in TITLES (src/titles.ts) with secret: true, and the
// game version that knows it must be live first, or players get its coins with a blank title name.
// Usage: npm run gift                                   list the secret titles and who has each
//        npm run gift -- dead_heat martijn Kryck007 --why "Dec 20 tie at 25.65"
//        npm run gift -- dead_heat martijn --remove     take it back
// Needs SUPABASE_ACCESS_TOKEN in .env.local (see scripts/db-push.ts).
import { existsSync, readFileSync } from 'node:fs';
import { TITLES } from '../src/titles.ts';

const token = process.env.SUPABASE_ACCESS_TOKEN
  ?? (existsSync('.env.local') ? /^\s*SUPABASE_ACCESS_TOKEN\s*=\s*"?([^"\s]+)"?/m.exec(readFileSync('.env.local', 'utf8'))?.[1] : undefined);
if (!token) throw new Error('No SUPABASE_ACCESS_TOKEN in .env.local.');
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];
async function sql<T>(query: string): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`Database: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json() as Promise<T[]>;
}
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1] ?? ''; };
const why = flag('--why');
const remove = args.includes('--remove');
const [id, ...names] = args.filter((a) => a !== '--remove');
const secret = TITLES.filter((t) => t.secret && t.stat === t.id && t.id !== 'wildlife_menace'); // (a stat of its own name: title_gifts. The others are earned)

if (!id) {
  const had = await sql<{ title: string; name: string; why: string | null }>(`select g.title, p.name, g.why from title_gifts g join profiles p on p.id = g.user_id order by g.title, g.given_at`);
  for (const t of secret) {
    const who = had.filter((h) => h.title === t.id);
    console.log(`${t.id} (${t.name}, ${t.coins} coins): ${who.length ? who.map((h) => h.name + (h.why ? ` [${h.why}]` : '')).join(', ') : 'nobody yet'}`);
  }
  process.exit(0);
}
const title = TITLES.find((t) => t.id === id);
if (!title) throw new Error(`No title "${id}" in src/titles.ts.`);
if (!secret.includes(title)) throw new Error(`"${id}" is earned in the game, so it isn't given by hand.`);
if (!names.length) throw new Error('Name at least one player.');
if (!(await sql(`select 1 from titles where id = ${lit(id)}`)).length) throw new Error(`"${id}" isn't in the database yet: push it first (npm run shop:sql, then the titles insert).`);

for (const name of names) {
  const found = await sql<{ id: string; name: string }>(`select id, name from profiles where lower(name) = lower(${lit(name)})`);
  if (found.length !== 1) {
    console.log(`${name}: ${found.length ? 'more than one player has that name' : 'no player has that name'}, skipped`);
    continue;
  }
  const u = found[0];
  if (remove) {
    const r = await sql(`delete from title_gifts where user_id = ${lit(u.id)} and title = ${lit(id)} returning 1`);
    console.log(`${u.name}: ${r.length ? `${title.name} taken back` : `didn't have ${title.name}`}`);
  } else {
    const r = await sql(`insert into title_gifts (user_id, title, why) values (${lit(u.id)}, ${lit(id)}, ${why === null ? 'null' : lit(why)}) on conflict do nothing returning 1`);
    console.log(`${u.name}: ${r.length ? `given ${title.name} (they get it and its ${title.coins} coins next time they open the game)` : `already has ${title.name}`}`);
  }
}
