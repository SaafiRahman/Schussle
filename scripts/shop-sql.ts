// Write supabase/shop.sql: the titles (src/titles.ts), and the case pool (every item but the starters, from src/cosmetics.ts), the
// odds, refunds, and prices (CASES in config.ts), so the server rolls what the game shows. Run
// after adding items or changing CASES (npm run shop:sql), then paste the file into Supabase.
import { writeFileSync } from 'node:fs';
import { CASES, EMOTE, LIVE_SET, STREAK, SUPPORTER } from '../src/config.ts';
import { CASE_POOL, FINISHES, STREAK_ITEMS, takesFinish } from '../src/cosmetics.ts';
import { TITLES } from '../src/titles.ts';

const emotes = Object.entries(EMOTE.prices);
for (const g of STREAK.gifts) if (g.item && !STREAK_ITEMS.some((i) => i.key === g.item)) throw new Error(`STREAK: no item ${g.item}`);
const items = CASE_POOL.map((p) => `  ('${p.key}', '${p.item.rarity}', ${takesFinish(p.cat.id, p.item.id)})`);
const odds = Object.entries(CASES.odds).map(([r, w]) => `  ('${r}', ${w}, ${CASES.refund[r as keyof typeof CASES.refund]})`);
writeFileSync('supabase/shop.sql', `-- Cases: pool, odds, price. Made by npm run shop:sql; pushed by npm run db (or paste into Supabase → SQL Editor).
-- Items taken out of the pool are removed from it (players who have them keep them).
delete from public.case_items where item not in (${CASE_POOL.map((p) => `'${p.key}'`).join(', ')});
insert into public.case_items (item, rarity, takes_finish) values
${items.join(',\n')}
on conflict (item) do update set rarity = excluded.rarity, takes_finish = excluded.takes_finish;
insert into public.case_odds (rarity, weight, refund) values
${odds.join(',\n')}
on conflict (rarity) do update set weight = excluded.weight, refund = excluded.refund;
-- Finishes: a special look on an item, equally likely.
delete from public.finishes where id not in (${FINISHES.map((f) => `'${f.id}'`).join(', ')});
insert into public.finishes (id) values ${FINISHES.map((f) => `('${f.id}')`).join(', ')} on conflict (id) do nothing;
create or replace function public.finish_chance() returns double precision language sql immutable as $$ select ${CASES.finishChance}::double precision $$;
create or replace function public.case_price() returns int language sql immutable as $$ select ${CASES.price} $$;
create or replace function public.epic_price() returns int language sql immutable as $$ select ${CASES.epicPrice} $$;
revoke execute on function public.case_price(), public.epic_price(), public.finish_chance() from public, anon, authenticated;
-- Streak rewards (STREAK in src/config.ts).
delete from public.streak_gifts where day not in (${STREAK.gifts.map((g) => g.day).join(', ')});
insert into public.streak_gifts (day, item, globes) values
${STREAK.gifts.map((g) => `  (${g.day}, ${g.item ? `'${g.item}'` : 'null'}, ${g.globes})`).join(',\n')}
on conflict (day) do update set item = excluded.item, globes = excluded.globes;
create or replace function public.streak_globe_every() returns int language sql immutable as $$ select ${STREAK.globeEvery} $$;
revoke execute on function public.streak_globe_every() from public, anon, authenticated;
-- The set from live matches (LIVE_SET in src/config.ts).
delete from public.live_items;${LIVE_SET.items.length ? `\ninsert into public.live_items (item, ord) values ${LIVE_SET.items.map((i, k) => `('${i}', ${k + 1})`).join(', ')};` : ''}
-- The supporter pack (SUPPORTER in src/config.ts): what's in it and what it costs.
delete from public.pack_items where item not in (${SUPPORTER.items.map((i) => `'${i}'`).join(', ')});
insert into public.pack_items (item) values ${SUPPORTER.items.map((i) => `('${i}')`).join(', ')} on conflict do nothing;
create or replace function public.pack_price() returns json language sql immutable as $$ select '{"price": ${SUPPORTER.price}, "currency": "${SUPPORTER.currency}"}'::json $$;
revoke execute on function public.pack_price() from public, anon, authenticated;
-- Emotes (EMOTE.prices in src/config.ts). One that's taken out can't be bought; who has it keeps it.
delete from public.emotes where id not in (${emotes.map(([id]) => `'${id}'`).join(', ')});
insert into public.emotes (id, price) values ${emotes.map(([id, p]) => `('${id}', ${p})`).join(', ')}
on conflict (id) do update set price = excluded.price;
-- Titles (src/titles.ts). A removed title disappears from anyone showing it.
delete from public.titles where id not in (${TITLES.map((t) => `'${t.id}'`).join(', ')});
update public.profiles set title = null where title is not null and title not in (${TITLES.map((t) => `'${t.id}'`).join(', ')});
insert into public.titles (id, stat, goal, coins, ord) values
${TITLES.map((t, i) => `  ('${t.id}', '${t.stat}', ${t.goal}, ${t.coins}, ${i})`).join(',\n')}
on conflict (id) do update set stat = excluded.stat, goal = excluded.goal, coins = excluded.coins, ord = excluded.ord;
`);
console.log(`supabase/shop.sql: ${CASE_POOL.length} items in the pool, ${TITLES.length} titles`);
