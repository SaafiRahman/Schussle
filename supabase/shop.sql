-- Cases: pool, odds, price. Made by npm run shop:sql; pushed by npm run db (or paste into Supabase → SQL Editor).
-- Items taken out of the pool are removed from it (players who have them keep them).
delete from public.case_items where item not in ('trail.tint', 'trail.candy', 'trail.pulse', 'trail.rainbow', 'helmet.beanie', 'helmet.viking', 'goggles.round', 'goggles.visor', 'goggles.wrap', 'jacket.arrow', 'jacket.bell', 'pants.baggy', 'skis.twin', 'skis.powder');
insert into public.case_items (item, rarity) values
  ('trail.tint', 'common'),
  ('trail.candy', 'rare'),
  ('trail.pulse', 'rare'),
  ('trail.rainbow', 'epic'),
  ('helmet.beanie', 'common'),
  ('helmet.viking', 'epic'),
  ('goggles.round', 'common'),
  ('goggles.visor', 'rare'),
  ('goggles.wrap', 'rare'),
  ('jacket.arrow', 'rare'),
  ('jacket.bell', 'rare'),
  ('pants.baggy', 'common'),
  ('skis.twin', 'common'),
  ('skis.powder', 'rare')
on conflict (item) do update set rarity = excluded.rarity;
insert into public.case_odds (rarity, weight, refund) values
  ('common', 60, 30),
  ('rare', 30, 60),
  ('epic', 9, 120),
  ('legendary', 1, 300)
on conflict (rarity) do update set weight = excluded.weight, refund = excluded.refund;
create or replace function public.case_price() returns int language sql immutable as $$ select 150 $$;
create or replace function public.case_pity() returns int language sql immutable as $$ select 10 $$;
revoke execute on function public.case_price(), public.case_pity() from public, anon, authenticated;
-- Titles (src/titles.ts). A removed title disappears from anyone showing it.
delete from public.titles where id not in ('rookie', 'regular', 'veteran', 'on_a_roll', 'iron_legs', 'unstoppable', 'shiny', 'gold_digger', 'golden_touch', 'sharp', 'podium_regular', 'champion', 'dynasty', 'lucky', 'pathfinder', 'trailblazer', 'cartographer', 'hang_time', 'moon_landing', 'frequent_flyer', 'astronaut', 'speed_demon', 'bullet', 'clean_sheet', 'flawless', 'no_brakes', 'grinder', 'yard_sale', 'cliff_diver', 'collector');
update public.profiles set title = null where title is not null and title not in ('rookie', 'regular', 'veteran', 'on_a_roll', 'iron_legs', 'unstoppable', 'shiny', 'gold_digger', 'golden_touch', 'sharp', 'podium_regular', 'champion', 'dynasty', 'lucky', 'pathfinder', 'trailblazer', 'cartographer', 'hang_time', 'moon_landing', 'frequent_flyer', 'astronaut', 'speed_demon', 'bullet', 'clean_sheet', 'flawless', 'no_brakes', 'grinder', 'yard_sale', 'cliff_diver', 'collector');
insert into public.titles (id, stat, goal, coins, ord) values
  ('rookie', 'days', 1, 25, 0),
  ('regular', 'days', 7, 50, 1),
  ('veteran', 'days', 30, 150, 2),
  ('on_a_roll', 'streak', 3, 25, 3),
  ('iron_legs', 'streak', 7, 75, 4),
  ('unstoppable', 'streak', 30, 250, 5),
  ('shiny', 'golds', 1, 25, 6),
  ('gold_digger', 'golds', 10, 75, 7),
  ('golden_touch', 'golds', 50, 250, 8),
  ('sharp', 'top10', 1, 50, 9),
  ('podium_regular', 'podiums', 5, 150, 10),
  ('champion', 'wins', 1, 150, 11),
  ('dynasty', 'wins', 10, 400, 12),
  ('lucky', 'epics', 1, 25, 13),
  ('pathfinder', 'shortcuts', 1, 25, 14),
  ('trailblazer', 'shortcuts', 10, 75, 15),
  ('cartographer', 'shortcuts', 40, 200, 16),
  ('hang_time', 'air', 15, 50, 17),
  ('moon_landing', 'air', 20, 100, 18),
  ('frequent_flyer', 'airtotal', 60, 50, 19),
  ('astronaut', 'airtotal', 600, 200, 20),
  ('speed_demon', 'speed', 150, 25, 21),
  ('bullet', 'speed', 190, 100, 22),
  ('clean_sheet', 'clean', 1, 25, 23),
  ('flawless', 'clean', 25, 100, 24),
  ('no_brakes', 'nobrake', 1, 50, 25),
  ('grinder', 'runs', 100, 150, 26),
  ('yard_sale', 'crashes', 50, 50, 27),
  ('cliff_diver', 'falls', 10, 50, 28),
  ('collector', 'skins', 14, 300, 29)
on conflict (id) do update set stat = excluded.stat, goal = excluded.goal, coins = excluded.coins, ord = excluded.ord;
