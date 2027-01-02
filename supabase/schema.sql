-- Schussle leaderboard (Milestone 5).
-- Paste this whole file into Supabase → SQL Editor → New query, then Run. Safe to run again.
--
-- Players get an anonymous account on first visit (no sign-up). They pick a display name, and
-- each finished run that beats their best for the day is posted with its inputs (for replays and
-- the daily overlay video). The browser can't touch the tables directly: everything goes through
-- the functions below, which check the rules.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists profiles_name_lower on public.profiles (lower(name));

create table if not exists public.runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,                -- the daily mountain's date (days change at midnight US Eastern)
  track text not null,              -- seed.reroll.generatorVersion: which version of that day's mountain
  time double precision not null,   -- finish time in seconds, exact (sub-tick)
  ticks int not null,               -- run length in 60 Hz sim ticks
  inputs jsonb not null,            -- run-length encoded input masks: replays reproduce the run exactly
  loadout jsonb,                    -- what the skier wore (outfit + trail), so their ghost looks like them; looks only
  achieved_at timestamptz not null default now(),
  unique (user_id, day, track)      -- one row per player per day: their best
);
alter table public.runs add column if not exists loadout jsonb; -- for databases made before it existed
-- What the run was played on, as the game says ('pc' keys, 'mobile' touch; null before it was kept). Looks only.
-- Slow motion (user, 2026-12-31): seconds the run took by the server's clock, beyond what was skied, from two seconds in to the finish.
-- About 0 for an honest run; more if the game was slowed down, or paused. Null: not known (an older game, or sent later). Only shown to us, in the daily email.
alter table public.runs add column if not exists extra real;
alter table public.runs add column if not exists device text check (device in ('pc', 'mobile'));
create index if not exists runs_board on public.runs (day, track, time, achieved_at);
-- Past mountains (2026-12-20): runs skied on a day after it closed. Kept apart from runs, so a day's
-- final standings (and its podium, rewards, streaks and stats) never change; the "All time" board is
-- the best of both. One row per player per mountain: their best since the day closed.
create table if not exists public.archive_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  track text not null,
  time double precision not null,
  ticks int not null,
  inputs jsonb not null,
  loadout jsonb,
  device text check (device in ('pc', 'mobile')),
  achieved_at timestamptz not null default now(),
  unique (user_id, day, track)
);
create index if not exists archive_runs_board on public.archive_runs (day, track, time, achieved_at);
alter table public.archive_runs enable row level security;

-- Coins (earned only, never bought): the balance, plus a log with one row per reward, so each
-- reward can only ever be paid once (first run of a day, each medal, streak, podium …).
alter table public.profiles add column if not exists coins int not null default 0;
create table if not exists public.coin_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,                -- the game day the reward is for
  reason text not null,             -- first, streak, bronze, silver, gold, podium1-3, top10
  amount int not null,
  created_at timestamptz not null default now(),
  unique (user_id, day, reason)
);
-- Each day's medal times (from the track file). Filled by supabase/medals.sql (npm run medals:sql);
-- runs on a day missing there can't be posted.
create table if not exists public.day_medals (
  day date not null,
  track text not null,
  gold double precision not null,
  silver double precision not null,
  bronze double precision not null,
  primary key (day, track)
);
-- Cases (the shop): skins only come from opening cases, bought with coins (never real money).
-- The pool, odds and price are filled by supabase/shop.sql (npm run shop:sql, from src/cosmetics.ts
-- and CASES in config.ts). Starter items are never in the pool: everyone owns them.
drop function if exists public.buy_item(text); -- an earlier draft sold skins directly
drop function if exists public.my_items();
drop table if exists public.shop_items;
create table if not exists public.case_items (
  item text primary key,            -- category.item, e.g. helmet.viking
  rarity text not null              -- common, rare, epic, legendary
);
create table if not exists public.case_odds (
  rarity text primary key,
  weight int not null,              -- chance = weight / sum of weights (of rarities that have items)
  refund int not null               -- coins back for a duplicate
);
-- Finishes (Gold, Chrome …): special looks a globe's item can come in; each unlocks on that one item.
alter table public.case_items add column if not exists takes_finish boolean not null default true; -- false: its colours are fixed (Rainbow)
create table if not exists public.finishes (id text primary key);
alter table public.profiles add column if not exists pity int not null default 0; -- (cases since the last epic or better: not used since 2027-01-01)
-- The bunny hill (tutorial): finishing it once gives the Snow Bunny title and a free globe.
alter table public.profiles add column if not exists bunny_at timestamptz; -- when they collected it (null = not yet)
alter table public.profiles add column if not exists free_globes int not null default 0; -- globes to open without paying
alter table public.profiles add column if not exists epic_globes int not null default 0; -- … and Epic globes
create table if not exists public.case_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  item text not null,
  rarity text not null,
  duplicate boolean not null,
  opened_at timestamptz not null default now()
);
alter table public.case_log add column if not exists finish text; -- the finish it came in, if any
create index if not exists case_log_user on public.case_log (user_id); -- titles count your globes
-- Titles: earned by achievements (never in cases), shown next to your name. The list (which stat,
-- what goal) is filled by supabase/shop.sql from src/titles.ts; profiles.title is the one you show.
create table if not exists public.titles (
  id text primary key,
  stat text not null,               -- a key of title_stats(): days, streak, golds, top10, podiums, wins, epics, skins
  goal int not null,
  ord int not null default 0
);
alter table public.titles add column if not exists coins int not null default 0; -- paid once, when earned
-- Titles given by hand for one moment (secret titles in src/titles.ts, e.g. dead_heat). title_stats
-- counts each as a stat named after the title, so earning, paying and showing work as for any title.
create table if not exists public.title_gifts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  given_at timestamptz not null default now(),
  why text,
  primary key (user_id, title)
);
alter table public.title_gifts enable row level security; -- no policies: read by title_stats only
alter table public.profiles add column if not exists title text;
-- A name taken away by hand after reports: the old name, and when. The player shows as
-- "Schussler 1234" until they pick a new one. See report_name.
alter table public.profiles add column if not exists hidden_name text;
alter table public.profiles add column if not exists name_hidden_at timestamptz;
-- Per-run stats for titles (airtime, speed, shortcuts …), worked out by the run checker from the inputs.
-- One row per run attempt; a run can be sent again as it goes on, and each value only ever grows.
create table if not exists public.run_stats (
  user_id uuid not null references public.profiles(id) on delete cascade,
  run_id text not null,
  day date not null,
  track text not null,
  finished boolean not null default false,  -- crossed the finish with every gate
  shortcuts int not null default 0,         -- bitmask of shortcuts taken
  longest_air real not null default 0,      -- seconds
  total_air real not null default 0,        -- seconds
  top_speed real not null default 0,        -- m/s
  crashes int not null default 0,
  falls int not null default 0,
  respawns int not null default 0,
  braked boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, run_id)
);
alter table public.run_stats add column if not exists ticks int not null default 0; -- how long it was (60 Hz)
alter table public.run_stats add column if not exists hash text;                    -- of its inputs: the same run counts once
create index if not exists run_stats_user_day on public.run_stats (user_id, day);
-- Runs on a past mountain (2026-12-21): day is the mountain's, played_on the day they were skied. They count
-- for titles and today's quests, never for that day's own totals (the recap) or its streaks.
alter table public.run_stats add column if not exists past boolean not null default false;
alter table public.run_stats add column if not exists played_on date;
create index if not exists run_stats_played_on on public.run_stats (user_id, played_on) where past;
alter table public.run_stats add column if not exists early_crash boolean not null default false; -- crashed in the first 3 s
alter table public.run_stats add column if not exists ice_m real not null default 0;                -- metres on ice
alter table public.run_stats add column if not exists powder_m real not null default 0;             -- metres in powder
alter table public.run_stats add column if not exists backwards boolean not null default false;   -- finished, skied backwards from the first gate on
alter table public.run_stats add column if not exists time double precision;                        -- race time, if finished
alter table public.run_stats add column if not exists created_at timestamptz;                       -- when first sent (null: before it was kept)
alter table public.run_stats alter column created_at set default now();
-- Daily quests: three per day (slot 1 easy … 3 hard), from supabase/quests.sql (npm run quests:sql).
create table if not exists public.quests (
  day date not null,
  slot int not null,
  stat text not null,               -- a key of day_stats()
  goal int not null,
  coins int not null,
  primary key (day, slot)
);
-- Weekly quests: three per week (week: its Monday), from the same file.
create table if not exists public.weekly_quests (
  week date not null,
  slot int not null,
  stat text not null,               -- a key of week_stats()
  goal int not null,
  coins int not null,
  primary key (week, slot)
);
alter table public.weekly_quests enable row level security;
revoke all on public.weekly_quests from anon, authenticated;
create table if not exists public.owned_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item text not null,
  how text not null default 'case', -- case (later: podium, streak …)
  acquired_at timestamptz not null default now(),
  primary key (user_id, item)
);
create table if not exists public.owned_finishes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item text not null,
  finish text not null,
  acquired_at timestamptz not null default now(),
  primary key (user_id, item, finish)
);

-- Streak rewards (STREAK in src/config.ts, filled by supabase/shop.sql): given once per player.
create table if not exists public.streak_gifts (
  day int primary key,
  item text,                        -- a skin that only comes from streaks, or null
  globes int not null default 0     -- free snow globes
);
-- The set you win in live matches, in this order (LIVE_SET in src/config.ts, filled by supabase/shop.sql; given by live_pay in live.sql).
create table if not exists public.live_items (item text primary key, ord int not null);
alter table public.live_items enable row level security;
revoke all on public.live_items from anon, authenticated;
-- What was given. Gifts from the list: start = -infinity, so once ever. The weekly globe: start = the
-- streak's first day, so once per streak and week.
create table if not exists public.streak_log (
  user_id uuid not null references public.profiles (id) on delete cascade,
  start date not null,
  day int not null,
  given_at timestamptz not null default now(),
  primary key (user_id, start, day)
);

-- The supporter pack: its items (SUPPORTER in src/config.ts, filled by supabase/shop.sql) and who paid
-- for it. Written only by the payment function (supabase/functions/pay) through pay_done and pay_undone.
create table if not exists public.pack_items (item text primary key);
create table if not exists public.purchases (
  session text primary key,         -- Stripe's checkout session: each one counts once
  user_id uuid references public.profiles (id) on delete set null, -- the record stays if the account goes
  payment text not null,            -- Stripe's payment, for refunds
  amount int not null,              -- in cents, tax included
  currency text not null,
  test boolean not null,            -- paid with a test card
  status text not null,             -- paid, refunded, duplicate (bought twice: refunded by itself)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists purchases_user on public.purchases (user_id);
create index if not exists purchases_payment on public.purchases (payment);

-- Name reports from the leaderboard (report_name), and names that were taken away and can't be
-- picked again (by name_key, so "N.i.g.e.r" is the same name).
create table if not exists public.name_reports (
  reporter uuid not null references public.profiles (id) on delete cascade,
  target uuid not null references public.profiles (id) on delete cascade,
  name text not null,               -- the name reported (a new name starts with no reports)
  at timestamptz not null default now(),
  primary key (reporter, target, name)
);
create index if not exists name_reports_target on public.name_reports (target, name);
create table if not exists public.banned_names (
  key text primary key,
  name text not null,
  at timestamptz not null default now()
);

-- No direct access from the browser; only through the functions below.
alter table public.profiles enable row level security;
alter table public.runs enable row level security;
alter table public.coin_log enable row level security;
alter table public.day_medals enable row level security;
alter table public.case_items enable row level security;
alter table public.case_odds enable row level security;
alter table public.case_log enable row level security;
alter table public.owned_items enable row level security;
alter table public.owned_finishes enable row level security;
alter table public.finishes enable row level security;
alter table public.titles enable row level security;
alter table public.run_stats enable row level security;
alter table public.quests enable row level security;
alter table public.pack_items enable row level security;
alter table public.purchases enable row level security;
alter table public.streak_gifts enable row level security;
alter table public.streak_log enable row level security;
alter table public.name_reports enable row level security;
alter table public.banned_names enable row level security;
revoke all on public.name_reports, public.banned_names, public.pack_items, public.purchases, public.streak_gifts, public.streak_log, public.quests, public.profiles, public.runs, public.coin_log, public.day_medals, public.case_items, public.case_odds,
  public.case_log, public.owned_items, public.owned_finishes, public.finishes, public.titles, public.run_stats from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------
-- Today's date for the game: the day rolls over at midnight US Eastern (daylight saving aware).
create or replace function public.today_et() returns date
language sql stable as $$
  select (now() at time zone 'America/New_York')::date
$$;
-- Days before this one are over (20 minutes after midnight US Eastern: runs may finish just after it).
create or replace function public.closed_day() returns date
language sql stable as $$
  select ((now() at time zone 'America/New_York') - interval '20 minutes')::date
$$;

-- A name reduced to plain lowercase a-z for comparing: accents removed (é → e, ø → o, æ → ae).
-- Keep in sync with foldName in src/net/names.ts.
create or replace function public.fold_name(p text) returns text
language sql immutable as $$
  select translate(replace(replace(replace(replace(lower(p), 'æ', 'ae'), 'œ', 'oe'), 'ß', 'ss'), 'þ', 'th'),
    'àáâãäåāăąçćĉċčďđðèéêëēĕėęěĝğġģĥħìíîïĩīĭįıĵķĸĺļľŀłñńņňŉŋòóôõöøōŏőŕŗřśŝşšſţťŧùúûüũūŭůűųŵýÿŷźżž',
    'aaaaaaaaacccccdddeeeeeeeeegggghhiiiiiiiiijkklllllnnnnnnooooooooorrrssssstttuuuuuuuuuuwyyyzzz')
$$;

-- Basic offensive-name filter. Keep the word lists in sync with src/net/names.ts.
-- `parts`: blocked anywhere in the name (after removing spaces/symbols and undoing leetspeak).
-- `words`: blocked only as a whole word (they appear inside innocent names otherwise).
create or replace function public.is_bad_name(p text) returns boolean
language plpgsql immutable as $$
declare
  t text := translate(fold_name(p), '0134578@$!|', 'oieastbasii');
  -- Innocent words that contain a `parts` entry are removed first ("Nigerian" is fine, "niger" isn't).
  squashed text := regexp_replace(regexp_replace(t, '[^a-z]', '', 'g'), 'nigeria|nigerien', '-', 'g');
  collapsed text := regexp_replace(squashed, '(.)\1+', '\1', 'g');
  w text;
  parts text[] := array[
    'fuck', 'fuk', 'fck', 'shit', 'cunt', 'nigg', 'niga', 'nigr', 'fagg', 'faggot', 'retard', 'whore',
    'slut', 'bitch', 'rapist', 'nazi', 'hitler', 'penis', 'vagina', 'pussy', 'porn', 'dildo', 'jizz',
    'boob', 'tranny', 'kike', 'wetback', 'beaner', 'gook', 'molest', 'pedophil', 'incest', 'blowjob',
    'handjob', 'horny', 'milf', 'twat', 'wanker', 'bollock', 'asshole', 'arsehole', 'motherf', 'kkk',
    'killyourself', 'niger',
    'schussle', 'shussle' -- nobody can pass for the game
  ];
  words text[] := array[
    'ass', 'arse', 'cock', 'dick', 'sex', 'spic', 'chink', 'tit', 'tits', 'fag', 'nig', 'hoe', 'cuck',
    'cum', 'coon', 'paki', 'rape', 'pedo', 'anal', 'anus', 'wank', 'heil', 'isis', 'kys',
    'admin', 'administrator', 'moderator', 'mod', 'official', 'support', 'staff', 'developer', 'dev'
  ];
begin
  foreach w in array parts loop
    if position(w in squashed) > 0 then return true; end if;
    -- "fuuuck" → "fuck"; only for list words without double letters ("nigg" collapsed is "nig").
    if w = regexp_replace(w, '(.)\1+', '\1', 'g') and position(w in collapsed) > 0 then return true; end if;
  end loop;
  foreach w in array words loop
    if t ~ ('(^|[^a-z])' || w || '([^a-z]|$)') then return true; end if;
  end loop;
  return false;
end
$$;

-- A name as compared for banned names: folded, leetspeak undone, letters only.
create or replace function public.name_key(p text) returns text
language sql immutable as $$
  select regexp_replace(translate(fold_name(p), '0134578@$!|', 'oieastbasii'), '[^a-z]', '', 'g')
$$;

-- Friends (2026-12-23, src/friends.ts): `asker` asked, accepted_at once the other said yes. Declined requests
-- stay (declined_at) so the asker can't keep asking; the one who declined can still ask them.
create table if not exists public.friends (
  asker uuid not null references public.profiles (id) on delete cascade,
  friend uuid not null references public.profiles (id) on delete cascade,
  asked_at timestamptz not null default now(),
  accepted_at timestamptz,
  declined_at timestamptz,
  primary key (asker, friend),
  check (asker <> friend)
);
create unique index if not exists friends_pair on public.friends (least(asker, friend), greatest(asker, friend));
create index if not exists friends_friend on public.friends (friend);
alter table public.friends enable row level security; -- no policies: only through the functions below
-- Who may watch your runs on a mountain whose day isn't over: 'private' (only you), 'friends' or 'everyone' (Public, the default).
alter table public.profiles add column if not exists replays text not null default 'everyone' check (replays in ('private', 'friends', 'everyone'));
-- Emotes: what your skier does after your run and on the podium. Bought once with coins, never in globes (user,
-- 2026-12-24). The list and prices are filled by supabase/shop.sql from src/config.ts.
create table if not exists public.emotes (id text primary key, price int not null check (price >= 0));
create table if not exists public.owned_emotes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  emote text not null,
  paid int not null,
  bought_at timestamptz not null default now(),
  primary key (user_id, emote)
);
alter table public.emotes enable row level security; -- no policies on either: only through the functions below
alter table public.owned_emotes enable row level security;
revoke all on public.emotes, public.owned_emotes from anon, authenticated;
alter table public.profiles add column if not exists emote text; -- the one they do. Null: never picked (the free one); 'none': just stand
-- The flag a player picked to show by their name (src/flags.ts), e.g. 'ca' or 'gb-sct'. Null: none, unless they pick one.
alter table public.profiles add column if not exists country text check (country ~ '^[a-z]{2}(-[a-z]{3})?$');
-- The code in a player's own "Race me" link: whoever has the link may race that ghost (that day only).
create table if not exists public.share_codes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  code text not null,
  primary key (user_id, day)
);
alter table public.share_codes enable row level security;

-- When each player's game last said it was open (once a minute, here()). Only friends ever see it, as online or not.
create table if not exists public.presence (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.presence enable row level security; -- no policies: only through here() and my_friends()

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friends where accepted_at is not null and ((asker = a and friend = b) or (asker = b and friend = a)))
$$;
-- May `viewer` watch `owner`'s run on this mountain? Everyone's once its day is over; before that your own,
-- and whoever their setting lets (profiles.replays; user, 2026-12-23: Public unless they choose Friends or Private).
create or replace function public.can_watch(viewer uuid, owner uuid, p_day date) returns boolean
language sql stable security definer set search_path = public as $$
  select p_day < closed_day() or viewer = owner
    or exists (select 1 from profiles where id = owner and (replays = 'everyone' or (replays = 'friends' and are_friends(viewer, owner))))
$$;

-- Each player's best on one mountain: on the day itself (p_all false: the day's final board), or
-- of all time (p_all: the day plus runs since it closed, from archive_runs).
create or replace function public.day_best(p_day date, p_track text, p_all boolean default false)
returns table (user_id uuid, "time" double precision, achieved_at timestamptz, inputs jsonb, loadout jsonb, device text)
language sql stable security definer set search_path = public as $$
  select distinct on (x.user_id) x.user_id, x.time, x.achieved_at, x.inputs, x.loadout, x.device from (
    select ru.user_id, ru.time, ru.achieved_at, ru.inputs, ru.loadout, ru.device from runs ru where ru.day = p_day and ru.track = p_track
    union all
    select a.user_id, a.time, a.achieved_at, a.inputs, a.loadout, a.device from archive_runs a where p_all and a.day = p_day and a.track = p_track
  ) x
  order by x.user_id, x.time, x.achieved_at
$$;

-- A player's rank and time on one day's mountain, and the number of players (p_all: of all time).
drop function if exists public.standing_of(uuid, date, text); -- before p_all
create or replace function public.standing_of(uid uuid, p_day date, p_track text, p_all boolean default false) returns json
language sql stable security definer set search_path = public as $$
  with ranked as (
    select user_id, time, row_number() over (order by time, achieved_at) as r
    from day_best(p_day, p_track, p_all)
  )
  select json_build_object(
    'rank', (select r from ranked where user_id = uid),
    'time', (select time from ranked where user_id = uid),
    'total', (select count(*) from ranked)
  )
$$;
-- Yours.
drop function if exists public.standing(date, text); -- before p_all
create or replace function public.standing(p_day date, p_track text, p_all boolean default false) returns json
language sql stable security definer set search_path = public as $$
  select standing_of(auth.uid(), p_day, p_track, p_all)
$$;

-- ---------------------------------------------------------------------------------------------
-- Functions the game calls
-- ---------------------------------------------------------------------------------------------
-- Your display name, or null if you haven't picked one (or it was taken away after reports).
create or replace function public.my_name() returns text
language sql stable security definer set search_path = public as $$
  select name from profiles where id = auth.uid() and name_hidden_at is null
$$;

-- Pick or change your display name. Returns 'ok' or a reason: length, chars, few_letters, bad, taken.
create or replace function public.set_name(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n text := btrim(regexp_replace(normalize(coalesce(p_name, ''), NFC), '\s+', ' ', 'g'));
begin
  if uid is null then return 'signed_out'; end if;
  if char_length(n) < 3 or char_length(n) > 16 then return 'length'; end if;
  if n !~ '^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ0-9 _.-]+$' then return 'chars'; end if;
  if char_length(regexp_replace(n, '[ _.-]', '', 'g')) < 2 then return 'few_letters'; end if;
  if is_bad_name(n) or exists (select 1 from banned_names where key = name_key(n)) then return 'bad'; end if;
  -- Taken if it matches another name ignoring case and accents ("Jose" vs "José").
  if exists (select 1 from profiles where fold_name(name) = fold_name(n) and id <> uid) then return 'taken'; end if;
  insert into profiles (id, name) values (uid, n)
    on conflict (id) do update set name = excluded.name, updated_at = now(), hidden_name = null, name_hidden_at = null;
  return 'ok';
exception when unique_violation then
  return 'taken';
end
$$;

-- The flag by your name: '' for none, null if you haven't picked a name yet.
create or replace function public.my_country() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(country, '') from profiles where id = auth.uid()
$$;
-- Pick a flag, or none ('' or null). False: no name yet, or not a country code.
create or replace function public.set_country(p_country text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  c text := nullif(p_country, '');
begin
  if c !~ '^[a-z]{2}(-[a-z]{3})?$' then return false; end if;
  update profiles set country = c, updated_at = now() where id = auth.uid();
  return found;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Coins
-- ---------------------------------------------------------------------------------------------
-- How many coins each reward pays. Tune here, then run this file again.
create or replace function public.coin_amount(p_reason text) returns int
language sql immutable as $$
  select case p_reason
    when 'first' then 50     -- first finished run of the day
    when 'bronze' then 20    -- each medal reached pays once a day (a gold day pays all three: 100)
    when 'silver' then 30
    when 'gold' then 50
    when 'streak' then 10    -- per day of your streak (days in a row with a finish), from 2 days
    when 'podium1' then 500  -- final place on a closed day with at least 5 skiers
    when 'podium2' then 300
    when 'podium3' then 150
    when 'top10' then 30     -- top 10% of a closed day with at least 10 skiers
    else 0
  end
$$;
-- Free snow globes on top of a podium's coins, paid with them when the day closes.
create or replace function public.podium_globes(p_reason text) returns int
language sql immutable as $$
  select case p_reason when 'podium1' then 5 when 'podium2' then 3 when 'podium3' then 1 else 0 end
$$;
alter table public.coin_log add column if not exists globes int not null default 0; -- free globes paid with this reward
create or replace function public.streak_cap() returns int language sql immutable as $$ select 7 $$; -- streak bonus stops growing here

-- Pay a reward once: 0 if it was already paid.
create or replace function public.give_coins(uid uuid, p_day date, p_reason text, p_amount int) returns int
language plpgsql security definer set search_path = public as $$
begin
  if p_amount <= 0 then return 0; end if;
  insert into coin_log (user_id, day, reason, amount) values (uid, p_day, p_reason, p_amount) on conflict do nothing;
  if not found then return 0; end if;
  update profiles set coins = coins + p_amount where id = uid;
  return p_amount;
end
$$;

-- Rewards for a posted run: first run of the day (+ streak) and each medal its time reaches.
create or replace function public.run_rewards(uid uuid, p_day date, p_track text, p_time double precision)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  res jsonb := '[]';
  m day_medals%rowtype;
  got int;
  streak int := 0;
  d date := p_day;
  tier text;
  lim double precision;
begin
  select * into m from day_medals where day = p_day and track = p_track;

  got := give_coins(uid, p_day, 'first', coin_amount('first'));
  if got > 0 then
    res := res || jsonb_build_object('reason', 'first', 'amount', got);
    while exists (select 1 from runs where user_id = uid and day = d) loop
      streak := streak + 1;
      d := d - 1;
    end loop;
    if streak >= 2 then
      got := give_coins(uid, p_day, 'streak', least(streak, streak_cap()) * coin_amount('streak'));
      if got > 0 then res := res || jsonb_build_object('reason', 'streak', 'amount', got, 'days', streak); end if;
    end if;
  end if;

  if m.day is not null then
    foreach tier in array array['bronze', 'silver', 'gold'] loop
      lim := m.bronze;
      if tier = 'silver' then lim := m.silver; end if;
      if tier = 'gold' then lim := m.gold; end if;
      if p_time <= lim then
        got := give_coins(uid, p_day, tier, coin_amount(tier));
        if got > 0 then res := res || jsonb_build_object('reason', tier, 'amount', got); end if;
      end if;
    end loop;
  end if;
  return res;
end
$$;

-- Your streak: days in a row with a finish, up to today (or yesterday, if you haven't skied today
-- yet), and the coins its next day pays (the same sums as run_rewards).
create or replace function public.my_streak() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t date := today_et();
  d date;
  n int := 0;
  skied boolean;
begin
  if uid is null or not exists (select 1 from profiles where id = uid) then return null; end if;
  skied := exists (select 1 from runs where user_id = uid and day = t);
  d := case when skied then t else t - 1 end;
  while exists (select 1 from runs where user_id = uid and day = d) loop
    n := n + 1;
    d := d - 1;
  end loop;
  return json_build_object('days', n, 'today', skied, 'next', least(n + 1, streak_cap()) * coin_amount('streak'));
end
$$;

-- Every how many days of a streak a globe is given. supabase/shop.sql replaces it with the number in config.ts.
create or replace function public.streak_globe_every() returns int language sql immutable as $$ select 7 $$;

-- Your streak (as my_streak), after giving every streak reward you've reached and not had yet. Looks
-- at all your streaks, so one that was reached on a day you didn't open the game again still counts.
-- Adds gifts: [{day, item, new, globes}], had: [days of the list you've been given], free: globes waiting.
create or replace function public.claim_streak() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  gifts jsonb := '[]';
  r record;
  fresh boolean;
begin
  if uid is null then return null; end if;
  perform 1 from profiles where id = uid for update; -- one at a time per player
  if not found then return null; end if;
  for r in
    with d as (select distinct runs.day from runs where user_id = uid),
    i as (select d.day, d.day - (row_number() over (order by d.day))::int as grp from d),
    s as (select min(i.day) as start, count(*)::int as len from i group by grp)
    select '-infinity'::date as start, g.day as goal, g.item, g.globes from streak_gifts g where g.day <= (select max(len) from s)
    union all
    select s.start, w.goal, null, 1 from s cross join lateral generate_series(streak_globe_every(), s.len, streak_globe_every()) as w(goal)
    order by goal, start
  loop
    insert into streak_log (user_id, start, day) values (uid, r.start, r.goal) on conflict do nothing;
    continue when not found;
    fresh := false;
    if r.item is not null then
      insert into owned_items (user_id, item, how) values (uid, r.item, 'streak') on conflict do nothing;
      fresh := found;
    end if;
    update profiles set free_globes = free_globes + r.globes where id = uid;
    gifts := gifts || jsonb_build_object('day', r.goal, 'item', r.item, 'new', fresh, 'globes', r.globes);
  end loop;
  return (my_streak()::jsonb || jsonb_build_object('gifts', gifts,
    'had', (select coalesce(jsonb_agg(l.day order by l.day), '[]'::jsonb) from streak_log l where l.user_id = uid and l.start = '-infinity'),
    'free', (select free_globes from profiles where id = uid)))::json;
end
$$;

-- Your coins.
create or replace function public.my_coins() returns int
language sql stable security definer set search_path = public as $$
  select coins from profiles where id = auth.uid()
$$;

-- Podium and top-10% rewards are paid to every player as soon as a day closes, whether or not they
-- come back: 20 minutes after midnight US Eastern (runs may finish just after it). Paid by
-- settle_closed_days(), which any player opening the game sets off (settle_rewards); each day once.
-- A reward paid this way is logged unseen (coin_log.seen): the player is told about it when they next
-- open the game, however long that takes. (Only days they skied: that's a day or two at most.)
alter table public.coin_log add column if not exists seen boolean not null default true;
create table if not exists public.settled_days (
  day date not null,
  track text not null,
  settled_at timestamptz not null default now(),
  primary key (day, track)
);
alter table public.settled_days enable row level security; -- no direct access, like the other tables

create or replace function public.settle_closed_days() returns int
language plpgsql security definer set search_path = public as $$
declare
  closed date := ((now() at time zone 'America/New_York') - interval '20 minutes')::date; -- days before this are over
  d record;
  r record;
  why text; -- the reward (not "reason": that is a coin_log column)
  n int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('settle_closed_days')) then return 0; end if; -- someone else is on it
  for d in
    select distinct ru.day, ru.track from runs ru
    where ru.day < closed and not exists (select 1 from settled_days s where s.day = ru.day and s.track = ru.track)
    order by ru.day
  loop
    for r in
      select user_id, row_number() over (order by time, achieved_at) as rk, count(*) over () as cnt
      from runs where day = d.day and track = d.track
    loop
      why := case
        when r.cnt >= 5 and r.rk <= 3 then 'podium' || r.rk
        when r.cnt >= 10 and r.rk <= ceil(r.cnt * 0.1) then 'top10'
      end;
      if why is not null and give_coins(r.user_id, d.day, why, coin_amount(why)) > 0 then
        update coin_log set seen = false, globes = podium_globes(why) where user_id = r.user_id and day = d.day and coin_log.reason = why;
        if podium_globes(why) > 0 then update profiles set free_globes = free_globes + podium_globes(why) where id = r.user_id; end if;
      end if;
    end loop;
    insert into settled_days (day, track) values (d.day, d.track) on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end
$$;

-- When the game opens: settle any closed days, catch up run rewards, then tell the player about the
-- podium and top-10% rewards they haven't seen yet.
create or replace function public.settle_rewards() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  closed date := ((now() at time zone 'America/New_York') - interval '20 minutes')::date;
  res jsonb := '[]';
  r record;
  x jsonb;
begin
  if uid is null or not exists (select 1 from profiles where id = uid) then return json_build_object('rewards', res, 'coins', null); end if;
  perform settle_closed_days();
  -- Catch up: the run rewards (first run, streak, medals) for your stored bests of the last week,
  -- e.g. a best posted before coins existed, or before that day's medal times were uploaded.
  for r in select day, track, time from runs where user_id = uid and day >= closed - 7 order by day loop
    for x in select * from jsonb_array_elements(run_rewards(uid, r.day, r.track, r.time)) loop
      res := res || (x || jsonb_build_object('day', r.day));
    end loop;
  end loop;
  -- Podium and top 10%, paid when the day closed: news, however long ago.
  for r in
    select c.day, c.reason, c.amount, c.globes,
      (select count(*) from runs ru where ru.day = c.day and ru.track = me.track and (ru.time, ru.achieved_at) < (me.time, me.achieved_at)) + 1 as rk,
      (select count(*) from runs ru where ru.day = c.day and ru.track = me.track) as cnt
    from coin_log c
    join runs me on me.user_id = uid and me.day = c.day
    where c.user_id = uid and not c.seen
    order by c.day
  loop
    res := res || jsonb_build_object('reason', r.reason, 'amount', r.amount, 'globes', r.globes, 'day', r.day, 'rank', r.rk, 'of', r.cnt);
  end loop;
  update coin_log set seen = true where user_id = uid and not seen;
  return json_build_object('rewards', res, 'coins', (select coins from profiles where id = uid));
end
$$;

-- An outfit from a player's game, without the case, streak, live and pack items and the finishes they don't own
-- (their ghost shows the default there). Null if it isn't one.
create or replace function public.own_loadout(uid uuid, p_loadout jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_loadout is null or jsonb_typeof(p_loadout) <> 'object' or length(p_loadout::text) > 2000 then null else (
    select coalesce(jsonb_object_agg(e.k, case
      when not exists (select 1 from owned_finishes f
        where f.user_id = uid and f.item = e.k || '.' || (e.v->>'item') and f.finish = e.v->>'finish') then e.v - 'finish'
      else e.v end), '{}'::jsonb)
    from jsonb_each(case when jsonb_typeof(p_loadout) = 'object' then p_loadout else '{}'::jsonb end) as e(k, v)
    where jsonb_typeof(e.v) = 'object' and (
      not (exists (select 1 from case_items s where s.item = e.k || '.' || (e.v->>'item'))
        or exists (select 1 from streak_gifts g where g.item = e.k || '.' || (e.v->>'item'))
        or exists (select 1 from live_items l where l.item = e.k || '.' || (e.v->>'item'))
        or exists (select 1 from pack_items k where k.item = e.k || '.' || (e.v->>'item')))
      or exists (select 1 from owned_items o where o.user_id = uid and o.item = e.k || '.' || (e.v->>'item')))
  ) end
$$;

-- Runs a player skied, checked: only the run checker (supabase/functions/run) may call this, after
-- skiing each one again. p_runs: [{id, hash, time (null: not finished, or a gate missed), ticks, inputs, stats}].
-- Counts their stats. p_board: also keeps the best finished one on the leaderboard and pays its coins (the
-- game asks for that apart, so the finish screen can show what was paid).
-- Only today's mountain (plus 15 minutes of grace after midnight). Refused, one by one:
--   copied: someone else has exactly this time, which only happens when their run was sent again;
--   time: more skiing than the day has had time for; limit: 3000 runs a day; bad: shorter than 5 s or over 15 min.
-- Returns your standing plus the rewards paid, your coins and refused: [{id, why}], or {error}.
-- The start of the run someone is on, as the server saw it: when, and what they had pressed by then (so it can't be of another run).
create table if not exists public.run_marks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  ticks int not null,
  hash text not null
);
alter table public.run_marks enable row level security; -- no policies: only through the functions below
revoke all on public.run_marks from anon, authenticated;
create or replace function public.mark_run(p_ticks int, p_hash text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_ticks is null or p_ticks not between 60 and 600 or p_hash is null or p_hash !~ '^[0-9a-f]{32}$' or not exists (select 1 from profiles where id = auth.uid()) then return; end if;
  insert into run_marks (user_id, ticks, hash) values (auth.uid(), p_ticks, p_hash)
    on conflict (user_id) do update set at = now(), ticks = excluded.ticks, hash = excluded.hash;
end
$$;
-- … for the run checker (supabase/functions/run): how many seconds ago.
create or replace function public.run_mark(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('ticks', ticks, 'hash', hash, 'ago', extract(epoch from now() - at)) from run_marks where user_id = p_user
$$;
revoke execute on function public.mark_run(int, text), public.run_mark(uuid) from public, anon, authenticated;
grant execute on function public.mark_run(int, text) to authenticated;
grant execute on function public.run_mark(uuid) to service_role;

create or replace function public.post_runs(p_user uuid, p_day date, p_track text, p_runs jsonb, p_board boolean, p_loadout jsonb default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  today date := today_et();
  r jsonb;
  st jsonb;
  rid text;
  t double precision;
  best double precision;
  why text;
  refused jsonb := '[]';
  skied bigint;  -- ticks of the day so far
  len int;
  n int;
  had int;
  paid jsonb := '[]';
begin
  perform 1 from profiles where id = p_user for update; -- one at a time per player
  if not found then return json_build_object('error', 'name'); end if;
  if p_day <> today and not (p_day = today - 1 and (now() at time zone 'America/New_York')::time < time '00:15') then
    if p_day < today then return post_past_runs(p_user, p_day, p_track, p_runs, p_board, p_loadout); end if; -- a past mountain
    return json_build_object('error', 'day');
  end if;
  if not exists (select 1 from day_medals where day = p_day and track = p_track) then return json_build_object('error', 'track'); end if;
  select coalesce(sum(ticks), 0), count(*) into skied, n from run_stats where user_id = p_user and day = p_day;

  for r in select * from jsonb_array_elements(p_runs) loop
    rid := left(r->>'id', 40);
    st := r->'stats';
    t := (r->>'time')::double precision;
    len := (r->>'ticks')::int;
    had := (select ticks from run_stats where user_id = p_user and run_id = rid);
    why := case
      when t is not null and (t < 5 or t > 900) then 'bad'
      when t is not null and exists (select 1 from runs where day = p_day and track = p_track and time = t and user_id <> p_user) then 'copied'
      when had is null and n >= 3000 then 'limit'
      when skied - coalesce(had, 0) + len > 60 * (extract(epoch from now() - (p_day::timestamp at time zone 'America/New_York')) + 120)
        and not exists (select 1 from run_stats where user_id = p_user and day = p_day and hash = r->>'hash') then 'time'
    end;
    if why is not null then
      refused := refused || jsonb_build_object('id', rid, 'why', why);
      continue;
    end if;

    if exists (select 1 from run_stats where user_id = p_user and day = p_day and hash = r->>'hash' and run_id <> rid) then
      -- Counted already (a best is sent by itself too). What was sent of it while it was going on goes.
      delete from run_stats where user_id = p_user and run_id = rid and day = p_day;
      if found then
        skied := skied - had;
        n := n - 1;
      end if;
    else
      insert into run_stats as s (user_id, run_id, day, track, finished, shortcuts, longest_air, total_air, top_speed, crashes, falls, respawns, braked, ticks, hash,
        early_crash, ice_m, powder_m, backwards, time)
      values (p_user, rid, p_day, p_track, t is not null, (st->>'shortcuts')::int, (st->>'longestAir')::real, (st->>'totalAir')::real,
        (st->>'topSpeed')::real, (st->>'crashes')::int, (st->>'falls')::int, (st->>'respawns')::int, (st->>'braked')::boolean, len, r->>'hash',
        coalesce((st->>'earlyCrash')::boolean, false), coalesce((st->>'iceDist')::real, 0), coalesce((st->>'powderDist')::real, 0), coalesce((st->>'backwards')::boolean, false), t)
      on conflict (user_id, run_id) do update set
        finished = excluded.finished, shortcuts = excluded.shortcuts, longest_air = excluded.longest_air, total_air = excluded.total_air,
        top_speed = excluded.top_speed, crashes = excluded.crashes, falls = excluded.falls, respawns = excluded.respawns,
        braked = excluded.braked, ticks = excluded.ticks, hash = excluded.hash, updated_at = now(),
        early_crash = excluded.early_crash, ice_m = excluded.ice_m, powder_m = excluded.powder_m, backwards = excluded.backwards, time = excluded.time
        where s.day = excluded.day and s.track = excluded.track and excluded.ticks >= s.ticks; -- the same run, further on
      if found then
        skied := skied - coalesce(had, 0) + len;
        if had is null then n := n + 1; end if;
      end if;
    end if;

    if t is not null and p_board then
      insert into runs (user_id, day, track, time, ticks, inputs, loadout, extra, device)
        values (p_user, p_day, p_track, t, len, r->'inputs', own_loadout(p_user, p_loadout), (r->>'extra')::real,
          case when r->>'device' in ('pc', 'mobile') then r->>'device' end)
        on conflict (user_id, day, track) do update
          set time = excluded.time, ticks = excluded.ticks, inputs = excluded.inputs, loadout = excluded.loadout, extra = excluded.extra, device = excluded.device, achieved_at = now()
          where excluded.time < runs.time;
      best := least(best, t);
    end if;
  end loop;

  if best is not null then paid := run_rewards(p_user, p_day, p_track, best); end if; -- before reading the balance, so it includes them
  return (standing_of(p_user, p_day, p_track)::jsonb
    || jsonb_build_object('rewards', paid, 'coins', (select coins from profiles where id = p_user), 'refused', refused))::json;
end
$$;
-- The old ways in, which believed whatever time and stats the game sent.
drop function if exists public.submit_run(date, text, double precision, int, jsonb);
drop function if exists public.submit_run(date, text, double precision, int, jsonb, jsonb);
drop function if exists public.submit_run(date, text, double precision, int, jsonb, jsonb, jsonb);
drop function if exists public.log_run(text, date, text, jsonb);
drop function if exists public.run_rewards(uuid, date, text, double precision, jsonb);

-- Bought the supporter pack (and kept it)?
create or replace function public.is_supporter(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from purchases where user_id = uid and status = 'paid')
$$;

-- How many past days anyone can ski for the leaderboard; older ones need the supporter pack.
-- Keep in step with PAST.freeDays in src/config.ts.
create or replace function public.free_past_days() returns int language sql immutable as $$ select 7 $$;
-- Can this player post a run on this closed day?
create or replace function public.past_open(uid uuid, p_day date) returns boolean
language sql stable security definer set search_path = public as $$
  select p_day < today_et() and (p_day >= today_et() - free_past_days() or is_supporter(uid))
$$;
-- A past mountain's rewards: the first finish and each medal its time reaches, at half (rounded up),
-- once per day and reason (whether earned on the day or since). See post_past_runs.
create or replace function public.past_rewards(uid uuid, p_day date, p_track text, p_time double precision)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  res jsonb := '[]';
  m day_medals%rowtype;
  got int;
  tier text;
  lim double precision;
begin
  select * into m from day_medals where day = p_day and track = p_track;
  got := give_coins(uid, p_day, 'first', (coin_amount('first') + 1) / 2);
  if got > 0 then res := res || jsonb_build_object('reason', 'first', 'amount', got, 'past', true); end if;
  if m.day is not null then
    foreach tier in array array['bronze', 'silver', 'gold'] loop
      lim := case tier when 'bronze' then m.bronze when 'silver' then m.silver else m.gold end;
      if p_time <= lim then
        got := give_coins(uid, p_day, tier, (coin_amount(tier) + 1) / 2);
        if got > 0 then res := res || jsonb_build_object('reason', tier, 'amount', got, 'past', true); end if;
      end if;
    end loop;
  end if;
  return res;
end
$$;
-- Runs on a past mountain (post_runs sends them here): the best finished one goes on the All time board
-- (archive_runs). Their stats count for titles and today's quests (run_stats, past). Every past mountain
-- pays half for the first finish and each medal, once per day (shared with that day's own rewards: coin_log
-- is one per day and reason), older ones too (user, 2026-12-21: coins only buy cosmetics, so supporters
-- earning more is fine). No streak, podium or top-10. Refused: bad (under 5 s or over 15 min), copied
-- (someone has exactly this time), limit (3,000 runs a day).
-- {error: 'locked'} when the day is older than free_past_days() and the player isn't a supporter.
create or replace function public.post_past_runs(p_user uuid, p_day date, p_track text, p_runs jsonb, p_board boolean, p_loadout jsonb default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  st jsonb;
  rid text;
  t double precision;
  best double precision;
  len int;
  why text;
  refused jsonb := '[]';
  paid jsonb := '[]';
  today date := today_et();
  n int;
begin
  if not exists (select 1 from day_medals where day = p_day and track = p_track) then return json_build_object('error', 'track'); end if;
  if not past_open(p_user, p_day) then return json_build_object('error', 'locked'); end if;
  select count(*) into n from run_stats where user_id = p_user and past and played_on = today;
  for r in select * from jsonb_array_elements(p_runs) loop
    rid := left(r->>'id', 40);
    st := r->'stats';
    t := (r->>'time')::double precision;
    len := (r->>'ticks')::int;
    why := case
      when t is not null and (t < 5 or t > 900) then 'bad'
      when t is not null and (exists (select 1 from runs where day = p_day and track = p_track and time = t and user_id <> p_user)
        or exists (select 1 from archive_runs where day = p_day and track = p_track and time = t and user_id <> p_user)) then 'copied'
      when n >= 3000 and not exists (select 1 from run_stats where user_id = p_user and run_id = rid) then 'limit'
    end;
    if why is not null then
      refused := refused || jsonb_build_object('id', rid, 'why', why);
      continue;
    end if;
    -- Its stats (as in post_runs; the same run sent again further on replaces itself; a best sent by itself too counts once).
    if st is not null and not exists (select 1 from run_stats where user_id = p_user and day = p_day and hash = r->>'hash' and run_id <> rid) then
      insert into run_stats as s (user_id, run_id, day, track, finished, shortcuts, longest_air, total_air, top_speed, crashes, falls, respawns, braked, ticks, hash,
        early_crash, ice_m, powder_m, backwards, time, past, played_on)
      values (p_user, rid, p_day, p_track, t is not null, (st->>'shortcuts')::int, (st->>'longestAir')::real, (st->>'totalAir')::real,
        (st->>'topSpeed')::real, (st->>'crashes')::int, (st->>'falls')::int, (st->>'respawns')::int, (st->>'braked')::boolean, len, r->>'hash',
        coalesce((st->>'earlyCrash')::boolean, false), coalesce((st->>'iceDist')::real, 0), coalesce((st->>'powderDist')::real, 0), coalesce((st->>'backwards')::boolean, false), t, true, today)
      on conflict (user_id, run_id) do update set
        finished = excluded.finished, shortcuts = excluded.shortcuts, longest_air = excluded.longest_air, total_air = excluded.total_air,
        top_speed = excluded.top_speed, crashes = excluded.crashes, falls = excluded.falls, respawns = excluded.respawns,
        braked = excluded.braked, ticks = excluded.ticks, hash = excluded.hash, updated_at = now(),
        early_crash = excluded.early_crash, ice_m = excluded.ice_m, powder_m = excluded.powder_m, backwards = excluded.backwards, time = excluded.time
        where s.day = excluded.day and s.track = excluded.track and excluded.ticks >= s.ticks;
      if found then n := n + 1; end if;
    end if;
    if t is not null and p_board then
      best := least(best, t);
      insert into archive_runs (user_id, day, track, time, ticks, inputs, loadout, device)
        values (p_user, p_day, p_track, t, (r->>'ticks')::int, r->'inputs', own_loadout(p_user, p_loadout),
          case when r->>'device' in ('pc', 'mobile') then r->>'device' end)
        on conflict (user_id, day, track) do update
          set time = excluded.time, ticks = excluded.ticks, inputs = excluded.inputs, loadout = excluded.loadout, device = excluded.device, achieved_at = now()
          where excluded.time < archive_runs.time;
    end if;
  end loop;
  if best is not null then paid := past_rewards(p_user, p_day, p_track, best); end if;
  return (standing_of(p_user, p_day, p_track, true)::jsonb
    || jsonb_build_object('rewards', paid, 'coins', (select coins from profiles where id = p_user), 'refused', refused))::json;
end
$$;
-- Your best time on each day (that day or since), for the calendar: {"2026-12-12": 48.31, …}.
create or replace function public.my_days() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_object_agg(day, time), '{}'::json) from (
    select day, min(time) as time from (
      select day, time from runs where user_id = auth.uid()
      union all
      select day, time from archive_runs where user_id = auth.uid()
    ) x group by day
  ) d
$$;


-- How much someone has skied one mountain (on its day and after): every attempt, restarts too, and the time on the
-- slope. Public: on every row of the board.
create or replace function public.effort_of(uid uuid, p_day date, p_track text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('attempts', count(*), 'seconds', coalesce(sum(ticks), 0) / 60)
  from run_stats where user_id = uid and day = p_day and track = p_track
$$;
-- Yours.
create or replace function public.my_effort(p_day date, p_track text) returns json
language sql stable security definer set search_path = public as $$
  select effort_of(auth.uid(), p_day, p_track)
$$;

-- One page of a day's leaderboard (p_limit rows from rank p_offset + 1, at most 200), plus your own standing.
-- p_all: the day's board plus later runs on a past mountain (see day_best); 'late' marks those.
drop function if exists public.board(date, text, int); -- before paging (p_offset), only the top 100
drop function if exists public.board(date, text, int, int); -- before p_all
-- watch: you may watch and race this run (can_watch). friend: they're your friend. private: nobody may until the day is over.
create or replace function public.board(p_day date, p_track text, p_limit int default 100, p_offset int default 0, p_all boolean default false) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'rows', coalesce((
      select json_agg(json_build_object('rank', r, 'name', name, 'country', country, 'title', title, 'supporter', is_supporter(user_id), 'time', time, 'me', me, 'device', device, 'late', late,
        'watch', can_watch(auth.uid(), user_id, p_day), 'friend', are_friends(auth.uid(), user_id), 'private', replays = 'private', 'effort', effort_of(user_id, p_day, p_track)) order by r)
      from (
        select row_number() over (order by ru.time, ru.achieved_at) as r, p.name, p.country, p.title, p.replays, ru.time, ru.user_id, ru.user_id = auth.uid() as me, ru.device,
          p_all and exists (select 1 from archive_runs a where a.user_id = ru.user_id and a.day = p_day and a.track = p_track and a.achieved_at = ru.achieved_at) as late
        from day_best(p_day, p_track, p_all) ru join profiles p on p.id = ru.user_id
        order by ru.time, ru.achieved_at
        limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)
      ) top
    ), '[]'::json),
    'me', standing(p_day, p_track, p_all)
  )
$$;

-- The same board with only you and your friends on it (their ranks among everyone).
create or replace function public.friends_board(p_day date, p_track text, p_all boolean default false) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'rows', coalesce((
      select json_agg(json_build_object('rank', r, 'name', p.name, 'country', p.country, 'title', p.title, 'supporter', is_supporter(b.user_id), 'time', b.time, 'me', b.user_id = auth.uid(), 'device', b.device,
        'late', p_all and exists (select 1 from archive_runs a where a.user_id = b.user_id and a.day = p_day and a.track = p_track and a.achieved_at = b.achieved_at),
        'watch', can_watch(auth.uid(), b.user_id, p_day), 'friend', b.user_id <> auth.uid(), 'private', p.replays = 'private', 'effort', effort_of(b.user_id, p_day, p_track)) order by r)
      from (select row_number() over (order by x.time, x.achieved_at) as r, x.* from day_best(p_day, p_track, p_all) x) b
      join profiles p on p.id = b.user_id
      where b.user_id = auth.uid() or b.user_id in (
        select case when asker = auth.uid() then friend else asker end from friends where accepted_at is not null and auth.uid() in (asker, friend))
    ), '[]'::json),
    'me', standing(p_day, p_track, p_all)
  )
$$;

-- The day's fastest run with its inputs, so players can race its ghost ("Race #1's ghost"). p_all: of all time.
drop function if exists public.top_run(date, text); -- before p_all
create or replace function public.top_run(p_day date, p_track text, p_all boolean default false) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('name', p.name, 'title', p.title, 'supporter', is_supporter(ru.user_id), 'time', ru.time, 'inputs', ru.inputs, 'loadout', ru.loadout)
  from (select * from day_best(p_day, p_track, p_all) order by time, achieved_at limit 1) ru join profiles p on p.id = ru.user_id
  where can_watch(auth.uid(), ru.user_id, p_day)
$$;

-- The next skier up from a time (default null = no time yet: the last one on the board): the slowest
-- run that's faster than it, never your own. {run: null} when nobody is ahead. p_all: of all time.
-- Until the day is over this is the only ghost you get of someone whose runs you may not watch, so it can't be used to
-- pick any run: never past the one ahead of your own time on the board, and with no time there (no name yet:
-- the game's word for it) never one of the top 10.
drop function if exists public.next_run(date, text, double precision); -- before p_all
create or replace function public.next_run(p_day date, p_track text, p_time double precision default null, p_all boolean default false) returns json
language sql stable security definer set search_path = public as $$
  with b as (select * from day_best(p_day, p_track, p_all)),
  -- (greatest() skips nulls: with nothing posted it's p_time)
  t as (select case when p_day < closed_day() or p_time is null then p_time else greatest(p_time, (select time from b where user_id = auth.uid())) end as ahead,
    p_day >= closed_day() and p_time is not null and not exists (select 1 from b where user_id = auth.uid()) as unproven)
  select json_build_object('run', (
    select json_build_object('name', p.name, 'title', p.title, 'supporter', is_supporter(ru.user_id), 'time', ru.time, 'inputs', ru.inputs, 'loadout', ru.loadout,
      'rank', (select count(*) + 1 from b f
        where f.user_id is distinct from auth.uid() and (f.time, f.achieved_at) < (ru.time, ru.achieved_at)))
    from b ru join profiles p on p.id = ru.user_id cross join t
    where ru.user_id is distinct from auth.uid()
      and (t.ahead is null or ru.time < t.ahead)
      and (not t.unproven or (select count(*) from b f where (f.time, f.achieved_at) < (ru.time, ru.achieved_at)) >= 10)
    order by ru.time desc, ru.achieved_at desc
    limit 1
  ))
$$;

-- One skier's run on a day's leaderboard with its inputs, to watch it (default null = your own).
-- {run: null} when they have none. p_all: their best of all time. Until the day is over only runs you may
-- watch (can_watch); others come back as {run: null, locked: {name, rank, time, private}}.
drop function if exists public.watch_run(date, text, text); -- before p_all
create or replace function public.watch_run(p_day date, p_track text, p_name text default null, p_all boolean default false) returns json
language sql stable security definer set search_path = public as $$
  with b as (select * from day_best(p_day, p_track, p_all)),
  r as (
    select ru.*, p.name, p.title, p.replays, can_watch(auth.uid(), ru.user_id, p_day) as ok,
      (select count(*) + 1 from b f where (f.time, f.achieved_at) < (ru.time, ru.achieved_at)) as rank
    from b ru join profiles p on p.id = ru.user_id
    where case when p_name is null then ru.user_id = auth.uid() else lower(p.name) = lower(p_name) end
    limit 1
  )
  select json_build_object(
    'run', (select json_build_object('name', name, 'title', title, 'supporter', is_supporter(user_id), 'time', time, 'inputs', inputs, 'loadout', loadout, 'rank', rank) from r where ok),
    'locked', (select json_build_object('name', name, 'rank', rank, 'time', time, 'private', replays = 'private') from r where not ok))
$$;

-- The code for your own "Race me" link today (null: no name yet).
create or replace function public.share_code() returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  c text;
begin
  if uid is null or not exists (select 1 from profiles where id = uid) then return null; end if;
  insert into share_codes (user_id, day, code) values (uid, today_et(), substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) on conflict do nothing;
  select code into c from share_codes where user_id = uid and day = today_et();
  return c;
end
$$;
-- The run behind someone's "Race me" link, if the code is theirs for that day. Same answer as watch_run.
create or replace function public.shared_run(p_day date, p_track text, p_name text, p_code text) returns json
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from share_codes c join profiles p on p.id = c.user_id where lower(p.name) = lower(p_name) and c.day = p_day and c.code = p_code)
    then (with b as (select * from day_best(p_day, p_track, false))
      select json_build_object('run', (
        select json_build_object('name', p.name, 'title', p.title, 'supporter', is_supporter(ru.user_id), 'time', ru.time, 'inputs', ru.inputs, 'loadout', ru.loadout,
          'rank', (select count(*) + 1 from b f where (f.time, f.achieved_at) < (ru.time, ru.achieved_at)))
        from b ru join profiles p on p.id = ru.user_id where lower(p.name) = lower(p_name))))
    else watch_run(p_day, p_track, p_name, false) end
$$;

-- A page of a day's runs with their inputs, fastest first (the day's own results), for the overlay video
-- (src/replay/runs.ts): everyone at once, in pages of up to 250, instead of a watch_run per player
-- (2026-12-21: 750 players). Only days that are over: until then a run may not be for everyone (can_watch).
create or replace function public.day_runs(p_day date, p_track text, p_offset int default 0, p_limit int default 250) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('name', x.name, 'title', x.title, 'time', x.time, 'inputs', x.inputs, 'loadout', x.loadout) order by x.time, x.achieved_at), '[]'::json)
  from (
    select p.name, p.title, ru.time, ru.inputs, ru.loadout, ru.achieved_at
    from runs ru join profiles p on p.id = ru.user_id
    where ru.day = p_day and ru.track = p_track and p_day < closed_day()
    order by ru.time, ru.achieved_at
    offset greatest(0, p_offset) limit least(greatest(p_limit, 1), 250)
  ) x
$$;
revoke execute on function public.day_runs(date, text, int, int) from public, anon;
grant execute on function public.day_runs(date, text, int, int) to authenticated;

-- Case price. (Until 2027-01-01 every 10th case without an epic guaranteed one.)
-- supabase/shop.sql replaces these with the values from config.ts.
create or replace function public.case_price() returns int language sql immutable as $$ select 150 $$;
create or replace function public.finish_chance() returns double precision language sql immutable as $$ select 0.1::double precision $$;

-- Epic globes (2027-01-01): what one costs (shop.sql has the real price, from config.ts).
create or replace function public.epic_price() returns int language sql immutable as $$ select 1500 $$;

-- Open a case: pays case_price(), rolls a rarity by case_odds,
-- then an item of that rarity, then sometimes a finish for it (finish_chance()). A finish you don't
-- have on that item is new even if you have the item. A duplicate refunds coins. Returns
-- {ok, item, rarity, finish, had, duplicate, refund, coins} (had: you already had the item) or {ok: false, error: 'coins' | 'name' | 'empty'}.
-- p_epic: an Epic globe. Only epics and legendaries, one you don't have while there are any.
-- (Older versions of the game call it without p_epic, and read pity: always 0.)
drop function if exists public.open_case();
create or replace function public.open_case(p_epic boolean default false) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  bal int;
  epic boolean := coalesce(p_epic, false);
  cost int := case when epic then epic_price() else case_price() end;
  free int;
  epics int;
  tier text;
  pick text;
  can_finish boolean;
  fin text;
  had boolean;
  dup boolean;
  back int := 0;
  logid bigint;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select coins, free_globes, epic_globes into bal, free, epics from profiles where id = uid for update; -- one case at a time per player
  if not found then return json_build_object('ok', false, 'error', 'name', 'coins', null); end if;
  if (case when epic then epics else free end) > 0 then cost := 0; end if; -- a free one goes first
  if bal < cost then return json_build_object('ok', false, 'error', 'coins', 'coins', bal); end if;

  -- Rarity: weighted among rarities that have items.
  with t as (
    select o.rarity, o.weight from case_odds o
    where o.weight > 0 and exists (select 1 from case_items c where c.rarity = o.rarity)
      and (not epic or o.rarity in ('epic', 'legendary'))
  ), c as (
    select rarity, sum(weight) over (order by weight desc, rarity) as upto, sum(weight) over () as total from t
  ), r as (select random() * max(total) as x from c)
  select c.rarity into tier from c, r where c.upto > r.x order by c.upto limit 1;
  if tier is null then return json_build_object('ok', false, 'error', 'empty', 'coins', bal); end if;
  select item, takes_finish into pick, can_finish from case_items c where rarity = tier
    order by (epic and exists (select 1 from owned_items o where o.user_id = uid and o.item = c.item)), random() limit 1;
  if can_finish and random() < finish_chance() then
    select id into fin from finishes order by random() limit 1;
  end if;

  had := exists (select 1 from owned_items where user_id = uid and item = pick);
  dup := had and (fin is null or exists (select 1 from owned_finishes where user_id = uid and item = pick and finish = fin));
  if dup then
    select refund into back from case_odds where rarity = tier;
  else
    if not had then insert into owned_items (user_id, item, how) values (uid, pick, 'case'); end if;
    if fin is not null then insert into owned_finishes (user_id, item, finish) values (uid, pick, fin); end if;
  end if;
  update profiles set coins = coins - cost + coalesce(back, 0),
    free_globes = case when epic then free_globes else greatest(free_globes - 1, 0) end,
    epic_globes = case when epic then greatest(epic_globes - 1, 0) else epic_globes end
    where id = uid returning coins, free_globes, epic_globes into bal, free, epics;
  insert into case_log (user_id, item, rarity, duplicate, finish) values (uid, pick, tier, dup, fin) returning id into logid;
  insert into coin_log (user_id, day, reason, amount) values (uid, today_et(), 'case ' || logid, coalesce(back, 0) - cost);
  return json_build_object('ok', true, 'item', pick, 'rarity', tier, 'finish', fin, 'had', had, 'duplicate', dup, 'refund', coalesce(back, 0), 'coins', bal, 'pity', 0, 'free', free, 'epic', epics);
end
$$;

-- The bunny hill's reward, once per player: the Snow Bunny title (worn right away if they show none)
-- and a free globe. The game says they finished it; nothing is raced there, so that's trusted.
-- {ok, fresh (just given), free (globes waiting)} or {ok: false, error: 'name'}.
create or replace function public.claim_bunny() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  given boolean;
  free int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  update profiles set bunny_at = now(), free_globes = free_globes + 1,
    title = coalesce(title, (select id from titles where id = 'snow_bunny'))
    where id = uid and bunny_at is null;
  given := found;
  select free_globes into free from profiles where id = uid;
  if not found then return json_build_object('ok', false, 'error', 'name'); end if;
  return json_build_object('ok', true, 'fresh', given, 'free', free);
end
$$;

-- The Wildlife Menace title (skiing at 10 animals). The animals are only drawn, so the run checker can't see them:
-- the game's count is trusted. Once per player. {ok: false}: no name yet.
create or replace function public.claim_wildlife_menace() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where id = uid) then return json_build_object('ok', false); end if;
  insert into title_gifts (user_id, title, why) values (uid, 'wildlife_menace', 'animals') on conflict do nothing;
  return json_build_object('ok', true);
end
$$;
revoke execute on function public.claim_wildlife_menace() from public, anon;
grant execute on function public.claim_wildlife_menace() to authenticated;

-- --- The supporter pack. These four are for the payment function only (not callable from the browser).
-- supabase/shop.sql replaces the price with the one in config.ts.
create or replace function public.pack_price() returns json language sql immutable as $$ select '{"price": 499, "currency": "usd"}'::json $$;

-- Someone wants to buy: {state: 'ok' | 'name' (no skier yet) | 'owned', price, currency}.
create or replace function public.pay_start(p_user uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'state', case when not exists (select 1 from profiles where id = p_user) then 'name' when is_supporter(p_user) then 'owned' else 'ok' end,
    'price', (pack_price()->>'price')::int, 'currency', pack_price()->>'currency')
$$;

-- A payment came in: give the pack. Returns 'ok', 'again' (this one was counted before), 'duplicate'
-- (they had the pack already: refund it) or 'nobody' (no such skier any more: refund it).
create or replace function public.pay_done(p_session text, p_user uuid, p_payment text, p_amount int, p_currency text, p_test boolean) returns json
language plpgsql security definer set search_path = public as $$
declare
  was text;
begin
  perform 1 from profiles where id = p_user for update; -- one at a time per player
  if not found then
    insert into purchases (session, user_id, payment, amount, currency, test, status)
      values (p_session, null, p_payment, p_amount, p_currency, p_test, 'duplicate') on conflict (session) do nothing;
    return to_json('nobody'::text);
  end if;
  select status into was from purchases where session = p_session;
  if found then return to_json(case when was = 'duplicate' then was else 'again' end); end if; -- (a refund that failed is tried again)
  if is_supporter(p_user) then
    insert into purchases (session, user_id, payment, amount, currency, test, status)
      values (p_session, p_user, p_payment, p_amount, p_currency, p_test, 'duplicate');
    return to_json('duplicate'::text);
  end if;
  insert into purchases (session, user_id, payment, amount, currency, test, status)
    values (p_session, p_user, p_payment, p_amount, p_currency, p_test, 'paid');
  insert into owned_items (user_id, item, how) select p_user, item, 'pack' from pack_items on conflict do nothing;
  return to_json('ok'::text);
end
$$;

-- The money went back (refund, or a lost dispute): so does the pack. 'ok', 'duplicate' (the second of
-- two payments: nothing to take) or 'unknown'.
create or replace function public.pay_undone(p_payment text) returns json
language plpgsql security definer set search_path = public as $$
declare
  r purchases%rowtype;
begin
  select * into r from purchases where payment = p_payment for update;
  if not found then return to_json('unknown'::text); end if;
  if r.status = 'duplicate' then return to_json(r.status); end if;
  update purchases set status = 'refunded', updated_at = now() where payment = p_payment;
  if not is_supporter(r.user_id) then delete from owned_items where user_id = r.user_id and how = 'pack'; end if;
  return to_json('ok'::text);
end
$$;

drop function if exists public.case_pity();

-- What you own from cases (starter items aren't listed: everyone has them), and your free globes.
create or replace function public.my_shop() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'items', coalesce((select json_agg(item order by item) from owned_items where user_id = auth.uid()), '[]'::json),
    'finishes', coalesce((select json_agg(item || ':' || finish order by item, finish) from owned_finishes where user_id = auth.uid()), '[]'::json),
    'pity', 0, -- (for older versions of the game)
    'free', (select free_globes from profiles where id = auth.uid()),
    'epic', (select epic_globes from profiles where id = auth.uid()),
    'emotes', coalesce((select json_agg(emote order by emote) from owned_emotes where user_id = auth.uid()), '[]'::json),
    'emote', (select emote from profiles where id = auth.uid()),
    'supporter', is_supporter(auth.uid()))
$$;

-- Buy an emote with coins, and do it from now on. {ok, coins} or {ok: false, error: 'name' | 'gone' | 'owned' | 'coins', coins}.
create or replace function public.buy_emote(p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  bal int;
  cost int;
begin
  select coins into bal from profiles where id = uid for update; -- one purchase at a time per player
  if not found then return json_build_object('ok', false, 'error', 'name', 'coins', null); end if;
  select price into cost from emotes where id = p_id;
  if not found then return json_build_object('ok', false, 'error', 'gone', 'coins', bal); end if;
  if cost = 0 or exists (select 1 from owned_emotes where user_id = uid and emote = p_id) then return json_build_object('ok', false, 'error', 'owned', 'coins', bal); end if;
  if bal < cost then return json_build_object('ok', false, 'error', 'coins', 'coins', bal); end if;
  insert into owned_emotes (user_id, emote, paid) values (uid, p_id, cost);
  update profiles set coins = coins - cost, emote = p_id where id = uid returning coins into bal;
  insert into coin_log (user_id, day, reason, amount) values (uid, today_et(), 'emote ' || p_id, -cost);
  return json_build_object('ok', true, 'coins', bal);
end
$$;
-- Pick the emote you do: one you own, a free one, or 'none'. False: not yours, or no name yet.
create or replace function public.set_emote(p_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_id is null or (p_id <> 'none' and not exists (select 1 from emotes where id = p_id and price = 0)
    and not exists (select 1 from owned_emotes where user_id = auth.uid() and emote = p_id)) then return false; end if;
  update profiles set emote = p_id where id = auth.uid();
  return found;
end
$$;

-- What's kept of a match for the daily email and the titles (live_note writes it once it's over; the match itself goes after a day).
create table if not exists public.live_log (
  id bigint generated always as identity primary key,
  room text not null,
  day date not null,                -- the game day it started
  at timestamptz not null,          -- when it started
  quick boolean not null,
  map text not null,
  people int not null,
  bots int not null,
  rounds int not null,              -- played
  seconds int,                      -- null: everyone was gone before it ended
  messages int not null default 0   -- only how many
);
create index if not exists live_log_day on public.live_log (day);
create table if not exists public.live_log_players (
  match bigint not null references public.live_log(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  place int,
  gone text,                        -- left: pressed Leave; lost: not heard from any more
  tries int not null,
  finished int not null,
  top double precision,
  coins int not null,
  piece text,
  party boolean not null,
  primary key (match, user_id)
);
alter table public.live_log_players add column if not exists filled int; -- joined while it was running (live_late), in this round; null: there from the start
alter table public.live_log_players add column if not exists played int; -- rounds they were in (null: from before 2026-12-31)
create index if not exists live_log_players_user on public.live_log_players (user_id);
alter table public.live_log enable row level security;
alter table public.live_log_players enable row level security;
revoke all on public.live_log, public.live_log_players from anon, authenticated;

-- What a player has done, for titles: days skied, longest daily streak, gold medals (days where the
-- best run beat that day's gold), top 10% finishes and podiums and wins (closed days, from the coin
-- rewards), epics from cases, and skins owned from cases.
create or replace function public.title_stats(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select distinct day from runs where user_id = uid),
  g as (select day - (row_number() over (order by day))::int as grp from d),
  s as (select count(*) as len from g group by grp),
  -- your gold medals (one per day and mountain)
  gold as (select r.day from runs r join day_medals m on m.day = r.day and m.track = r.track where r.user_id = uid and r.time <= m.gold),
  -- where you finished on each closed day you skied, with the times just ahead and behind
  placed as (
    select x.* from (
      select r.user_id, r.day, r.time, r.device, r.achieved_at, row_number() over w as rk, count(*) over (partition by r.day, r.track) as n,
        lag(r.time) over w as ahead, lead(r.time) over w as behind
      from runs r
      where r.day < closed_day() and exists (select 1 from runs m where m.user_id = uid and m.day = r.day and m.track = r.track)
      window w as (partition by r.day, r.track order by r.time, r.achieved_at)) x
    where x.user_id = uid),
  wins as (select day, day - (row_number() over (order by day))::int as grp from coin_log where user_id = uid and reason = 'podium1')
  select jsonb_build_object(
    'bunny', (select count(*) from profiles where id = uid and bunny_at is not null),
    'days', (select count(*) from d),
    'streak', coalesce((select max(len) from s), 0),
    'golds', (select count(*) from gold),
    'chaosgold', (select count(*) from gold where extract(isodow from day) = 7),   -- Sunday: chaos day
    'expertgold', (select count(*) from gold where extract(isodow from day) = 6),  -- Saturday: the expert run
    'goldenweek', (select count(*) from (select date_trunc('week', day) from gold group by 1 having count(distinct day) = 7) w),
    'top10', (select count(*) from coin_log where user_id = uid and (reason like 'podium_' or reason = 'top10')),
    'podiums', (select count(*) from coin_log where user_id = uid and reason like 'podium_'),
    'wins', (select count(*) from coin_log where user_id = uid and reason = 'podium1'),
    'backtoback', coalesce((select max(c) from (select count(*) as c from wins group by grp) b), 0),
    'epics', (select count(*) from case_log where user_id = uid and rarity in ('epic', 'legendary')),
    'skins', (select count(*) from owned_items o join case_items c using (item) where o.user_id = uid))
  || (select jsonb_build_object(
    'top50', count(*) filter (where n >= 4 and rk <= ceil(n * 0.5)),
    'top25', count(*) filter (where n >= 8 and rk <= ceil(n * 0.25)),
    'last', count(*) filter (where n >= 10 and rk = n),                 -- secret title: Scenic Route
    'middle', count(*) filter (where n >= 11 and rk * 2 - 1 = n and day >= date '2027-01-01'), -- secret: Average Joe
    'seconds', count(*) filter (where n >= 5 and rk = 2),
    'photo', count(*) filter (where n >= 5 and rk = 2 and time - ahead < 0.1),
    'runaway', count(*) filter (where n >= 5 and rk = 1 and behind - time > 0.5),
    'phonepodium', count(*) filter (where n >= 5 and rk <= 3 and device = 'mobile'),
    'buzzer', count(*) filter (where achieved_at >= ((day + 1)::timestamp at time zone 'America/New_York') - interval '1 hour'))
    from placed)
  || (select jsonb_build_object(
    'runs', count(*) filter (where finished),
    'clean', count(*) filter (where finished and crashes = 0 and falls = 0 and respawns = 0),
    'nobrake', count(*) filter (where finished and not braked),
    'air', coalesce(floor(max(longest_air) * 10 + 0.001), 0)::int,       -- tenths of a second
    'airtotal', coalesce(floor(sum(total_air)), 0)::int,
    'speed', coalesce(floor(max(top_speed) * 3.6), 0)::int,             -- km/h
    'crashes', coalesce(sum(crashes), 0),
    'falls', coalesce(sum(falls), 0),
    'restarts', count(*) filter (where not finished),                   -- runs left before the finish
    'snowangel', count(*) filter (where early_crash),
    'ice', coalesce(floor(sum(ice_m)), 0)::int,                         -- metres
    'powder', coalesce(floor(sum(powder_m)), 0)::int,
    'early', count(distinct day) filter (where coalesce(created_at, updated_at) < (day::timestamp at time zone 'America/New_York') + interval '1 hour'))
    from run_stats where user_id = uid)
  || (select jsonb_build_object(
    'backwards', count(*) filter (where f.backwards and f.crashes + f.falls + f.respawns = 0 and f.time <= m.bronze),
    'backgold', count(*) filter (where f.backwards and f.crashes + f.falls + f.respawns = 0 and f.time <= m.gold),
    'crashgold', count(*) filter (where f.crashes > 0 and f.time <= m.gold),
    'soclose', count(*) filter (where f.time > m.gold and f.time < m.gold + 0.1),
    'mostcrashes', coalesce(max(f.crashes), 0),
    'tourist', count(distinct f.day) filter (where f.past))
    from run_stats f join day_medals m on m.day = f.day and m.track = f.track where f.user_id = uid and f.finished)
  || jsonb_build_object( -- secret ones. Times as the game shows them: 3 decimals. Only what happens after they came out (2027-01-01
    -- 20:20 Phoenix time) counts, so 60 players didn't get one at once (user: quietly)
    'sevens', (select count(*) from run_stats where user_id = uid and finished and created_at > timestamptz '2027-01-01 20:20-07' and time > 0 and round(time::numeric, 3) % 1 = 0.777),
    'sametime', (select count(*) from (select 1 from run_stats where user_id = uid and finished and time > 0
      group by track, round(time::numeric, 3) having count(distinct hash) > 1 and max(created_at) > timestamptz '2027-01-01 20:20-07') x),
    'sameskin', coalesce((select max(c) from (select count(*) as c from case_log where user_id = uid group by item having max(opened_at) > timestamptz '2027-01-01 20:20-07') x), 0))
  || jsonb_build_object(
    'hours', (select coalesce(sum(ticks), 0) / 216000 from run_stats where user_id = uid),
    'dayruns', coalesce((select max(c) from (select count(*) as c from run_stats where user_id = uid and not past group by day) x), 0))
  || jsonb_build_object(
    'firsttry', (select count(*) from (
      select distinct on (f.day, f.track) f.day, f.track, f.time from run_stats f
      where f.user_id = uid and f.finished order by f.day, f.track, coalesce(f.created_at, f.updated_at)) ft
      join day_medals m on m.day = ft.day and m.track = ft.track where ft.time <= m.gold),
    'shortcuts', (select count(*) from (
    select distinct r.track, b.i from run_stats r cross join generate_series(0, 15) b(i)
    where r.user_id = uid and r.shortcuts & (1 << b.i) <> 0) f))
  || jsonb_build_object(
    -- Past mountains whose winning time you beat afterwards (on its All time board), within the free days
    -- (so everyone has the same chance, supporter or not; 2026-12-21).
    'pastrecord', (select count(*) from archive_runs a
      where a.user_id = uid and (a.achieved_at at time zone 'America/New_York')::date <= a.day + free_past_days()
        and a.time < (select min(r.time) from runs r where r.day = a.day and r.track = a.track)))
  || (
    -- Live matches (2026-12-30): public ones only, so friends can't take turns winning. Leaving before you're out isn't playing.
    with m as (
      select l.at, x.match, x.place, x.party, x.gone is null as stayed, x.gone is null and x.place = 1 as won,
        -- everyone placed below you had left: you were the first one knocked out
        x.gone is null and x.place > 1 and l.people + l.bots - x.place = (select count(*) from live_log_players o where o.match = x.match and o.gone is not null and o.place > x.place) as first_out
      from live_log_players x join live_log l on l.id = x.match where x.user_id = uid and l.quick),
    k as (select won, row_number() over (order by at, match) - row_number() over (partition by won order by at, match) as grp from m)
    select jsonb_build_object(
      'live', count(*) filter (where stayed),
      'livewins', count(*) filter (where won),
      'liveseconds', count(*) filter (where stayed and place = 2),
      'livefirstout', count(*) filter (where first_out),
      'livepartywins', count(*) filter (where won and party),
      'livestreak', coalesce((select max(c) from (select count(*) as c from k where won group by grp) s), 0),
      'liveset', (select count(*) from live_items join owned_items using (item) where user_id = uid))
    from m)
  || coalesce((select jsonb_object_agg(g.title, 1) from title_gifts g where g.user_id = uid), '{}'::jsonb)
$$;

-- Shortcuts you've found, as 'track:index', so the game can tell a new one mid-run.
create or replace function public.found_shortcuts(uid uuid) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(distinct r.track || ':' || b.i), '[]'::json)
  from run_stats r cross join generate_series(0, 15) b(i)
  where r.user_id = uid and r.shortcuts & (1 << b.i) <> 0
$$;

-- Your stats, the titles you've earned, and the one you show.
create or replace function public.my_titles() returns json
language sql stable security definer set search_path = public as $$
  -- (materialized: inlined, it ran title_stats again for every title, 0.4 s a call; like title_shares below)
  with st as materialized (select title_stats(auth.uid()) as s)
  select json_build_object(
    'stats', st.s,
    'earned', coalesce((select json_agg(t.id order by t.ord) from titles t where coalesce((st.s->>t.stat)::int, 0) >= t.goal), '[]'::json),
    'title', (select title from profiles where id = auth.uid()),
    'found', found_shortcuts(auth.uid()))
  from st
$$;

-- Pay the coins for every title you've earned and haven't been paid for (once per title, ever:
-- coin_log reason 'title <id>'). Called by the game after a title unlocks, and when it opens.
create or replace function public.claim_titles() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  st jsonb;
  t record;
  paid jsonb := '[]'::jsonb;
  bal int;
begin
  if uid is null then return json_build_object('rewards', '[]'::json, 'coins', null); end if;
  select coins into bal from profiles where id = uid for update; -- one claim at a time per player
  if not found then return json_build_object('rewards', '[]'::json, 'coins', null); end if;
  st := title_stats(uid);
  for t in
    select ti.id, ti.coins from titles ti
    where ti.coins > 0 and coalesce((st->>ti.stat)::int, 0) >= ti.goal
      and not exists (select 1 from coin_log c where c.user_id = uid and c.reason = 'title ' || ti.id)
    order by ti.ord
  loop
    insert into coin_log (user_id, day, reason, amount) values (uid, today_et(), 'title ' || t.id, t.coins);
    bal := bal + t.coins;
    paid := paid || jsonb_build_object('reason', 'title', 'title', t.id, 'amount', t.coins);
  end loop;
  if jsonb_array_length(paid) > 0 then update profiles set coins = bal where id = uid; end if;
  return json_build_object('rewards', paid, 'coins', bal);
end
$$;

-- What a player did on one day, for the daily quests. (medal: 1 bronze, 2 silver, 3 gold.)
create or replace function public.day_stats(uid uuid, p_day date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'runs', count(*) filter (where finished),
    'clean', count(*) filter (where finished and crashes = 0 and falls = 0 and respawns = 0),
    'nobrake', count(*) filter (where finished and not braked),
    'air', coalesce(floor(max(longest_air) * 10 + 0.001), 0)::int,  -- tenths of a second
    'airtotal', coalesce(floor(sum(total_air)), 0)::int,
    'speed', coalesce(floor(max(top_speed) * 3.6), 0)::int,        -- km/h
    'shortcuts', (select count(distinct (r.track, b.i)) from run_stats r cross join generate_series(0, 15) b(i)
      where r.user_id = uid and (r.day = p_day and not r.past or r.past and r.played_on = p_day) and r.shortcuts & (1 << b.i) <> 0),
    'medal', coalesce((select max(case when r.time <= m.gold then 3 when r.time <= m.silver then 2 when r.time <= m.bronze then 1 else 0 end)
      from runs r join day_medals m on m.day = r.day and m.track = r.track where r.user_id = uid and r.day = p_day), 0))
  from run_stats where user_id = uid and (day = p_day and not past or past and played_on = p_day) -- past mountains skied that day count too (not for the medal)
$$;

-- What a player did in one week (p_week: its Monday), for the weekly quests. Past mountains count on the day
-- they were skied. (golds: different mountains finished within the gold time.)
create or replace function public.week_stats(uid uuid, p_week date) returns jsonb
language sql stable security definer set search_path = public as $$
  with r as materialized (
    select * from run_stats where user_id = uid and not past and day between p_week and p_week + 6
    union all
    select * from run_stats where user_id = uid and past and played_on between p_week and p_week + 6)
  select jsonb_build_object(
    'runs', count(*) filter (where finished),
    'clean', count(*) filter (where finished and crashes = 0 and falls = 0 and respawns = 0),
    'airtotal', coalesce(floor(sum(total_air)), 0)::int,
    'nobrake', count(*) filter (where finished and not braked),
    'ice', coalesce(floor(sum(ice_m)), 0)::int,        -- metres
    'powder', coalesce(floor(sum(powder_m)), 0)::int,
    'minutes', coalesce(floor(sum(ticks) / 3600.0), 0)::int, -- skied, unfinished runs too
    'live', (select count(*) from live_log_players p join live_log g on g.id = p.match
      where p.user_id = uid and g.quick and g.day between p_week and p_week + 6 and p.gone is null), -- public ones not left early, like the titles
    'livewins', (select count(*) from live_log_players p join live_log g on g.id = p.match
      where p.user_id = uid and g.quick and g.day between p_week and p_week + 6 and p.gone is null and p.place = 1),
    'days', count(distinct case when past then played_on else day end) filter (where finished),
    'mountains', count(distinct day) filter (where finished),
    'shortcuts', (select count(distinct (s.track, b.i)) from r s cross join generate_series(0, 15) b(i) where s.shortcuts & (1 << b.i) <> 0),
    'golds', (select count(distinct s.day) from r s join day_medals m on m.day = s.day and m.track = s.track where s.finished and s.time <= m.gold))
  from r
$$;

-- This week's quests with your progress: pays like the daily ones (coin_log 'weekly <slot>' on the week's Monday, and
-- 'weekly' for the Epic globe). On Mondays last week's are settled first. Only called by daily_quests, which holds the player's row.
create or replace function public.weekly_state(uid uuid, named boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  mon date := date_trunc('week', today_et())::date;
  w date;
  st jsonb;
  q record;
  got int;
  total int;
  ok int;
  paid jsonb := '[]'::jsonb;
  list jsonb := '[]'::jsonb;
  globe boolean := false;
begin
  foreach w in array case when today_et() = mon then array[mon - 7, mon] else array[mon] end loop
    st := week_stats(uid, w);
    list := '[]'::jsonb; -- this week comes last, so that's the one returned
    total := 0;
    ok := 0;
    for q in select * from weekly_quests where week = w order by slot loop
      total := total + 1;
      if named and (st->>q.stat)::int >= q.goal then
        ok := ok + 1;
        got := give_coins(uid, w, 'weekly ' || q.slot, q.coins);
        if got > 0 then paid := paid || jsonb_build_object('stat', q.stat, 'goal', q.goal, 'amount', got); end if;
      end if;
      list := list || jsonb_build_object('stat', q.stat, 'goal', q.goal, 'coins', q.coins,
        'have', coalesce((st->>q.stat)::int, 0), 'done', named and coalesce((st->>q.stat)::int, 0) >= q.goal);
    end loop;
    if total > 0 and ok = total then
      insert into coin_log (user_id, day, reason, amount) values (uid, w, 'weekly', 0) on conflict do nothing;
      if found then
        update profiles set epic_globes = epic_globes + 1 where id = uid;
        globe := true;
      end if;
    end if;
  end loop;
  return jsonb_build_object('quests', list, 'rewards', paid, 'globe', globe, 'days', mon + 7 - today_et());
end
$$;

-- Today's quests with your progress. Pays each one you've finished, once (coin_log 'quest <slot>'),
-- and a free snow globe when all of a day's are done ('quests'). Yesterday's are settled too, for a
-- run that ended just before midnight. Called when the game opens and after every run. weekly: see weekly_state.
create or replace function public.daily_quests() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  named boolean;
  d date;
  st jsonb;
  q record;
  got int;
  total int;
  ok int;
  paid jsonb := '[]'::jsonb;
  list jsonb := '[]'::jsonb;
  globe boolean := false;
  weekly jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from profiles where id = uid for update; -- one at a time per player
  named := found;
  foreach d in array array[today_et() - 1, today_et()] loop
    st := day_stats(uid, d);
    list := '[]'::jsonb; -- today comes last, so that's the one returned
    total := 0;
    ok := 0;
    for q in select * from quests where day = d order by slot loop
      total := total + 1;
      if named and (st->>q.stat)::int >= q.goal then
        ok := ok + 1;
        got := give_coins(uid, d, 'quest ' || q.slot, q.coins);
        if got > 0 then paid := paid || jsonb_build_object('stat', q.stat, 'goal', q.goal, 'amount', got); end if;
      end if;
      list := list || jsonb_build_object('stat', q.stat, 'goal', q.goal, 'coins', q.coins,
        'have', coalesce((st->>q.stat)::int, 0), 'done', named and coalesce((st->>q.stat)::int, 0) >= q.goal);
    end loop;
    if total > 0 and ok = total then
      insert into coin_log (user_id, day, reason, amount) values (uid, d, 'quests', 0) on conflict do nothing;
      if found then
        update profiles set free_globes = free_globes + 1 where id = uid;
        globe := true;
      end if;
    end if;
  end loop;
  weekly := weekly_state(uid, named); -- before reading the balance, so it includes what this pays
  return json_build_object('quests', list, 'rewards', paid, 'globe', globe, 'named', named, 'weekly', weekly,
    'free', coalesce((select free_globes from profiles where id = uid), 0), 'epic', coalesce((select epic_globes from profiles where id = uid), 0),
    'coins', (select coins from profiles where id = uid));
end
$$;

-- Show a title (null = none). Only one you've earned.
create or replace function public.set_title(p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from profiles where id = uid) then return json_build_object('ok', false, 'error', 'name'); end if;
  if p_id is not null and not exists (
    select 1 from titles t where t.id = p_id and coalesce((title_stats(uid)->>t.stat)::int, 0) >= t.goal
  ) then
    return json_build_object('ok', false, 'error', 'not earned');
  end if;
  update profiles set title = p_id where id = uid;
  return json_build_object('ok', true);
end
$$;

-- How a stands with b: 'friends', 'sent' (a asked, no answer: a declined one looks the same to the asker), 'asked' (b asked a) or null.
create or replace function public.friend_state(a uuid, b uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when accepted_at is not null then 'friends' when asker = a then 'sent' when declined_at is null then 'asked' end
  from friends where (asker = a and friend = b) or (asker = b and friend = a)
$$;

-- Your friends, who asked you, who you asked, and who may watch your runs. Null: no name yet.
create or replace function public.is_online(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from presence where user_id = uid and at > now() - interval '150 seconds')
$$;
-- "My game is open" (src/friends.ts, once a minute). Returns how many of your friends are online.
create or replace function public.here() returns int
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from profiles where id = uid) then return 0; end if;
  insert into presence (user_id, at) values (uid, now()) on conflict (user_id) do update set at = now();
  return (select count(*) from friends where accepted_at is not null and uid in (asker, friend) and is_online(case when asker = uid then friend else asker end));
end
$$;
create or replace function public.my_friends() returns json
language sql stable security definer set search_path = public as $$
  with f as (
    select case when asker = auth.uid() then friend else asker end as other, friend_state(auth.uid(), case when asker = auth.uid() then friend else asker end) as state, asked_at
    from friends where auth.uid() in (asker, friend)
  ), n as (select f.state, f.asked_at, f.state = 'friends' and is_online(p.id) as online,
      json_build_object('name', p.name, 'title', p.title, 'supporter', is_supporter(p.id), 'online', f.state = 'friends' and is_online(p.id)) as row, lower(p.name) as k from f join profiles p on p.id = f.other)
  select json_build_object(
    'friends', coalesce((select json_agg(row order by online desc, k) from n where state = 'friends'), '[]'::json),
    'asked', coalesce((select json_agg(row order by asked_at) from n where state = 'asked'), '[]'::json),
    'sent', coalesce((select json_agg(row order by asked_at desc) from n where state = 'sent'), '[]'::json),
    'replays', me.replays)
  from profiles me where me.id = auth.uid()
$$;
-- Ask someone to be friends; if they already asked you, that's a yes. 'sent', 'friends', or 'name' (pick a name
-- first), 'gone' (no such player), 'self', 'limit' (30 requests a day, or 200 friends and open requests).
create or replace function public.add_friend(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  tid uuid;
  st text;
begin
  if uid is null or not exists (select 1 from profiles where id = uid and name_hidden_at is null) then return 'name'; end if;
  select id into tid from profiles where lower(name) = lower(left(btrim(p_name), 32));
  if tid is null then return 'gone'; end if;
  if tid = uid then return 'self'; end if;
  st := friend_state(uid, tid);
  if st in ('friends', 'sent') then return st; end if;
  -- They asked (also if it was turned down before: now you want to).
  update friends set accepted_at = now(), declined_at = null where asker = tid and friend = uid;
  if found then return 'friends'; end if;
  if (select count(*) from friends where asker = uid and asked_at > now() - interval '1 day') >= 30
    or (select count(*) from friends where uid in (asker, friend) and declined_at is null) >= 200 then return 'limit'; end if;
  insert into friends (asker, friend) values (uid, tid) on conflict do nothing;
  return coalesce(friend_state(uid, tid), 'sent');
end
$$;
-- Say no to a request, take back your own, or stop being friends.
create or replace function public.drop_friend(p_name text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  tid uuid;
begin
  select id into tid from profiles where lower(name) = lower(left(btrim(p_name), 32));
  if uid is null or tid is null then return false; end if;
  update friends set declined_at = now() where asker = tid and friend = uid and accepted_at is null;
  if found then return true; end if;
  delete from friends where (asker = uid and friend = tid and declined_at is null) or (asker = tid and friend = uid and accepted_at is not null);
  return true;
end
$$;
-- Who may watch your runs before the day is over: 'private', 'friends' or 'everyone'.
create or replace function public.set_replays(p_who text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_who is null or p_who not in ('private', 'friends', 'everyone') then return false; end if;
  update profiles set replays = p_who where id = auth.uid();
  return found;
end
$$;

-- A skier's profile (yours with no name given): title, outfit from their latest run, medal counts,
-- title stats and the titles they've earned. Names are public (they're on the board).
create or replace function public.profile(p_name text default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid;
  st jsonb;
begin
  if p_name is null then uid := auth.uid();
  else select id into uid from profiles where lower(name) = lower(left(p_name, 32));
  end if;
  if uid is null or not exists (select 1 from profiles where id = uid) then return null; end if;
  st := title_stats(uid);
  return (select json_build_object(
    'name', p.name,
    'title', p.title,
    'supporter', is_supporter(uid),
    'me', uid = auth.uid(),
    'friend', friend_state(auth.uid(), uid),
    'since', (select min(day) from runs where user_id = uid),
    'loadout', (select loadout from runs where user_id = uid and loadout is not null order by achieved_at desc limit 1),
    -- Attempts (restarts too) and seconds on the slope: ever, and on today's mountain.
    'stats', st || (select jsonb_build_object('attempts', count(*), 'playtime', coalesce(sum(ticks), 0) / 60,
        'attemptsToday', count(*) filter (where day = today_et()), 'playtimeToday', coalesce(sum(ticks) filter (where day = today_et()), 0) / 60)
      from run_stats where user_id = uid),
    'medals', (select json_build_object(
        'gold', count(*) filter (where r.time <= m.gold),
        'silver', count(*) filter (where r.time > m.gold and r.time <= m.silver),
        'bronze', count(*) filter (where r.time > m.silver and r.time <= m.bronze))
      from runs r join day_medals m on m.day = r.day and m.track = r.track where r.user_id = uid),
    'earned', coalesce((select json_agg(t.id order by t.ord) from titles t where coalesce((st->>t.stat)::int, 0) >= t.goal), '[]'::json))
  from profiles p where p.id = uid);
end
$$;

-- How many players own each title, for the hover card ("12% of players have it"). Working it out
-- runs title_stats for every player, so the answer is kept in title_owners and redone at most once
-- an hour, by whoever asks first after that. Players = everyone with a name (a profile).
create table if not exists public.title_owners (
  id text primary key,              -- a title id, or '' for the row holding the player count
  owners int not null,
  counted_at timestamptz not null default now()
);
alter table public.title_owners enable row level security;
revoke all on public.title_owners from anon, authenticated;

-- The count itself, every hour in the background (pg_cron). Until 2026-12-31 whoever asked first did it, but at 2,500 players
-- it went over the 8 seconds a player's request may take, so nobody got numbers.
create or replace function public.count_titles() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not pg_try_advisory_xact_lock(hashtext('title_shares')) then return; end if; -- (one count at a time)
  create temp table if not exists title_count (id text, owners int) on commit drop;
  -- Each player's stats once (materialized: inlined, it ran title_stats once per player per title, ~50× the work).
  insert into title_count (id, owners)
    with s as materialized (select title_stats(p.id) as st from profiles p)
    select '', count(*) from profiles
    union all
    select t.id, count(*) filter (where coalesce((s.st->>t.stat)::int, 0) >= t.goal)
    from titles t cross join s
    group by t.id;
  delete from title_owners where true;
  insert into title_owners (id, owners) select id, owners from title_count;
end
$$;
create or replace function public.title_shares() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'players', coalesce(max(owners) filter (where id = ''), 0),
    'owners', coalesce(json_object_agg(id, owners) filter (where id <> ''), '{}'::json))
    from title_owners
$$;
revoke execute on function public.count_titles() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('count-titles', '7 * * * *', 'select public.count_titles()');
  end if;
end
$$;

-- Records (src/records.ts): all-time boards that pay nothing (PistePunk's idea, 2026-12-27), and your place on them on your
-- profile if you're in the top 25 (domm's). One row per player, recounted from every run at most every 10 minutes, by
-- whoever asks first after that (about 0.6 s at 240,000 runs). Speed and the longest jump count in every run,
-- finished or not, except ones where you fell off the map (user, 2026-12-30). Hitting trees is fine.
create table if not exists public.record_totals (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  wins int not null default 0,
  playtime int not null default 0,          -- seconds
  runs int not null default 0,              -- finished
  jump double precision not null default 0, -- seconds
  airtime double precision not null default 0,
  speed double precision not null default 0, -- km/h
  counted_at timestamptz not null default now()
);
alter table public.record_totals add column if not exists longest double precision not null default 0; -- the slowest finish, seconds (2026-12-30)
alter table public.record_totals add column if not exists shortest double precision not null default 0; -- the fastest one on any mountain (2026-12-31; 0: none)
alter table public.record_totals enable row level security;
revoke all on public.record_totals from anon, authenticated;

create or replace function public.count_records() returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce((select max(counted_at) from record_totals), '-infinity') > now() - interval '10 minutes'
     or not pg_try_advisory_xact_lock(hashtext('count_records')) then return; end if; -- (one count at a time; others get the last one)
  insert into record_totals as t (user_id, wins, playtime, runs, jump, airtime, speed, longest, shortest, counted_at)
    select s.user_id, coalesce(w.n, 0), s.playtime, s.runs, s.jump, s.airtime, s.speed, s.longest, s.shortest, now()
    from (select user_id, coalesce(sum(ticks), 0) / 60 as playtime, count(*) filter (where finished) as runs,
        coalesce(max(longest_air) filter (where falls = 0), 0) as jump,
        coalesce(sum(total_air), 0) as airtime,
        coalesce(max(top_speed) filter (where falls = 0), 0) * 3.6 as speed,
        coalesce(max(time) filter (where finished), 0) as longest,
        coalesce(min(time) filter (where finished), 0) as shortest
      from run_stats group by user_id) s
    left join (select user_id, count(*) as n from coin_log where reason = 'podium1' group by user_id) w using (user_id)
    on conflict (user_id) do update set wins = excluded.wins, playtime = excluded.playtime, runs = excluded.runs,
      jump = excluded.jump, airtime = excluded.airtime, speed = excluded.speed, longest = excluded.longest, shortest = excluded.shortest, counted_at = excluded.counted_at;
end
$$;

-- One player's value for one record.
create or replace function public.record_of(t public.record_totals, p_stat text) returns double precision
language sql immutable as $$
  select case p_stat when 'wins' then t.wins when 'playtime' then t.playtime when 'runs' then t.runs
    when 'jump' then t.jump when 'airtime' then t.airtime when 'speed' then t.speed when 'longest' then t.longest when 'shortest' then t.shortest end
$$;
-- … and how good it is: more is better, except for the shortest run.
create or replace function public.record_worth(t public.record_totals, p_stat text) returns double precision
language sql immutable as $$ select case when p_stat = 'shortest' then -nullif(record_of(t, p_stat), 0) else record_of(t, p_stat) end $$;

-- The top 25 of one record, and you. Equal values share a place.
create or replace function public.records(p_stat text) returns json
language plpgsql security definer set search_path = public as $$
begin
  perform count_records();
  return (with r as materialized (
      select t.user_id, record_of(t, p_stat) as value, rank() over (order by record_worth(t, p_stat) desc) as rank
      from record_totals t where record_of(t, p_stat) > 0)
    select json_build_object(
      'rows', coalesce((select json_agg(json_build_object('rank', r.rank, 'name', p.name, 'country', p.country, 'title', p.title,
          'supporter', is_supporter(p.id), 'value', r.value, 'me', p.id = auth.uid()) order by r.rank, lower(p.name))
        from r join profiles p on p.id = r.user_id where r.rank <= 25), '[]'::json),
      'me', (select json_build_object('rank', rank, 'value', value) from r where user_id = auth.uid())));
end
$$;

-- A player's own records (yours with no name) and the places in the top 25 among them: {"speed": {"value": 594.3, "rank": 1}, …}
create or replace function public.record_ranks(p_name text default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := case when p_name is null then auth.uid() else (select id from profiles where lower(name) = lower(left(p_name, 32))) end;
begin
  if uid is null then return null; end if;
  perform count_records();
  return (select json_object_agg(s.stat, json_build_object('value', record_of(t, s.stat), 'rank', case when k.n < 25 then k.n + 1 end))
    from record_totals t cross join unnest(array['wins', 'playtime', 'runs', 'jump', 'airtime', 'speed', 'longest', 'shortest']) s(stat)
    cross join lateral (select count(*) as n from record_totals o where record_worth(o, s.stat) > record_worth(t, s.stat)) k
    where t.user_id = uid and record_of(t, s.stat) > 0);
end
$$;

-- The last finished day's podium (src/podium.ts). rows: the top three, what they wore and a few numbers for
-- the big screen. fans: what other skiers of that day wore, for the crowd: outfits only, no names, the most
-- dressed-up first (items from snow globes), each look once. Null with fewer than 5 skiers (as for the prizes).
-- A day whose mountain was swapped: the version most people skied.
create or replace function public.podium() returns json
language sql stable security definer set search_path = public as $$
  with main as (
    select day, track, count(*) as players from runs where day = closed_day() - 1
    group by day, track order by count(*) desc, track limit 1
  ), board as (
    select ru.user_id, ru.time, ru.loadout, ru.achieved_at, row_number() over (order by ru.time, ru.achieved_at) as rank
    from runs ru join main m on ru.day = m.day and ru.track = m.track
  )
  select json_build_object('day', m.day, 'players', m.players, 'rows', (
    select json_agg(json_build_object('name', p.name, 'title', p.title, 'emote', p.emote, 'time', b.time, 'loadout', b.loadout,
        'attempts', s.attempts, 'crashes', s.crashes, 'topSpeed', s.top_speed,
        'wins', (select count(*) from coin_log c where c.user_id = b.user_id and c.reason = 'podium1'),
        'podiums', (select count(*) from coin_log c where c.user_id = b.user_id and c.reason in ('podium1', 'podium2', 'podium3'))) order by b.rank)
    from board b join profiles p on p.id = b.user_id
    cross join lateral (select count(*) as attempts, coalesce(sum(crashes), 0) as crashes, max(top_speed) as top_speed
      from run_stats r where r.user_id = b.user_id and r.day = m.day and r.track = m.track and not r.past) s
    where b.rank <= 3),
  'fans', (
    select coalesce(json_agg(f.look), '[]'::json) from (
      select o.look from (select distinct b.loadout - 'trail' as look from board b where b.rank > 3 and jsonb_typeof(b.loadout) = 'object') o
      cross join lateral (select count(*) as won from jsonb_each(o.look) e join case_items i on i.item = e.key || '.' || (e.value->>'item')) w
      where w.won > 0 order by w.won desc, md5(o.look::text) limit 24) f))
  from main m where m.players >= 5
$$;

-- A day's totals, for the recap video's voiceover (user, 2026-12-19: say how many played, how many
-- were new): everyone who played (finished or not), who finished, who played for the first time that
-- day, and all attempts, crashes and finished runs. Counts only, nothing about any one player.
create or replace function public.day_totals(p_day date) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'played', (select count(distinct user_id) from run_stats where day = p_day and not past),
    'finishers', (select count(distinct user_id) from runs where day = p_day),
    'fresh', (select count(*) from (select user_id from (select user_id, day from runs union all select user_id, day from run_stats where not past) x
                group by user_id having min(day) = p_day) f),
    'freshFinishers', (select count(*) from runs r where r.day = p_day and not exists (
                select 1 from (select user_id, day from runs union all select user_id, day from run_stats where not past) x where x.user_id = r.user_id and x.day < p_day)),
    'attempts', (select count(*) from run_stats where day = p_day and not past),
    'crashes', (select coalesce(sum(crashes), 0) from run_stats where day = p_day and not past),
    'finished', (select count(*) filter (where finished) from run_stats where day = p_day and not past))
$$;

-- ---------------------------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------------------------
revoke execute on function public.today_et(), public.closed_day(), public.fold_name(text), public.is_bad_name(text), public.name_key(text), public.standing(date, text, boolean), public.day_best(date, text, boolean),
  public.coin_amount(text), public.podium_globes(text), public.streak_cap(), public.give_coins(uuid, date, text, int), public.standing_of(uuid, date, text, boolean),
  public.past_open(uuid, date), public.post_past_runs(uuid, date, text, jsonb, boolean, jsonb), public.past_rewards(uuid, date, text, double precision),
  public.own_loadout(uuid, jsonb), public.post_runs(uuid, date, text, jsonb, boolean, jsonb),
  public.run_rewards(uuid, date, text, double precision), public.settle_closed_days() from public, anon, authenticated;
grant execute on function public.post_runs(uuid, date, text, jsonb, boolean, jsonb) to service_role;
revoke execute on function public.my_name(), public.set_name(text), public.my_country(), public.set_country(text),
  public.board(date, text, int, int, boolean), public.top_run(date, text, boolean), public.next_run(date, text, double precision, boolean), public.watch_run(date, text, text, boolean), public.my_days() from public, anon;
grant execute on function public.my_name(), public.set_name(text), public.my_country(), public.set_country(text),
  public.board(date, text, int, int, boolean), public.top_run(date, text, boolean), public.next_run(date, text, double precision, boolean), public.watch_run(date, text, text, boolean), public.my_days() to authenticated;
revoke execute on function public.are_friends(uuid, uuid), public.can_watch(uuid, uuid, date), public.friend_state(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.effort_of(uuid, date, text) from public, anon, authenticated;
revoke execute on function public.my_effort(date, text) from public, anon;
grant execute on function public.my_effort(date, text) to authenticated;
revoke execute on function public.friends_board(date, text, boolean), public.share_code(), public.shared_run(date, text, text, text),
  public.my_friends(), public.add_friend(text), public.drop_friend(text), public.set_replays(text) from public, anon;
grant execute on function public.friends_board(date, text, boolean), public.share_code(), public.shared_run(date, text, text, text),
  public.my_friends(), public.add_friend(text), public.drop_friend(text), public.set_replays(text) to authenticated;
revoke execute on function public.streak_globe_every() from public, anon, authenticated;
revoke execute on function public.my_coins(), public.my_streak(), public.claim_streak(), public.settle_rewards() from public, anon;
grant execute on function public.my_coins(), public.my_streak(), public.claim_streak(), public.settle_rewards() to authenticated;
revoke execute on function public.case_price(), public.epic_price(), public.finish_chance() from public, anon, authenticated;
revoke execute on function public.open_case(boolean), public.my_shop(), public.claim_bunny(), public.buy_emote(text), public.set_emote(text) from public, anon;
grant execute on function public.open_case(boolean), public.my_shop(), public.claim_bunny(), public.buy_emote(text), public.set_emote(text) to authenticated;
revoke execute on function public.title_stats(uuid), public.found_shortcuts(uuid), public.day_stats(uuid, date), public.week_stats(uuid, date), public.weekly_state(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.daily_quests() from public, anon;
grant execute on function public.daily_quests() to authenticated;
revoke execute on function public.my_titles(), public.set_title(text), public.claim_titles() from public, anon;
grant execute on function public.my_titles(), public.set_title(text), public.claim_titles() to authenticated;
revoke execute on function public.profile(text) from public, anon;
grant execute on function public.profile(text) to authenticated;
revoke execute on function public.title_shares() from public, anon;
grant execute on function public.title_shares() to authenticated;
revoke execute on function public.count_records(), public.record_of(public.record_totals, text), public.record_worth(public.record_totals, text) from public, anon, authenticated;
revoke execute on function public.records(text), public.record_ranks(text) from public, anon;
grant execute on function public.records(text), public.record_ranks(text) to authenticated;
revoke execute on function public.podium() from public, anon;
grant execute on function public.podium() to authenticated;
revoke execute on function public.day_totals(date) from public, anon;
grant execute on function public.day_totals(date) to authenticated;
revoke execute on function public.is_supporter(uuid), public.pack_price(), public.pay_start(uuid),
  public.pay_done(text, uuid, text, int, text, boolean), public.pay_undone(text) from public, anon, authenticated;
grant execute on function public.pay_start(uuid), public.pay_done(text, uuid, text, int, text, boolean), public.pay_undone(text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Steps: how far players get (opened the game, started the bunny hill, finished a run, skied 5 runs …),
-- to see where new players stop. Anonymous: the player number, the step and the day, and on 'open'
-- where they came from (a tag such as from/reddit, or the linking site) and phone or computer.
-- One row per player, step and day; nothing is sent for steps already logged that day. Every visitor
-- has a player number (an anonymous sign-in), so this sees players who never pick a name too.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.steps (
  user_id uuid not null references auth.users (id) on delete cascade,
  step text not null,
  day date not null,
  src text,
  device text,
  at timestamptz not null default now(),
  primary key (user_id, step, day)
);
alter table public.steps enable row level security; -- no policies: written by log_step only, read by us

create or replace function public.log_step(p_step text, p_src text default null, p_device text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_step not in ('open', 'bunny_start', 'bunny_done', 'race_start', 'race_finish', 'race_2', 'race_5', 'race_10',
    'calendar', 'cal_locked', 'cal_pack') then return; end if; -- (the calendar: opened, picked a locked mountain, on to the supporter pack)
  insert into steps (user_id, step, day, src, device)
  values (uid, p_step, today_et(),
    nullif(left(regexp_replace(lower(coalesce(p_src, '')), '[^a-z0-9/:._-]', '', 'g'), 40), ''),
    case when p_device in ('pc', 'mobile') then p_device end)
  on conflict do nothing;
end
$$;
revoke execute on function public.log_step(text, text, text) from public, anon;
grant execute on function public.log_step(text, text, text) to authenticated;

-- Skiing by players without a name (2026-12-23). Runs are kept by name (run_stats), so for the others only
-- how much: runs, ticks and finishes per mountain and day played. Counted by the game, not checked: for the
-- daily report only, never for rewards or boards.
create table if not exists public.unnamed_play (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,        -- the mountain
  played_on date not null,  -- the day it was skied
  runs int not null default 0,
  ticks bigint not null default 0,
  finishes int not null default 0,
  primary key (user_id, day, played_on)
);
create index if not exists unnamed_play_on on public.unnamed_play (played_on);
alter table public.unnamed_play enable row level security; -- no policies: written by log_unnamed only, read by us

create or replace function public.log_unnamed(p_day date, p_runs int, p_ticks int, p_finished int) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := today_et();
begin
  if uid is null or p_day > today or p_runs is null or p_ticks is null or p_finished is null
    or p_runs < 0 or p_ticks < 1 or p_finished < 0
    or not exists (select 1 from day_medals where day = p_day) then return; end if;
  if p_day = today - 1 and (now() at time zone 'America/New_York')::time < time '00:15' then today := p_day; end if; -- finishing up just after midnight
  insert into unnamed_play as u (user_id, day, played_on, runs, ticks, finishes)
  values (uid, p_day, today, least(p_runs, 3000), least(p_ticks, 5184000), least(p_finished, 3000)) -- 5184000: a whole day at 60 Hz
  on conflict (user_id, day, played_on) do update set
    runs = least(u.runs + excluded.runs, 3000),
    ticks = least(u.ticks + excluded.ticks, 5184000),
    finishes = least(u.finishes + excluded.finishes, 3000);
end
$$;
revoke execute on function public.log_unnamed(date, int, int, int) from public, anon;
grant execute on function public.log_unnamed(date, int, int, int) to authenticated;

-- Patch notes (2026-12-23): who had each one open, for how long, whether they reached its last line and how they
-- closed it. For the daily report only. One row per player and note; the time adds up, to 5 minutes.
create table if not exists public.note_views (
  user_id uuid not null references auth.users (id) on delete cascade,
  note text not null,         -- its id in src/patchNotes.ts (the release date)
  how text not null,          -- the first time: popup (by itself) or bell
  seconds real not null default 0,
  reached_end boolean,        -- null: it fit on their screen without scrolling
  closed text,                -- the first time: ok (GOT IT), all (All updates), close (Esc); null: left the page
  day date not null,          -- first seen
  primary key (user_id, note)
);
alter table public.note_views enable row level security; -- no policies: written by log_note only, read by us

create or replace function public.log_note(p_note text, p_how text, p_seconds real, p_end boolean, p_left text) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_note is null or p_note !~ '^20\d\d-\d\d-\d\d[a-z]?$' or left(p_note, 10) > (today_et() + 1)::text
    or p_how is null or p_how not in ('popup', 'bell') or p_seconds is null or not (p_seconds >= 0 and p_seconds <= 300) then return; end if;
  insert into note_views as v (user_id, note, how, seconds, reached_end, closed, day)
  values (uid, p_note, p_how, p_seconds, p_end, case when p_left in ('ok', 'all', 'close') then p_left end, today_et())
  on conflict (user_id, note) do update set
    seconds = least(v.seconds + excluded.seconds, 300),
    reached_end = case when v.reached_end or excluded.reached_end then true else coalesce(v.reached_end, excluded.reached_end) end,
    closed = coalesce(v.closed, excluded.closed);
end
$$;
revoke execute on function public.log_note(text, text, real, boolean, text) from public, anon;
grant execute on function public.log_note(text, text, real, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Reporting names
-- From the leaderboard's "!" button. Reports only collect: nothing happens to the name by itself (a few
-- players could knock out any name). npm run reports lists them; hiding a name is by hand (hide_name):
-- the player shows as "Schussler 1234" until they pick a new name, and the old one can't be picked again.
-- ---------------------------------------------------------------------------------------------
drop function if exists public.name_report_limit();

-- Take a player's name away. Returns the stand-in name (null: no such player, or already hidden).
create or replace function public.hide_name(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  old text;
  fresh text;
begin
  select name into old from profiles where id = p_user and name_hidden_at is null for update;
  if old is null then return null; end if;
  insert into banned_names (key, name) values (name_key(old), old) on conflict (key) do nothing;
  loop
    fresh := 'Schussler ' || (1000 + floor(random() * 9000))::int;
    exit when not exists (select 1 from profiles where fold_name(name) = fold_name(fresh));
  end loop;
  update profiles set name = fresh, hidden_name = old, name_hidden_at = now(), updated_at = now() where id = p_user;
  return fresh;
end
$$;

-- Give a hidden name back (a wrong call). Returns the name, or null if it can't (not hidden, or taken since).
create or replace function public.restore_name(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  old text;
begin
  select hidden_name into old from profiles where id = p_user and name_hidden_at is not null for update;
  if old is null or exists (select 1 from profiles where fold_name(name) = fold_name(old) and id <> p_user) then return null; end if;
  delete from banned_names where key = name_key(old);
  delete from name_reports where target = p_user and name = old;
  update profiles set name = old, hidden_name = null, name_hidden_at = null, updated_at = now() where id = p_user;
  return old;
end
$$;

-- Report a name on the leaderboard: 'ok', or 'name' (pick a name first), 'self', 'gone' (no such
-- name now), 'limit' (20 reports a day each). Only records it.
create or replace function public.report_name(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  tid uuid;
  tname text;
begin
  if uid is null or not exists (select 1 from profiles where id = uid and name_hidden_at is null) then return 'name'; end if;
  select id, name into tid, tname from profiles where lower(name) = lower(left(p_name, 32)) and name_hidden_at is null;
  if tid is null then return 'gone'; end if;
  if tid = uid then return 'self'; end if;
  if (select count(*) from name_reports where reporter = uid and at > now() - interval '1 day') >= 20 then return 'limit'; end if;
  insert into name_reports (reporter, target, name) values (uid, tid, tname) on conflict do nothing;
  return 'ok';
end
$$;
revoke execute on function public.hide_name(uuid), public.restore_name(uuid) from public, anon, authenticated;
-- Was your name taken away? (The game then says so and asks for a new one.)
create or replace function public.name_removed() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and name_hidden_at is not null)
$$;
revoke execute on function public.report_name(text), public.name_removed() from public, anon;
grant execute on function public.report_name(text), public.name_removed() to authenticated;

-- Feedback and bug reports from the game (Settings → Send feedback; src/feedback.ts). Read them with
-- npm run feedback. Nobody can read this table through the API: only send_feedback writes to it.
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  message text not null,
  contact text,                     -- optional: how to reply (email or a handle)
  info jsonb not null default '{}', -- device, browser, screen, day, game version (sent by the game, untrusted)
  at timestamptz not null default now(),
  done_at timestamptz               -- marked handled (npm run feedback -- --done ID)
);
-- Our answer (npm run feedback -- --reply ID "text"): pops up in the game once, then stays under the bell (src/feedback.ts, src/news.ts).
alter table public.feedback add column if not exists reply text;
alter table public.feedback add column if not exists replied_at timestamptz;
alter table public.feedback add column if not exists reply_seen_at timestamptz;
-- A thank-you with the answer (npm run feedback -- --reply ID "text" --coins N --globes N): theirs once they close it (seen_reply).
alter table public.feedback add column if not exists gift_coins int not null default 0 check (gift_coins between 0 and 5000);
alter table public.feedback add column if not exists gift_globes int not null default 0 check (gift_globes between 0 and 10);
create index if not exists feedback_open on public.feedback (at desc) where done_at is null;
create index if not exists feedback_user_at on public.feedback (user_id, at);
alter table public.feedback enable row level security;
-- Send feedback: 'ok', 'empty' (no message), 'limit' (10 a day per player) or 'name' (not signed in).
create or replace function public.send_feedback(p_kind text, p_message text, p_contact text default null, p_info jsonb default '{}') returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  msg text := left(btrim(coalesce(p_message, '')), 2000);
  info jsonb := case when jsonb_typeof(p_info) = 'object' and pg_column_size(p_info) < 4000 then p_info else '{}'::jsonb end;
begin
  if uid is null then return 'name'; end if;
  if length(msg) < 3 then return 'empty'; end if;
  if (select count(*) from feedback where user_id = uid and at > now() - interval '1 day') >= 10 then return 'limit'; end if;
  insert into feedback (user_id, kind, message, contact, info)
  values (uid, case when p_kind in ('bug', 'idea') then p_kind else 'other' end, msg, nullif(left(btrim(coalesce(p_contact, '')), 100), ''), info);
  return 'ok';
end
$$;
revoke execute on function public.send_feedback(text, text, text, jsonb) from public, anon;
grant execute on function public.send_feedback(text, text, text, jsonb) to authenticated;

-- Answers to your feedback you haven't seen yet, oldest first; and marking one as seen.
create or replace function public.my_replies() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', id, 'message', message, 'reply', reply, 'at', replied_at, 'seen', reply_seen_at is not null, 'coins', gift_coins, 'globes', gift_globes) order by replied_at), '[]'::json)
  from (select * from feedback where user_id = auth.uid() and reply is not null order by replied_at desc limit 20) f
$$;
drop function if exists public.seen_reply(bigint); -- (it returned nothing before gifts)
-- They closed the answer: pays its gift, once. {coins, free}: what they have now (null: no name yet, so nothing
-- was paid and the answer stays new until they pick one).
create or replace function public.seen_reply(p_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  g record;
begin
  update feedback f set reply_seen_at = now()
    where id = p_id and user_id = uid and reply is not null and reply_seen_at is null
      and (gift_coins + gift_globes = 0 or exists (select 1 from profiles where id = uid))
    returning gift_coins, gift_globes into g;
  if found then
    perform give_coins(uid, today_et(), 'feedback ' || p_id, g.gift_coins);
    if g.gift_globes > 0 then update profiles set free_globes = free_globes + g.gift_globes where id = uid; end if;
  end if;
  return (select json_build_object('coins', coins, 'free', free_globes) from profiles where id = uid);
end
$$;
revoke execute on function public.is_online(uuid) from public, anon, authenticated;
revoke execute on function public.here() from public, anon;
grant execute on function public.here() to authenticated;
revoke execute on function public.my_replies(), public.seen_reply(bigint) from public, anon;
grant execute on function public.my_replies(), public.seen_reply(bigint) to authenticated;

-- The free Epic globe in the 1.5 patch note, because regular globes stopped guaranteeing an epic (user, 2027-01-01).
-- Once per player. {ok, fresh: just given, epic: how many they have now} or {ok: false}: no name yet.
create or replace function public.claim_epic_gift() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n int;
  fresh boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform 1 from profiles where id = uid for update;
  if not found then return json_build_object('ok', false); end if;
  insert into coin_log (user_id, day, reason, amount) values (uid, date '2027-01-01', 'epic gift', 0) on conflict do nothing;
  fresh := found;
  update profiles set epic_globes = epic_globes + fresh::int where id = uid returning epic_globes into n;
  return json_build_object('ok', true, 'fresh', fresh, 'epic', n);
end
$$;
revoke execute on function public.claim_epic_gift() from public, anon;
grant execute on function public.claim_epic_gift() to authenticated;
