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
  achieved_at timestamptz not null default now(),
  unique (user_id, day, track)      -- one row per player per day: their best
);
create index if not exists runs_board on public.runs (day, track, time, achieved_at);

-- No direct access from the browser; only through the functions below.
alter table public.profiles enable row level security;
alter table public.runs enable row level security;
revoke all on public.profiles, public.runs from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------
-- Today's date for the game: the day rolls over at midnight US Eastern (daylight saving aware).
create or replace function public.today_et() returns date
language sql stable as $$
  select (now() at time zone 'America/New_York')::date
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
  squashed text := regexp_replace(t, '[^a-z]', '', 'g');
  collapsed text := regexp_replace(squashed, '(.)\1+', '\1', 'g');
  w text;
  parts text[] := array[
    'fuck', 'fuk', 'fck', 'shit', 'cunt', 'nigg', 'niga', 'nigr', 'fagg', 'faggot', 'retard', 'whore',
    'slut', 'bitch', 'rapist', 'nazi', 'hitler', 'penis', 'vagina', 'pussy', 'porn', 'dildo', 'jizz',
    'boob', 'tranny', 'kike', 'wetback', 'beaner', 'gook', 'molest', 'pedophil', 'incest', 'blowjob',
    'handjob', 'horny', 'milf', 'twat', 'wanker', 'bollock', 'asshole', 'arsehole', 'motherf', 'kkk',
    'killyourself'
  ];
  words text[] := array[
    'ass', 'arse', 'cock', 'dick', 'sex', 'spic', 'chink', 'tit', 'tits', 'fag', 'nig', 'hoe', 'cuck',
    'cum', 'coon', 'paki', 'rape', 'pedo', 'anal', 'anus', 'wank', 'heil', 'isis', 'kys'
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

-- Your rank, the number of players and your time for one day's mountain.
create or replace function public.standing(p_day date, p_track text) returns json
language sql stable security definer set search_path = public as $$
  with ranked as (
    select user_id, time, row_number() over (order by time, achieved_at) as r
    from runs where day = p_day and track = p_track
  )
  select json_build_object(
    'rank', (select r from ranked where user_id = auth.uid()),
    'time', (select time from ranked where user_id = auth.uid()),
    'total', (select count(*) from ranked)
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Functions the game calls
-- ---------------------------------------------------------------------------------------------
-- Your display name, or null if you haven't picked one.
create or replace function public.my_name() returns text
language sql stable security definer set search_path = public as $$
  select name from profiles where id = auth.uid()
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
  if is_bad_name(n) then return 'bad'; end if;
  -- Taken if it matches another name ignoring case and accents ("Jose" vs "José").
  if exists (select 1 from profiles where fold_name(name) = fold_name(n) and id <> uid) then return 'taken'; end if;
  insert into profiles (id, name) values (uid, n)
    on conflict (id) do update set name = excluded.name, updated_at = now();
  return 'ok';
exception when unique_violation then
  return 'taken';
end
$$;

-- Post a finished run. Only today's mountain counts (plus 15 minutes of grace after midnight for
-- runs that finished just before it), and only if it beats your best. Returns your standing.
create or replace function public.submit_run(p_day date, p_track text, p_time double precision, p_ticks int, p_inputs jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := today_et();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where id = uid) then raise exception 'pick a name first'; end if;
  if p_day <> today and not (p_day = today - 1 and (now() at time zone 'America/New_York')::time < time '00:15') then
    raise exception 'that day is over';
  end if;
  if p_track is null or char_length(p_track) > 64 then raise exception 'bad run'; end if;
  if p_time is null or p_time < 5 or p_time > 900 or p_ticks < 1 or p_ticks > 60 * 900 then raise exception 'bad run'; end if;
  if abs(p_ticks / 60.0 - p_time) > 1 then raise exception 'bad run'; end if;
  if jsonb_typeof(p_inputs) <> 'array' or jsonb_array_length(p_inputs) > 20000 then raise exception 'bad run'; end if;

  insert into runs (user_id, day, track, time, ticks, inputs)
    values (uid, p_day, p_track, p_time, p_ticks, p_inputs)
    on conflict (user_id, day, track) do update
      set time = excluded.time, ticks = excluded.ticks, inputs = excluded.inputs, achieved_at = now()
      where excluded.time < runs.time;
  return standing(p_day, p_track);
end
$$;

-- The top of one day's leaderboard, plus your own standing.
create or replace function public.board(p_day date, p_track text, p_limit int default 100) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'rows', coalesce((
      select json_agg(json_build_object('rank', r, 'name', name, 'time', time, 'me', me) order by r)
      from (
        select row_number() over (order by ru.time, ru.achieved_at) as r, p.name, ru.time, ru.user_id = auth.uid() as me
        from runs ru join profiles p on p.id = ru.user_id
        where ru.day = p_day and ru.track = p_track
        order by ru.time, ru.achieved_at
        limit least(greatest(p_limit, 1), 100)
      ) top
    ), '[]'::json),
    'me', standing(p_day, p_track)
  )
$$;

-- The day's fastest run with its inputs, so players can race its ghost ("Race #1's ghost").
create or replace function public.top_run(p_day date, p_track text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('name', p.name, 'time', ru.time, 'inputs', ru.inputs)
  from runs ru join profiles p on p.id = ru.user_id
  where ru.day = p_day and ru.track = p_track
  order by ru.time, ru.achieved_at
  limit 1
$$;

-- ---------------------------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------------------------
revoke execute on function public.today_et(), public.fold_name(text), public.is_bad_name(text), public.standing(date, text) from public, anon, authenticated;
revoke execute on function public.my_name(), public.set_name(text), public.submit_run(date, text, double precision, int, jsonb),
  public.board(date, text, int), public.top_run(date, text) from public, anon;
grant execute on function public.my_name(), public.set_name(text), public.submit_run(date, text, double precision, int, jsonb),
  public.board(date, text, int), public.top_run(date, text) to authenticated;
