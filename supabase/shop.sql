-- Cases: pool, odds, price. Made by npm run shop:sql; pushed by npm run db (or paste into Supabase → SQL Editor).
-- Items taken out of the pool are removed from it (players who have them keep them).
delete from public.case_items where item not in ('trail.tint', 'trail.duotone', 'trail.morse', 'trail.ombre', 'trail.candy', 'trail.pulse', 'trail.wake', 'trail.toonstep', 'trail.rainbow', 'trail.sunset', 'trail.glitter', 'trail.bubbles', 'trail.confetti', 'trail.bloom', 'trail.starry', 'trail.ink', 'trail.frostbreath', 'trail.crystal', 'trail.storm', 'helmet.beanie', 'helmet.bandana', 'helmet.bucket', 'helmet.mohawk', 'helmet.tricorn', 'helmet.chef', 'helmet.unicorn', 'helmet.hockey', 'helmet.viking', 'helmet.teapot', 'helmet.astro', 'helmet.dragon', 'helmet.archmage', 'helmet.dynamo', 'goggles.round', 'goggles.cateye', 'goggles.bugeye', 'goggles.visor', 'goggles.wrap', 'goggles.hearts', 'goggles.snorkel', 'jacket.quilt', 'jacket.hoodie', 'jacket.arrow', 'jacket.bell', 'jacket.tuxedo', 'jacket.hero', 'jacket.hockey', 'jacket.captain', 'jacket.astro', 'jacket.dragon', 'jacket.archmage', 'jacket.dynamo', 'pants.baggy', 'pants.bells', 'pants.knickers', 'pants.genie', 'pants.astro', 'pants.greaves', 'pants.dynamo', 'skis.twin', 'skis.stubby', 'skis.swallow', 'skis.powder', 'skis.banana', 'skis.sword', 'skis.galleon', 'skis.starglide', 'skis.dynamo', 'poles.bauble', 'poles.trident', 'poles.hockey', 'poles.broom', 'poles.katana', 'mittens.boxing', 'mittens.dragon', 'mittens.lobster', 'mittens.dynamo', 'boots.moonboot', 'boots.sneaker', 'boots.pixie', 'boots.clown', 'boots.dynamo');
insert into public.case_items (item, rarity, takes_finish) values
  ('trail.tint', 'common', true),
  ('trail.duotone', 'common', true),
  ('trail.morse', 'common', true),
  ('trail.ombre', 'common', true),
  ('trail.candy', 'rare', true),
  ('trail.pulse', 'rare', true),
  ('trail.wake', 'rare', true),
  ('trail.toonstep', 'rare', true),
  ('trail.rainbow', 'epic', false),
  ('trail.sunset', 'epic', false),
  ('trail.glitter', 'epic', true),
  ('trail.bubbles', 'epic', true),
  ('trail.confetti', 'epic', false),
  ('trail.bloom', 'epic', true),
  ('trail.starry', 'epic', true),
  ('trail.ink', 'epic', true),
  ('trail.frostbreath', 'legendary', true),
  ('trail.crystal', 'legendary', true),
  ('trail.storm', 'legendary', true),
  ('helmet.beanie', 'common', true),
  ('helmet.bandana', 'common', true),
  ('helmet.bucket', 'common', true),
  ('helmet.mohawk', 'common', true),
  ('helmet.tricorn', 'rare', true),
  ('helmet.chef', 'rare', true),
  ('helmet.unicorn', 'rare', true),
  ('helmet.hockey', 'rare', true),
  ('helmet.viking', 'epic', true),
  ('helmet.teapot', 'epic', true),
  ('helmet.astro', 'epic', true),
  ('helmet.dragon', 'epic', true),
  ('helmet.archmage', 'legendary', true),
  ('helmet.dynamo', 'legendary', true),
  ('goggles.round', 'common', true),
  ('goggles.cateye', 'common', true),
  ('goggles.bugeye', 'common', true),
  ('goggles.visor', 'rare', true),
  ('goggles.wrap', 'rare', true),
  ('goggles.hearts', 'rare', true),
  ('goggles.snorkel', 'epic', true),
  ('jacket.quilt', 'common', true),
  ('jacket.hoodie', 'common', true),
  ('jacket.arrow', 'rare', true),
  ('jacket.bell', 'rare', true),
  ('jacket.tuxedo', 'rare', true),
  ('jacket.hero', 'rare', true),
  ('jacket.hockey', 'rare', true),
  ('jacket.captain', 'epic', true),
  ('jacket.astro', 'epic', true),
  ('jacket.dragon', 'epic', true),
  ('jacket.archmage', 'legendary', true),
  ('jacket.dynamo', 'legendary', true),
  ('pants.baggy', 'common', true),
  ('pants.bells', 'common', true),
  ('pants.knickers', 'rare', true),
  ('pants.genie', 'rare', true),
  ('pants.astro', 'rare', true),
  ('pants.greaves', 'epic', true),
  ('pants.dynamo', 'legendary', true),
  ('skis.twin', 'common', true),
  ('skis.stubby', 'common', true),
  ('skis.swallow', 'common', true),
  ('skis.powder', 'rare', true),
  ('skis.banana', 'rare', true),
  ('skis.sword', 'rare', true),
  ('skis.galleon', 'epic', true),
  ('skis.starglide', 'legendary', true),
  ('skis.dynamo', 'legendary', true),
  ('poles.bauble', 'common', true),
  ('poles.trident', 'rare', true),
  ('poles.hockey', 'rare', true),
  ('poles.broom', 'epic', true),
  ('poles.katana', 'epic', true),
  ('mittens.boxing', 'rare', true),
  ('mittens.dragon', 'rare', true),
  ('mittens.lobster', 'epic', true),
  ('mittens.dynamo', 'legendary', true),
  ('boots.moonboot', 'common', true),
  ('boots.sneaker', 'common', true),
  ('boots.pixie', 'rare', true),
  ('boots.clown', 'epic', true),
  ('boots.dynamo', 'legendary', true)
on conflict (item) do update set rarity = excluded.rarity, takes_finish = excluded.takes_finish;
insert into public.case_odds (rarity, weight, refund) values
  ('common', 60, 30),
  ('rare', 30, 60),
  ('epic', 9, 120),
  ('legendary', 1, 300)
on conflict (rarity) do update set weight = excluded.weight, refund = excluded.refund;
-- Finishes: a special look on an item, equally likely.
delete from public.finishes where id not in ('gold', 'chrome', 'midnight', 'frost', 'neon');
insert into public.finishes (id) values ('gold'), ('chrome'), ('midnight'), ('frost'), ('neon') on conflict (id) do nothing;
create or replace function public.finish_chance() returns double precision language sql immutable as $$ select 0.1::double precision $$;
create or replace function public.case_price() returns int language sql immutable as $$ select 150 $$;
create or replace function public.case_pity() returns int language sql immutable as $$ select 10 $$;
revoke execute on function public.case_price(), public.case_pity(), public.finish_chance() from public, anon, authenticated;
-- Streak rewards (STREAK in src/config.ts).
delete from public.streak_gifts where day not in (3, 7, 10, 14);
insert into public.streak_gifts (day, item, globes) values
  (3, null, 1),
  (7, 'helmet.yeti', 0),
  (10, 'jacket.yeti', 0),
  (14, 'trail.aurora', 0)
on conflict (day) do update set item = excluded.item, globes = excluded.globes;
create or replace function public.streak_globe_every() returns int language sql immutable as $$ select 7 $$;
revoke execute on function public.streak_globe_every() from public, anon, authenticated;
-- The supporter pack (SUPPORTER in src/config.ts): what's in it and what it costs.
delete from public.pack_items where item not in ('helmet.phoenix', 'jacket.phoenix', 'skis.phoenix', 'trail.blaze');
insert into public.pack_items (item) values ('helmet.phoenix'), ('jacket.phoenix'), ('skis.phoenix'), ('trail.blaze') on conflict do nothing;
create or replace function public.pack_price() returns json language sql immutable as $$ select '{"price": 499, "currency": "usd"}'::json $$;
revoke execute on function public.pack_price() from public, anon, authenticated;
-- Emotes (EMOTE.prices in src/config.ts). One that's taken out can't be bought; who has it keeps it.
delete from public.emotes where id not in ('hop', 'wave', 'fist-pump', 'bow', 'hype', 'flex', 'air-guitar', 'backflip', 'six-seven', 'robot', 'giddy-up');
insert into public.emotes (id, price) values ('hop', 0), ('wave', 300), ('fist-pump', 300), ('bow', 600), ('hype', 600), ('flex', 1000), ('air-guitar', 1000), ('backflip', 1500), ('six-seven', 1000), ('robot', 1000), ('giddy-up', 1000)
on conflict (id) do update set price = excluded.price;
-- Titles (src/titles.ts). A removed title disappears from anyone showing it.
delete from public.titles where id not in ('snow_bunny', 'rookie', 'regular', 'veteran', 'on_a_roll', 'iron_legs', 'unstoppable', 'shiny', 'gold_digger', 'golden_touch', 'sharp', 'podium_regular', 'champion', 'dynasty', 'lucky', 'pathfinder', 'trailblazer', 'cartographer', 'hang_time', 'moon_landing', 'frequent_flyer', 'astronaut', 'speed_demon', 'bullet', 'clean_sheet', 'flawless', 'no_brakes', 'grinder', 'yard_sale', 'cliff_diver', 'upper_half', 'contender', 'photo_finish', 'bridesmaid', 'thumbs_of_steel', 'runaway', 'time_traveler', 'history_maker', 'scenic_route', 'dead_heat', 'back_to_back', 'early_bird', 'buzzer_beater', 'chaos_tamer', 'expert', 'golden_week', 'snow_angel', 'rewind', 'ice_skater', 'powder_hound', 'first_try', 'wrong_way', 'no_look', 'walk_it_off', 'rag_doll', 'so_close', 'one_more_run', 'obsessed', 'snowed_in', 'tourist', 'ski_bum', 'collector');
update public.profiles set title = null where title is not null and title not in ('snow_bunny', 'rookie', 'regular', 'veteran', 'on_a_roll', 'iron_legs', 'unstoppable', 'shiny', 'gold_digger', 'golden_touch', 'sharp', 'podium_regular', 'champion', 'dynasty', 'lucky', 'pathfinder', 'trailblazer', 'cartographer', 'hang_time', 'moon_landing', 'frequent_flyer', 'astronaut', 'speed_demon', 'bullet', 'clean_sheet', 'flawless', 'no_brakes', 'grinder', 'yard_sale', 'cliff_diver', 'upper_half', 'contender', 'photo_finish', 'bridesmaid', 'thumbs_of_steel', 'runaway', 'time_traveler', 'history_maker', 'scenic_route', 'dead_heat', 'back_to_back', 'early_bird', 'buzzer_beater', 'chaos_tamer', 'expert', 'golden_week', 'snow_angel', 'rewind', 'ice_skater', 'powder_hound', 'first_try', 'wrong_way', 'no_look', 'walk_it_off', 'rag_doll', 'so_close', 'one_more_run', 'obsessed', 'snowed_in', 'tourist', 'ski_bum', 'collector');
insert into public.titles (id, stat, goal, coins, ord) values
  ('snow_bunny', 'bunny', 1, 0, 0),
  ('rookie', 'days', 1, 25, 1),
  ('regular', 'days', 7, 50, 2),
  ('veteran', 'days', 30, 150, 3),
  ('on_a_roll', 'streak', 3, 25, 4),
  ('iron_legs', 'streak', 7, 75, 5),
  ('unstoppable', 'streak', 30, 250, 6),
  ('shiny', 'golds', 1, 25, 7),
  ('gold_digger', 'golds', 10, 75, 8),
  ('golden_touch', 'golds', 50, 250, 9),
  ('sharp', 'top10', 1, 50, 10),
  ('podium_regular', 'podiums', 5, 150, 11),
  ('champion', 'wins', 1, 150, 12),
  ('dynasty', 'wins', 10, 400, 13),
  ('lucky', 'epics', 1, 25, 14),
  ('pathfinder', 'shortcuts', 1, 25, 15),
  ('trailblazer', 'shortcuts', 10, 75, 16),
  ('cartographer', 'shortcuts', 40, 200, 17),
  ('hang_time', 'air', 15, 50, 18),
  ('moon_landing', 'air', 20, 100, 19),
  ('frequent_flyer', 'airtotal', 60, 50, 20),
  ('astronaut', 'airtotal', 600, 200, 21),
  ('speed_demon', 'speed', 150, 25, 22),
  ('bullet', 'speed', 190, 100, 23),
  ('clean_sheet', 'clean', 1, 25, 24),
  ('flawless', 'clean', 25, 100, 25),
  ('no_brakes', 'nobrake', 1, 50, 26),
  ('grinder', 'runs', 100, 150, 27),
  ('yard_sale', 'crashes', 50, 50, 28),
  ('cliff_diver', 'falls', 10, 50, 29),
  ('upper_half', 'top50', 1, 25, 30),
  ('contender', 'top25', 1, 50, 31),
  ('photo_finish', 'photo', 1, 75, 32),
  ('bridesmaid', 'seconds', 3, 150, 33),
  ('thumbs_of_steel', 'phonepodium', 1, 150, 34),
  ('runaway', 'runaway', 1, 250, 35),
  ('time_traveler', 'pastrecord', 1, 150, 36),
  ('history_maker', 'pastrecord', 5, 300, 37),
  ('scenic_route', 'last', 1, 150, 38),
  ('dead_heat', 'dead_heat', 1, 150, 39),
  ('back_to_back', 'backtoback', 2, 300, 40),
  ('early_bird', 'early', 1, 25, 41),
  ('buzzer_beater', 'buzzer', 1, 50, 42),
  ('chaos_tamer', 'chaosgold', 1, 100, 43),
  ('expert', 'expertgold', 1, 100, 44),
  ('golden_week', 'goldenweek', 1, 300, 45),
  ('snow_angel', 'snowangel', 1, 25, 46),
  ('rewind', 'restarts', 50, 50, 47),
  ('ice_skater', 'ice', 2000, 50, 48),
  ('powder_hound', 'powder', 1000, 50, 49),
  ('first_try', 'firsttry', 1, 100, 50),
  ('wrong_way', 'backwards', 1, 150, 51),
  ('no_look', 'backgold', 1, 300, 52),
  ('walk_it_off', 'crashgold', 1, 50, 53),
  ('rag_doll', 'mostcrashes', 8, 50, 54),
  ('so_close', 'soclose', 1, 50, 55),
  ('one_more_run', 'dayruns', 100, 75, 56),
  ('obsessed', 'dayruns', 500, 150, 57),
  ('snowed_in', 'hours', 5, 150, 58),
  ('tourist', 'tourist', 5, 75, 59),
  ('ski_bum', 'runs', 500, 300, 60),
  ('collector', 'skins', 82, 300, 61)
on conflict (id) do update set stat = excluded.stat, goal = excluded.goal, coins = excluded.coins, ord = excluded.ord;
