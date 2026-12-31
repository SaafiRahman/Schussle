-- Live matches: 3 to 8 people (a private match: up to 16, and others can watch) on one mountain, in rounds, retrying as often as they like. When a round's time is up
-- there are 3 more seconds to finish a run; then everyone is back at the start, the one with the worst best time is
-- out, all times are wiped and the next round starts together, until one is left. See vault/Design/Live Mode.md.
-- The server decides everything: times come from the checker (supabase/functions/live) that skis each run
-- again, cuts go by the clock here. Nothing runs in the background: whoever checks in moves the match on.
-- Safe to run again. After schema.sql.

create table if not exists public.live_tracks (id text primary key, track text not null, day date);
alter table public.live_tracks add column if not exists gold real not null default 26; -- its gold time (s): sets how long a round is
create table if not exists public.live_queue (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  since timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create table if not exists public.live_rooms (
  id text primary key,
  quick boolean not null,
  host uuid,
  map text not null,
  track text not null,
  created_at timestamptz not null default now(),
  starts_at timestamptz,        -- null: a lobby, waiting for its host
  cuts timestamptz[],           -- when each round ends; set at the start
  done int not null default 0,  -- cuts made
  ended_at timestamptz,
  next text                     -- the lobby for a rematch
);
create table if not exists public.live_players (
  room text not null references public.live_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  slot int not null,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  loadout jsonb,
  run int not null default 0,         -- which try they're on, and what they pressed so far (for the others to see)
  inputs int[] not null default '{}',
  gates int not null default 0,       -- the most gates in one try, as their game says: only splits ties without a time
  best double precision,              -- this round's, from the checker
  best_at timestamptz,
  finished int not null default 0,
  ticks bigint not null default 0,    -- checked runs together
  hashes text[] not null default '{}',
  place int,
  out_at timestamptz,
  why text,                           -- cut, left
  coins int not null default 0,
  globes int not null default 0,
  primary key (room, user_id),
  unique (room, slot)
);
alter table public.live_players add column if not exists top double precision; -- the best of the whole match (shown at the end)
alter table public.live_players add column if not exists set_off int;          -- when this try set off, ms after the match's start (their game says)
alter table public.live_players add column if not exists piece text;           -- the piece of the set it gave …
alter table public.live_players add column if not exists points int not null default 0; -- … or how far it got them towards one
create index if not exists live_players_user on public.live_players (user_id);
-- A party: a lobby whose people look for a public match together (is_party; other lobbies are for a private match).
alter table public.live_rooms add column if not exists is_party boolean not null default false;
alter table public.live_queue add column if not exists party text;          -- the lobby they're waiting with
alter table public.live_rooms add column if not exists seeking timestamptz; -- a lobby looking for a public match
alter table public.live_rooms add column if not exists found text;          -- … and the match it got
alter table public.live_players add column if not exists party text;        -- the lobby they came from (to go back to)
alter table public.live_players add column if not exists prize text; -- why the prizes were small or none: half, party, few, new, limit, botlimit (null: whole ones)
alter table public.live_players add column if not exists came int not null default 0; -- rounds that were over when they joined (live_late)
alter table public.live_tracks add column if not exists name text;         -- (for choosing one)
-- A private match belongs to the supporter who made it: they're its host whenever they're there. Friends need nothing.
alter table public.live_rooms add column if not exists owner uuid;
alter table public.live_rooms add column if not exists pace text not null default 'normal'; -- how long its rounds are: short, normal or long
create table if not exists public.live_watchers ( -- watching a private match
  room text not null references public.live_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (room, user_id)
);
alter table public.live_watchers enable row level security; -- no policies: only through the functions below
revoke all on public.live_watchers from anon, authenticated;
-- Chat in a match (src/live/chat.ts). Goes with its match, a day later at most.
create table if not exists public.live_chat (
  id bigint generated always as identity primary key,
  room text not null references public.live_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  text text not null,
  at timestamptz not null default now()
);
create index if not exists live_chat_room on public.live_chat (room, id);
alter table public.live_chat add column if not exists raw text; -- as typed, when words were taken out: only for reports
-- Reports of what someone said (live_report), with a copy of their messages of that match. Nothing happens by itself:
-- npm run reports lists them, and --chat-ban or --chat-ok deals with them (which deletes them).
create table if not exists public.chat_reports (
  reporter uuid not null references public.profiles(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  room text not null,
  messages jsonb not null,
  at timestamptz not null default now(),
  primary key (reporter, target, room)
);
alter table public.profiles add column if not exists chat_ban timestamptz; -- can't chat until then
alter table public.live_chat enable row level security;
alter table public.chat_reports enable row level security;
revoke all on public.live_chat, public.chat_reports from anon, authenticated;
-- (live_log and live_log_players, what's kept of each match, are in schema.sql: the titles read them.)
create table if not exists public.live_waits ( -- each time someone looked for a public match
  day date not null,
  seconds int not null,
  matched boolean not null,         -- false: they gave up
  party boolean not null
);
create index if not exists live_waits_day on public.live_waits (day);
alter table public.live_waits enable row level security;
revoke all on public.live_waits from anon, authenticated;
alter table public.live_rooms add column if not exists log bigint; -- its row in live_log
-- Counting never gets in the way of playing: if it fails, it's left out.
create or replace function public.live_note(p_room text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
  n bigint;
begin
  select * into r from live_rooms where id = p_room;
  if r.id is null or r.log is not null or r.starts_at is null or r.starts_at > now() then return; end if;
  insert into live_log (room, day, at, quick, map, people, bots, rounds, seconds, messages)
    select r.id, (r.starts_at at time zone 'America/New_York')::date, r.starts_at, r.quick, r.map, count(p.person), count(p.bot), r.done,
      extract(epoch from r.ended_at - r.starts_at)::int, (select count(*) from live_chat where room = r.id)
    from live_players p where p.room = r.id having count(p.person) > 0 returning id into n;
  if n is null then return; end if;
  insert into live_log_players (match, user_id, place, gone, tries, finished, top, coins, piece, party, filled, played)
    select n, person, place, case when why = 'left' then case when out_at - seen_at > interval '40 seconds' then 'lost' else 'left' end when r.ended_at is null then 'lost' end,
      run, finished, top, coins, piece, party is not null,
      case when joined_at >= r.starts_at then came + 1 end, (live_share(came, out_at, r.cuts, r.done))[1]
    from live_players where room = r.id and person is not null;
  update live_rooms set log = n where id = r.id;
exception when others then
  raise warning 'live_note: %', sqlerrm;
end
$$;
alter table public.live_waits add column if not exists filled boolean not null default false; -- into a match that was running already
create or replace function public.live_waited() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  got boolean;
  late boolean;
begin
  got := exists (select 1 from live_players p join live_rooms r on r.id = p.room where p.user_id = old.user_id and r.quick and p.joined_at >= old.since);
  late := exists (select 1 from live_players p join live_rooms r on r.id = p.room where p.user_id = old.user_id and r.quick and p.joined_at >= old.since and r.starts_at < p.joined_at);
  insert into live_waits (day, seconds, matched, party, filled)
    values ((old.since at time zone 'America/New_York')::date, greatest(0, extract(epoch from (case when got then now() else old.seen_at end) - old.since))::int, got, old.party is not null, late);
  return null;
exception when others then
  return null;
end
$$;
drop trigger if exists live_waited on public.live_queue;
create trigger live_waited after delete on public.live_queue for each row execute function public.live_waited();

-- Bots fill a public match when too few people turn up (user, 2026-12-30). They're players without a profile: `bot` is
-- their number, user_id a made-up one. `person` is the real player, so an account's rows still go with it.
-- Their runs are ready-made (live-bots.sql) and handed out as time goes by: nothing runs for them.
create table if not exists public.live_bots (n int primary key, name text not null, loadout jsonb);
create table if not exists public.live_lines ( -- runs for a mountain, the fastest is n 0
  map text not null, track text not null, n int not null, time double precision not null, ticks int not null, inputs int[] not null, primary key (map, n)
);
alter table public.live_players add column if not exists bot int;
alter table public.live_players add column if not exists person uuid generated always as (case when bot is null then user_id end) stored references public.profiles(id) on delete cascade;
alter table public.live_players drop constraint if exists live_players_user_id_fkey;
alter table public.live_players add column if not exists line int;           -- a bot: which run it's on, or on next …
alter table public.live_players add column if not exists bot_at timestamptz; -- … when that sets off (null: to be picked) …
alter table public.live_players add column if not exists bot_on boolean not null default false; -- … and whether it has
create index if not exists live_players_person on public.live_players (person);
alter table public.live_bots enable row level security; -- no policies: only through the functions below
alter table public.live_lines enable row level security;
revoke all on public.live_bots, public.live_lines from anon, authenticated;
alter table public.live_tracks enable row level security; -- no policies: only through the functions below
alter table public.live_queue enable row level security;
alter table public.live_rooms enable row level security;
alter table public.live_players enable row level security;
revoke all on public.live_tracks, public.live_queue, public.live_rooms, public.live_players from anon, authenticated;

-- The numbers of a match (seconds unless it says otherwise).
create or replace function public.live_rule(p text) returns int language sql immutable as $$
  select case p
    when 'min' then 3          -- players to start: real ones, never bots (user, 2026-12-30). Also what full prizes need
    when 'pair' then 2         -- … a public match goes with this many once one of them has waited 'alone' (user, 2026-12-31)
    when 'max' then 8
    when 'private' then 16     -- … in a private match
    when 'watch' then 8        -- people watching one
    when 'pairs' then 6        -- with more than 'max' players, two are out at a time until this many are left (user, 2026-12-30)
    when 'load' then 640       -- how much may run at once (live_load): 10 full public matches
    when 'again' then 30       -- after someone said no to an invite, until they can be invited again
    when 'party' then 4        -- friends who can look for a public match together
    when 'gather' then 25      -- from a match being found to its start (more can join, everyone loads the mountain)
    when 'host' then 12        -- from the host pressing start (everyone loads the mountain)
    when 'first' then 75       -- the first round
    when 'length' then 300     -- the last cut, about: later if the rounds would get too short for a run (live_round)
    when 'gap' then 60         -- the other rounds, at most (fewer players: a shorter match)
    when 'rest' then 10        -- from a round's time being up to the next start (the two below are part of it)
    when 'grace' then 3        -- the last chance: a run over the line this late still counts
    when 'check' then 2        -- … and it has this long to be checked; then someone is out
    when 'gone' then 20        -- not heard from: out of the lobby, or no longer watching
    when 'chat' then 5         -- messages someone can send in 10 seconds
    when 'drop' then 60        -- … out of a match that's running: long enough to come back from a lost connection
    when 'paid' then 5         -- matches a day that pay
    when 'botpaid' then 3      -- … and matches mostly against bots, which pay half the coins and half the way to a piece
    when 'late' then 8         -- into a match that's running: seconds to get there, on top of time for a run (live_late)
    when 'alone' then 45       -- too few for a normal match (two people, or one party): how long until they go with bots
    when 'fill' then 8         -- bots fill a public match up to this many. People who still come take a bot's place
    when 'hold' then 9         -- too few real people left this close to the start: it's put off (live_settle)
    when 'globes' then 9       -- globes a day from matches
    when 'piece' then 100      -- points for a piece of the set, without winning (live_points)
  end
$$;
-- How long a round is after the first, with this many players on a mountain with this gold time: always enough for a new time.
-- p_pace: what a private match's host picked. Short is still long enough for a try.
drop function if exists public.live_round(int, real);
create or replace function public.live_round(p_players int, p_gold real, p_pace text) returns int language sql immutable as $$
  select case p_pace when 'short' then round(1.7 * p_gold)::int else round(case p_pace when 'long' then 1.5 else 1 end
    * least(live_rule('gap'), greatest(round(1.7 * p_gold)::int, (live_rule('length') - live_rule('first')) / greatest(1, p_players - 2) - live_rule('rest'))))::int end
$$;
-- How many are out at the end of a round, and how many rounds a match has.
create or replace function public.live_outs(p_players int, p_left int) returns int language sql immutable as $$
  select case when p_players > live_rule('max') and p_left > live_rule('pairs') then 2 else 1 end
$$;
create or replace function public.live_rounds(p_players int) returns int language sql immutable as $$
  select p_players - 1 - case when p_players > live_rule('max') then (p_players - live_rule('pairs') + 1) / 2 else 0 end
$$;
create or replace function public.live_first(p_pace text) returns int language sql immutable as $$
  select case p_pace when 'short' then 60 when 'long' then 110 else live_rule('first') end
$$;
-- About how many minutes a match with this many players takes.
create or replace function public.live_mins(p_players int, p_gold real, p_pace text) returns int language sql immutable as $$
  select greatest(1, round((live_first(p_pace) + (live_rounds(p_players) - 1) * (live_rule('rest') + live_round(live_rounds(p_players) + 1, p_gold, p_pace))) / 60.0)::int)
$$;
-- What's running right now: everyone in a match is sent everyone else, so a match counts players × (people playing + watching).
create or replace function public.live_load() returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(n * (h + w)), 0)::int from (
    select count(*) as n, count(p.person) as h, (select count(*) from live_watchers x where x.room = r.id and x.seen_at > now() - interval '20 seconds') as w
    from live_rooms r join live_players p on p.room = r.id
    where r.starts_at is not null and r.ended_at is null and p.seen_at > now() - interval '30 seconds' group by r.id) l
$$;
-- Coins and free globes by place. Third place, and second's second globe, only with 5 or more.
create or replace function public.live_coins(p_place int, p_players int) returns int language sql immutable as $$
  select case when p_place = 1 then 500 when p_place = 2 then 300 when p_place = 3 and p_players >= 5 then 200 else 75 end
$$;
create or replace function public.live_globes(p_place int, p_players int) returns int language sql immutable as $$
  select case when p_place = 1 then 3 when p_place = 2 then case when p_players >= 5 then 2 else 1 end when p_place = 3 and p_players >= 5 then 1 else 0 end
$$;
-- Towards the next piece of the set. A win gives one at once; the others get there in 5 or 6 matches.
create or replace function public.live_points(p_place int, p_players int) returns int language sql immutable as $$
  select case when p_place = 2 then 30 when p_place = 3 and p_players >= 5 then 20 else 15 end
$$;
create table if not exists public.live_progress (user_id uuid primary key references public.profiles(id) on delete cascade, points int not null default 0);
alter table public.live_progress enable row level security; -- no policies: only through the functions below
revoke all on public.live_progress from anon, authenticated;

create or replace function public.live_new(p_quick boolean, p_host uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- nothing that looks like something else
  code text;
  m live_tracks%rowtype;
  made boolean := random() < 0.5; -- half on new mountains, half on past ones
begin
  perform live_note(id) from live_rooms where log is null and starts_at < now() - interval '30 minutes'; -- (left by everyone: nobody was there to end them)
  delete from live_rooms where created_at < now() - interval '1 day';
  select * into m from live_tracks where day is null or day < closed_day()
    order by ((day is null) = made) desc, random() limit 1;
  if m.id is null then raise exception 'no mountains'; end if;
  loop
    code := (select string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') from generate_series(1, 5));
    exit when not exists (select 1 from live_rooms where id = code);
  end loop;
  insert into live_rooms (id, quick, host, map, track) values (code, p_quick, p_host, m.id, m.track);
  return code;
end
$$;

create or replace function public.live_add(p_room text, p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into live_players (room, user_id, slot)
    select p_room, p_user, (select min(n) from generate_series(0, live_rule('private') - 1) n where not exists (select 1 from live_players where room = p_room and slot = n))
  on conflict (room, user_id) do nothing
$$;

-- Prizes, once, when it's over. Only quick matches pay (friends could take turns winning), only with a time
-- set, and only if at least 3 who set a time have skied on an earlier day (nobody farms with fresh accounts).
-- The rounds someone played, of how many up to where they got: {5, 7} for a win after joining in round 3. Their prizes are that
-- share of what the place gives (user, 2026-12-31: "it should depend on how many rounds you actually played").
create or replace function public.live_share(p_came int, p_out timestamptz, p_cuts timestamptz[], p_done int) returns int[] language sql immutable as $$
  select array[k - p_came, k] from (select greatest(p_came + 1, least(p_done, (select count(*) from unnest(p_cuts) c where p_out is null or c <= p_out)::int)) as k) x
$$;
create or replace function public.live_pay(p_room text) returns void
language plpgsql security definer set search_path = public as $$
declare
  p live_players%rowtype;
  n int;
  g int;
  c int;
  won text;
  pts int;
  part int[];
  share double precision; -- of the rounds: less than 1 for someone who joined late
  r live_rooms%rowtype;
  half boolean; -- too few real people: mostly against bots …
  solo boolean; -- … or only one party
  note text;
  bots boolean := exists (select 1 from live_players where room = p_room and bot is not null);
  known int;
begin
  select * into r from live_rooms where id = p_room;
  if not r.quick then return; end if;
  select count(*) into known from live_players l where room = p_room and top is not null
      and exists (select 1 from run_stats s where s.user_id = l.user_id and s.finished and s.day < today_et());
  -- (three friends in a party against bots aren't racing others either)
  solo := bots and known >= live_rule('min') and (select count(distinct coalesce(party, user_id::text)) from live_players where room = p_room and person is not null and top is not null) < 2;
  half := known < live_rule('min') or solo;
  if half and not bots then
    update live_players set prize = 'few' where room = p_room and top is not null;
    return;
  end if;
  select count(*) into n from live_players where room = p_room and top is not null;
  for p in select * from live_players where room = p_room and top is not null and person is not null order by user_id loop
    perform 1 from profiles where id = p.user_id for update;
    part := live_share(p.came, p.out_at, r.cuts, r.done);
    share := part[1]::float / part[2];
    c := 0;
    g := 0;
    note := null;
    if half then -- mostly against bots: half the coins and half the way to a piece, no globes, a few times a day
      if not exists (select 1 from run_stats s where s.user_id = p.user_id and s.finished and s.day < today_et()) then note := 'new';
      elsif (select count(*) from coin_log where user_id = p.user_id and day = today_et() and reason like 'livebots %') >= live_rule('botpaid') then note := 'botlimit';
      else
        c := give_coins(p.user_id, today_et(), 'livebots ' || p_room, round(live_coins(p.place, n) / 2 * share)::int);
        note := case when solo then 'party' else 'half' end;
      end if;
    elsif (select count(*) from coin_log where user_id = p.user_id and day = today_et() and reason like 'live %') >= live_rule('paid') then note := 'limit';
    else
      c := give_coins(p.user_id, today_et(), 'live ' || p_room, round(live_coins(p.place, n) * share)::int);
    end if;
    update live_players set prize = note where room = p_room and user_id = p.user_id;
    continue when c = 0;
    if not half then
      g := greatest(0, least(floor(live_globes(p.place, n) * share)::int, live_rule('globes')
        - (select coalesce(sum(globes), 0) from coin_log where user_id = p.user_id and day = today_et() and reason like 'live %')));
    end if;
    if g > 0 then
      update profiles set free_globes = free_globes + g where id = p.user_id;
      update coin_log set globes = g where user_id = p.user_id and day = today_et() and reason = 'live ' || p_room;
    end if;
    -- The next piece of the set: for a win, or once there are enough points.
    pts := 0;
    select l.item into won from live_items l where not exists (select 1 from owned_items o where o.user_id = p.user_id and o.item = l.item) order by l.ord limit 1;
    if won is not null and (p.place > 1 or share < 1 or half) then -- (a win that wasn't the whole match, or against bots: part of the way to a piece)
      pts := greatest(1, round((case when p.place = 1 then live_rule('piece') else live_points(p.place, n) end * share * case when half then 0.5 else 1 end)::numeric)::int);
      insert into live_progress (user_id, points) values (p.user_id, pts) on conflict (user_id) do update set points = live_progress.points + pts;
      update live_progress set points = points - live_rule('piece') where user_id = p.user_id and points >= live_rule('piece');
      if not found then won := null; end if;
    end if;
    if won is not null then insert into owned_items (user_id, item, how) values (p.user_id, won, 'live') on conflict do nothing; end if;
    update live_players set coins = c, globes = g, piece = won, points = pts where room = p_room and user_id = p.user_id;
  end loop;
end
$$;

-- The first ticks of a run.
create or replace function public.live_part(p int[], p_ticks int) returns int[] language plpgsql immutable as $$
declare
  left_ int := p_ticks;
  i int := 1;
begin
  if p_ticks <= 0 then return '{}'; end if;
  while i < cardinality(p) loop
    if p[i + 1] >= left_ then return p[1:i] || left_; end if;
    left_ := left_ - p[i + 1];
    i := i + 2;
  end loop;
  return p;
end
$$;
-- The bots of a match, up to this moment: set off, over the line, and off again after a breather. What they press is known
-- 1.5 s ahead, so nobody's game has to guess. The first two left pick from their fastest runs, each one after that from
-- slower ones (user, 2026-12-30), so it gets harder as bots go out. Called with the room locked.
create or replace function public.live_drive(p_room text, p_upto timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
  b live_players%rowtype;
  l live_lines%rowtype;
  began timestamptz;
  up timestamptz;
  over_ timestamptz;
  ahead int := 0; -- bots before this one
begin
  select * into r from live_rooms where id = p_room;
  up := r.cuts[r.done + 1];
  if up is null then return; end if;
  began := case when r.done = 0 then r.starts_at else r.cuts[r.done] + live_rule('rest') * interval '1 second' end;
  for b in select * from live_players where room = p_room and bot is not null and out_at is null order by slot loop
    loop
      if b.bot_at is null then
        b.bot_at := began + (0.05 + random() * 0.4) * interval '1 second';
        b.bot_on := false;
        b.line := live_pick(p_room, r.map, b.user_id, ahead, b.line, true);
      end if;
      exit when b.line is null or p_upto < b.bot_at;
      select * into l from live_lines where map = r.map and n = b.line;
      exit when l.map is null;
      if not b.bot_on then
        b.bot_on := true;
        b.run := b.run + 1;
        b.set_off := round(extract(epoch from b.bot_at - r.starts_at) * 1000);
      end if;
      over_ := b.bot_at + l.ticks * interval '1 second' / 60;
      b.inputs := live_part(l.inputs, ceil((extract(epoch from p_upto - b.bot_at) + 1.5) * 60)::int);
      b.gates := greatest(b.gates, least(5, floor(5 * extract(epoch from p_upto - b.bot_at) * 60 / l.ticks))::int);
      exit when p_upto < over_;
      if over_ <= up + live_rule('grace') * interval '1 second' then
        b.finished := b.finished + 1;
        b.top := least(b.top, l.time);
        if b.best is null or l.time < b.best then b.best := l.time; b.best_at := over_; end if;
      end if;
      b.bot_at := over_ + (2.6 + random() * 1.5) * interval '1 second';
      b.bot_on := false;
      if b.bot_at > up then b.bot_at := 'infinity'; end if; -- the time is up: no new try
      b.line := live_pick(p_room, r.map, b.user_id, ahead, b.line, false);
      update live_players set line = b.line where room = p_room and user_id = b.user_id;
    end loop;
    update live_players set bot_at = b.bot_at, bot_on = b.bot_on, line = b.line, run = b.run, set_off = b.set_off, inputs = b.inputs, gates = b.gates,
      finished = b.finished, top = b.top, best = b.best, best_at = b.best_at where room = p_room and user_id = b.user_id;
    ahead := ahead + 1;
  end loop;
end
$$;
-- Which run a bot does next: one of five, not its last one and rather not one another bot is on.
create or replace function public.live_pick(p_room text, p_map text, p_bot uuid, p_ahead int, p_last int, p_first boolean) returns int
language sql volatile security definer set search_path = public as $$
  with s as (select least((select greatest(0, max(n) - 4) from live_lines where map = p_map), case when p_ahead < 2 then 0 else 2 + (p_ahead - 1) * 4 end + case when p_first then 1 else 0 end) as at)
  select n from live_lines, s where map = p_map and n between s.at and s.at + 4 and n is distinct from p_last
    order by exists (select 1 from live_players where room = p_room and bot is not null and out_at is null and user_id <> p_bot and line = n), random() limit 1
$$;
-- Bots into a match that hasn't started.
create or replace function public.live_fill(p_room text, p_n int) returns void
language plpgsql security definer set search_path = public as $$
declare
  b live_bots%rowtype;
begin
  for b in select * from live_bots order by random() limit greatest(0, p_n) loop
    insert into live_players (room, user_id, slot, bot, loadout, seen_at)
      select p_room, ('00000000-0000-4000-b000-' || lpad(b.n::text, 12, '0'))::uuid,
        (select min(n) from generate_series(0, live_rule('private') - 1) n where not exists (select 1 from live_players where room = p_room and slot = n)), b.n, b.loadout, 'infinity';
  end loop;
end
$$;

-- How many more real people a match needs before it may start.
create or replace function public.live_need(p_room text) returns int
language sql stable security definer set search_path = public as $$
  select greatest(0, live_rule('pair') - count(*))::int from live_players where room = p_room and bot is null and seen_at > now() - live_rule('gone') * interval '1 second'
$$;

-- Bring a match up to date: who's gone, which rounds are done, whether it's over.
create or replace function public.live_settle(p_room text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
  alive int;
  who uuid;
  gone interval := live_rule('gone') * interval '1 second';
  len int;
  outs int;
begin
  select * into r from live_rooms where id = p_room for update;
  if r.id is null or r.ended_at is not null then return; end if;
  delete from live_watchers where room = p_room and seen_at < now() - gone;
  if r.starts_at is null then
    delete from live_players where room = p_room and seen_at < now() - gone;
    if r.host is distinct from r.owner and (exists (select 1 from live_players where room = p_room and user_id = r.owner) or exists (select 1 from live_watchers where room = p_room and user_id = r.owner)) then
      update live_rooms set host = r.owner where id = p_room;
    elsif not exists (select 1 from live_players where room = p_room and user_id = r.host) and not exists (select 1 from live_watchers where room = p_room and user_id = r.host) then
      update live_rooms set host = (select user_id from live_players where room = p_room order by joined_at, slot limit 1) where id = p_room;
    end if;
    return;
  end if;
  -- People left, or never turned up: a public match doesn't start with fewer than 3 real ones. It waits, and whoever queues next joins it.
  if r.quick and r.cuts is null and now() > r.starts_at - live_rule('hold') * interval '1 second' and live_need(p_room) > 0 then
    delete from live_players where room = p_room and bot is null and seen_at < now() - live_rule('drop') * interval '1 second';
    update live_rooms set starts_at = now() + live_rule('gather') * interval '1 second' where id = p_room;
    return;
  end if;
  if now() < r.starts_at then return; end if;
  if r.cuts is null then
    alive := (select count(*) from live_players where room = p_room);
    alive := live_rounds(alive) + 1;
    len := live_round(alive, (select gold from live_tracks where id = r.map), r.pace);
    r.cuts := array(select r.starts_at + (live_first(r.pace) + (live_rule('rest') + len) * k) * interval '1 second' from generate_series(0, alive - 2) k order by k);
    update live_rooms set cuts = r.cuts where id = p_room;
  end if;
  loop
    alive := (select count(*) from live_players where room = p_room and out_at is null);
    exit when alive <= 1;
    select user_id into who from live_players where room = p_room and out_at is null and bot is null and greatest(seen_at, r.starts_at) < now() - live_rule('drop') * interval '1 second' order by seen_at limit 1;
    if who is not null then
      update live_players set out_at = now(), why = 'left', place = alive where room = p_room and user_id = who;
      continue;
    end if;
    -- Only bots left: it's over, the best of them wins.
    if not exists (select 1 from live_players where room = p_room and out_at is null and bot is null) then
      with o as (select user_id, row_number() over (order by best nulls last, slot) as k from live_players where room = p_room and out_at is null)
      update live_players p set place = o.k, out_at = case when o.k > 1 then now() end from o where p.room = p_room and p.user_id = o.user_id;
      alive := 1;
      exit;
    end if;
    if r.done < coalesce(array_length(r.cuts, 1), 0) then perform live_drive(p_room, least(now(), r.cuts[r.done + 1] + live_rule('grace') * interval '1 second')); end if;
    exit when r.done >= coalesce(array_length(r.cuts, 1), 0) or now() < r.cuts[r.done + 1] + (live_rule('grace') + live_rule('check')) * interval '1 second';
    -- The worst best is out; no time at all is worse than any. The same time: whoever set it later.
    outs := live_outs((select count(*) from live_players where room = p_room)::int, alive);
    with o as (select user_id, row_number() over (order by best desc nulls first, case when best is null then gates end, best_at desc, joined_at desc, slot desc) as k
      from live_players where room = p_room and out_at is null)
    update live_players p set out_at = now(), why = 'cut', place = alive + 1 - o.k from o where p.room = p_room and p.user_id = o.user_id and o.k <= outs;
    r.done := r.done + 1;
    update live_rooms set done = r.done where id = p_room;
    -- The rest start again from nothing.
    update live_players set best = null, best_at = null, gates = 0, inputs = '{}', set_off = null, bot_at = null, bot_on = false where room = p_room and out_at is null;
  end loop;
  if alive <= 1 then
    update live_players set place = 1 where room = p_room and out_at is null;
    update live_rooms set ended_at = now() where id = p_room;
    perform live_pay(p_room);
    perform live_note(p_room);
  end if;
end
$$;

-- Waiting for a quick match: call every few seconds while you wait. {waiting} or {room, map}, once there's one.
create or replace function public.live_put(p_code text, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare
  q record;
begin
  update live_rooms set found = p_code, seeking = null where id = p_key;
  for q in select user_id, party from live_queue where coalesce(party, user_id::text) = p_key order by since loop
    perform live_add(p_code, q.user_id);
    update live_players set party = q.party where room = p_code and user_id = q.user_id;
  end loop;
  delete from live_queue where coalesce(party, user_id::text) = p_key;
  -- People take the bots' places.
  delete from live_players p where p.room = p_code and p.bot is not null and p.user_id in (select user_id from live_players where room = p_code and bot is not null
    order by slot desc limit (select greatest(0, count(*) - live_rule('fill')) from live_players where room = p_code));
end
$$;

-- Seconds until a party goes with only bots, if nobody else comes: counted from the last one who did.
create or replace function public.live_alone() returns int
language sql stable security definer set search_path = public as $$
  select greatest(0, ceil(live_rule('alone') - extract(epoch from now() - max(since))))::int from live_queue
$$;
-- A party (or one person) into a match that's running, in place of its worst bots (user, 2026-12-31): only while no more than half
-- its rounds are over, with time left in this one to get there and finish a run, and never one they've been in. Called with
-- the queue's lock. They get slots nobody had, so the others' games don't take them for the bot.
create or replace function public.live_late(p_key text, p_n int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
  q record;
  code text;
  top_ int; -- the highest slot anyone had
begin
  for code in select id from live_rooms where quick and ended_at is null and cuts is not null and starts_at > now() - interval '15 minutes'
      and done * 2 <= cardinality(cuts) order by done, starts_at loop
    perform live_settle(code);
    select * into r from live_rooms where id = code for update;
    continue when r.id is null or r.ended_at is not null or r.done * 2 > cardinality(r.cuts);
    continue when r.cuts[r.done + 1] < now() + (live_rule('late') + 1.4 * (select gold from live_tracks where id = r.map)) * interval '1 second';
    continue when (select count(*) from live_players where room = code and bot is not null and out_at is null) < p_n;
    continue when not exists (select 1 from live_players where room = code and bot is null and out_at is null and seen_at > now() - live_rule('gone') * interval '1 second');
    continue when exists (select 1 from live_players p join live_queue w on w.user_id = p.user_id where p.room = code and coalesce(w.party, w.user_id::text) = p_key);
    continue when live_load() + p_n * live_rule('max') > live_rule('load');
    top_ := (select max(slot) from live_players where room = code);
    delete from live_players where room = code and user_id in (select user_id from live_players where room = code and bot is not null and out_at is null
      order by best desc nulls first, slot desc limit p_n);
    for q in select user_id, party from live_queue where coalesce(party, user_id::text) = p_key order by since loop
      insert into live_players (room, user_id, slot, party, came) values (code, q.user_id, top_ + 1, q.party, r.done);
      top_ := top_ + 1;
    end loop;
    update live_rooms set found = code, seeking = null where id = p_key;
    delete from live_queue where coalesce(party, user_id::text) = p_key;
    return true;
  end loop;
  return false;
end
$$;
-- Puts everyone waiting into matches, a party always together. A match is never one party alone: prizes are for
-- racing others. The queue's lock comes first, before any room is locked (here and wherever this is called).
create or replace function public.live_match() returns void
language plpgsql security definer set search_path = public as $$
declare
  u record;
  code text;
  keys text[] := '{}';
  total int := 0;
  bots int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('live_queue'));
  delete from live_queue where seen_at < now() - case when party is null then 10 else 20 end * interval '1 second';
  for u in select coalesce(party, user_id::text) as k, count(*)::int as n from live_queue group by 1 order by min(since) loop
    -- One about to start, with room?
    select r.id into code from live_rooms r where r.quick and r.ended_at is null and r.starts_at > now() + interval '8 seconds'
      and (select count(person) from live_players where room = r.id) + u.n <= live_rule('max') order by r.starts_at limit 1;
    if code is not null then
      perform live_put(code, u.k);
    elsif total + u.n <= live_rule('max') then
      keys := keys || u.k;
      total := total + u.n;
    end if;
  end loop;
  -- Too few for a match of their own right away: into one that's running, if there is one.
  if total > 0 and total < live_rule('min') then
    for u in select coalesce(party, user_id::text) as k, count(*)::int as n from live_queue where coalesce(party, user_id::text) = any(keys) group by 1 order by min(since) loop
      if live_late(u.k, u.n) then
        keys := array_remove(keys, u.k);
        total := total - u.n;
      end if;
    end loop;
  end if;
  if total < live_rule('pair') then return; end if; -- (nobody plays only bots)
  -- Two people: once the first of them has waited a while for a third.
  if total < live_rule('min') and ((select min(since) from live_queue) > now() - live_rule('alone') * interval '1 second' or not exists (select 1 from live_lines)) then return; end if;
  if cardinality(keys) < 2 and (live_alone() > 0 or not exists (select 1 from live_lines)) then return; end if; -- (one party: others get a while to turn up)
  bots := greatest(0, live_rule('fill') - total); -- they take the empty places, on a mountain they can ski
  if live_load() + (total + bots) * total > live_rule('load') then return; end if; -- (full: they wait until a match ends)
  code := live_new(true, null);
  if bots > 0 then
    update live_rooms r set map = t.id, track = t.track from (select id, track from live_tracks t where (day is null or day < closed_day())
      and exists (select 1 from live_lines l where l.map = t.id and l.track = t.track) order by random() limit 1) t where r.id = code;
    if not exists (select 1 from live_rooms r join live_lines l on l.map = r.map and l.track = r.track where r.id = code) then
      bots := 0; -- (their runs are for older versions of the mountains)
      if cardinality(keys) < 2 or total < live_rule('min') then
        delete from live_rooms where id = code;
        return;
      end if;
    end if;
  end if;
  for u in select unnest(keys) as k loop perform live_put(code, u.k); end loop;
  perform live_fill(code, bots);
  update live_rooms set starts_at = now() + live_rule('gather') * interval '1 second' where id = code;
end
$$;

-- Looking for a public match on your own: every 2.5 s until there's a room.
create or replace function public.live_wait() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  code text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where id = uid and name is not null) then return json_build_object('error', 'name'); end if;
  perform pg_advisory_xact_lock(hashtext('live_queue'));
  for i in 1..2 loop
    -- Put in one already (someone else's check-in made it)?
    select r.id into code from live_players p join live_rooms r on r.id = p.room
      where p.user_id = uid and p.out_at is null and r.quick and r.ended_at is null and greatest(r.starts_at, p.joined_at) > now() - interval '20 seconds' order by r.starts_at desc limit 1;
    exit when code is not null or i = 2;
    insert into live_queue (user_id) values (uid) on conflict (user_id) do update set seen_at = now(), party = null;
    perform live_match();
  end loop;
  if code is null then return json_build_object('waiting', (select count(*) from live_queue), 'busy', live_load() + 24 > live_rule('load')); end if;
  delete from live_queue where user_id = uid;
  return (select json_build_object('room', id, 'map', map, 'in', extract(epoch from starts_at - now()), 'late', case when starts_at < now() then done + 1 end) from live_rooms where id = code);
end
$$;

-- A lobby's host has it look for a public match, all of them together, or stop looking.
create or replace function public.live_seek(p_room text, p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('live_queue'));
  perform live_settle(p_room);
  select * into r from live_rooms where id = p_room for update;
  if r.id is null or not r.is_party or r.host is distinct from auth.uid() or r.starts_at is not null then return json_build_object('error', 'host'); end if;
  delete from live_queue where party = p_room;
  update live_rooms set seeking = case when p_on then now() end, found = null where id = p_room;
  if p_on then
    insert into live_queue (user_id, party) select user_id, p_room from live_players where room = p_room
      on conflict (user_id) do update set seen_at = now(), since = now(), party = p_room;
    perform live_match();
  end if;
  return json_build_object('ok', true);
end
$$;
create or replace function public.live_unwait() returns void
language sql security definer set search_path = public as $$ delete from live_queue where user_id = auth.uid() $$;

-- Your way to the set: how many pieces you have, and points (of how many) towards the next.
create or replace function public.live_mine() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('had', (select count(*) from live_items join owned_items using (item) where user_id = auth.uid()),
    'points', coalesce((select points from live_progress where user_id = auth.uid()), 0), 'of', live_rule('piece'))
$$;
-- How busy it is: people waiting, and people in a match. set: your way to the set.
create or replace function public.live_now() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('waiting', (select count(*) from live_queue where seen_at > now() - interval '10 seconds'),
    'playing', (select count(person) from live_players p join live_rooms r on r.id = p.room
      where r.starts_at is not null and r.ended_at is null and p.out_at is null and p.seen_at > now() - interval '20 seconds'),
    'set', live_mine())
$$;

-- A lobby for friends: its code. p_party: to look for a public match together (free); otherwise for a private match,
-- which takes the supporter pack to make (user, 2026-12-30), but not to join.
drop function if exists public.live_create();
create or replace function public.live_create(p_party boolean default false) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  code text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where id = uid and name is not null) then return json_build_object('error', 'name'); end if;
  if not coalesce(p_party, false) and not is_supporter(uid) then return json_build_object('error', 'supporter'); end if;
  -- One lobby at a time: any other with nobody else in it goes.
  delete from live_rooms r where r.host = uid and not r.quick and r.starts_at is null and not exists (select 1 from live_players where room = r.id and user_id <> uid)
    and not exists (select 1 from live_watchers where room = r.id and user_id <> uid) and r.created_at < now() - interval '2 seconds';
  if (select count(*) from live_rooms where host = uid and created_at > now() - interval '1 hour') >= 20 then return json_build_object('error', 'limit'); end if;
  code := live_new(false, uid);
  update live_rooms set is_party = coalesce(p_party, false), owner = case when not coalesce(p_party, false) then uid end where id = code;
  perform live_add(code, uid);
  return json_build_object('room', code);
end
$$;

-- Into a match by its code (the lobby link), or back into yours. {room, lobby (not started yet), watch, map, track} or {error}.
-- A private match that has started or is full can still be watched.
create or replace function public.live_join(p_room text) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r live_rooms%rowtype;
  watch boolean := false;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform live_settle(upper(p_room));
  select * into r from live_rooms where id = upper(p_room) for update;
  if r.id is null then return json_build_object('error', 'gone'); end if;
  if not exists (select 1 from live_players where room = r.id and user_id = uid) then
    if not exists (select 1 from profiles where id = uid and name is not null) then return json_build_object('error', 'name', 'map', r.map, 'track', r.track); end if;
    if r.quick then return json_build_object('error', 'gone'); end if;
    if r.is_party then
      if r.starts_at is not null then return json_build_object('error', 'started'); end if;
      if (select count(*) from live_players where room = r.id) >= live_rule('party') then return json_build_object('error', 'full'); end if;
      perform live_add(r.id, uid);
    else
      watch := exists (select 1 from live_watchers where room = r.id and user_id = uid);
      if not watch and r.ended_at is not null then return json_build_object('error', 'gone'); end if;
      if not watch and r.starts_at is null and (select count(*) from live_players where room = r.id) < live_rule('private') then perform live_add(r.id, uid);
      elsif not watch and (select count(*) from live_watchers where room = r.id) >= live_rule('watch') then return json_build_object('error', 'full');
      else
        insert into live_watchers (room, user_id) values (r.id, uid) on conflict (room, user_id) do update set seen_at = now();
        watch := true;
      end if;
    end if;
  end if;
  return json_build_object('room', r.id, 'lobby', r.starts_at is null, 'watch', watch, 'map', r.map, 'track', r.track);
end
$$;

-- In a private lobby: watch, or play after all.
create or replace function public.live_role(p_room text, p_watch boolean) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r live_rooms%rowtype;
begin
  select * into r from live_rooms where id = p_room for update;
  if r.id is null or r.quick or r.is_party or r.starts_at is not null then return json_build_object('error', 'gone'); end if;
  if p_watch and exists (select 1 from live_players where room = p_room and user_id = uid) then
    if (select count(*) from live_watchers where room = p_room) >= live_rule('watch') then return json_build_object('error', 'full'); end if;
    insert into live_watchers (room, user_id) values (p_room, uid) on conflict do nothing;
    delete from live_players where room = p_room and user_id = uid;
  elsif not p_watch and exists (select 1 from live_watchers where room = p_room and user_id = uid) then
    if (select count(*) from live_players where room = p_room) >= live_rule('private') then return json_build_object('error', 'full'); end if;
    perform live_add(p_room, uid);
    delete from live_watchers where room = p_room and user_id = uid;
  end if;
  return json_build_object('ok', true);
end
$$;

-- What a private match's host can choose: the mountain ('random': any other) and how long the rounds are.
create or replace function public.live_maps() returns json
language sql stable security definer set search_path = public as $$
  select json_agg(json_build_object('id', id, 'name', name, 'day', day) order by day desc nulls first, name) from live_tracks where day is null or day < closed_day()
$$;
create or replace function public.live_set(p_room text, p_map text default null, p_pace text default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
  m live_tracks%rowtype;
begin
  perform live_settle(p_room);
  select * into r from live_rooms where id = p_room for update;
  if r.id is null or r.quick or r.is_party or r.host is distinct from auth.uid() or r.starts_at is not null then return json_build_object('error', 'host'); end if;
  if p_map is not null then
    select * into m from live_tracks where (day is null or day < closed_day()) and case when p_map = 'random' then id <> r.map else id = p_map end order by random() limit 1;
    if m.id is null then return json_build_object('error', 'map'); end if;
    update live_rooms set map = m.id, track = m.track where id = p_room;
  end if;
  if p_pace in ('short', 'normal', 'long') then update live_rooms set pace = p_pace where id = p_room; end if;
  return json_build_object('ok', true);
end
$$;

-- Inviting friends into a lobby. An invite lasts 2 minutes, and as long as the one who sent it is there.
create table if not exists public.live_invites (
  room text not null references public.live_rooms(id) on delete cascade,
  sender uuid not null references public.profiles(id) on delete cascade,
  friend uuid not null references public.profiles(id) on delete cascade,
  at timestamptz not null default now(),
  declined_at timestamptz, -- said no: can be asked again a little later
  primary key (room, friend)
);
create index if not exists live_invites_friend on public.live_invites (friend, at);
alter table public.live_invites enable row level security; -- no policies: only through the functions below
revoke all on public.live_invites from anon, authenticated;

-- Your friends who are online, to invite into this lobby: in, busy (in a match), invited, declined or free.
create or replace function public.live_pals(p_room text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('any', exists (select 1 from friends where accepted_at is not null and auth.uid() in (asker, friend)),
    'online', coalesce((select json_agg(json_build_object('name', p.name, 'title', p.title, 'state', case
        when exists (select 1 from live_players l where l.room = p_room and l.user_id = p.id) or exists (select 1 from live_watchers w where w.room = p_room and w.user_id = p.id) then 'in'
        when exists (select 1 from live_players l join live_rooms r on r.id = l.room where l.user_id = p.id and l.out_at is null and r.starts_at is not null and r.ended_at is null and l.seen_at > now() - interval '20 seconds') then 'busy'
        when i.declined_at > now() - live_rule('again') * interval '1 second' then 'declined'
        when i.declined_at is null and i.at > now() - interval '2 minutes' then 'invited' else 'free' end) order by lower(p.name))
      from friends f join profiles p on p.id = case when f.asker = auth.uid() then f.friend else f.asker end
      left join live_invites i on i.room = p_room and i.friend = p.id
      where f.accepted_at is not null and auth.uid() in (f.asker, f.friend) and is_online(p.id)), '[]'::json))
$$;

-- Anyone in a lobby can invite their own friends. Someone who said no is left alone for a little while.
create or replace function public.live_invite(p_room text, p_name text) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  tid uuid := (select id from profiles where lower(name) = lower(left(btrim(p_name), 32)));
begin
  if not exists (select 1 from live_players l join live_rooms r on r.id = l.room where r.id = p_room and l.user_id = uid and not r.quick and r.starts_at is null) then return json_build_object('error', 'gone'); end if;
  if tid is null or friend_state(uid, tid) is distinct from 'friends' then return json_build_object('error', 'friend'); end if;
  if (select count(*) from live_invites where sender = uid and at > now() - interval '1 hour') >= 60 then return json_build_object('error', 'limit'); end if;
  insert into live_invites (room, sender, friend) values (p_room, uid, tid)
    on conflict (room, friend) do update set at = now(), sender = uid, declined_at = null
      where live_invites.declined_at is null or live_invites.declined_at <= now() - live_rule('again') * interval '1 second';
  if not found then return json_build_object('error', 'wait'); end if;
  return json_build_object('ok', true);
end
$$;

-- What you're invited to, the newest first. friends: whether to keep asking often.
create or replace function public.live_invited() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('friends', exists (select 1 from friends where accepted_at is not null and auth.uid() in (asker, friend)),
    'invites', coalesce((select json_agg(json_build_object('room', r.id, 'at', extract(epoch from i.at), 'name', p.name, 'title', p.title, 'party', r.is_party,
        'in', (select count(*) from live_players where room = r.id)) order by i.at desc)
      from live_invites i join live_rooms r on r.id = i.room join profiles p on p.id = i.sender
      join live_players l on l.room = r.id and l.user_id = i.sender and l.seen_at > now() - interval '20 seconds'
      where i.friend = auth.uid() and i.at > now() - interval '2 minutes' and i.declined_at is null and r.starts_at is null and r.seeking is null and r.found is null
        and (select count(*) from live_players where room = r.id) < live_rule(case when r.is_party then 'party' else 'private' end)
        and not exists (select 1 from live_watchers w where w.room = r.id and w.user_id = auth.uid())
        and not exists (select 1 from live_players m where m.room = r.id and m.user_id = auth.uid())), '[]'::json))
$$;
create or replace function public.live_decline(p_room text) returns void
language sql security definer set search_path = public as $$ update live_invites set declined_at = now() where room = p_room and friend = auth.uid() $$;

create or replace function public.live_start(p_room text) returns json
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
  n int;
begin
  perform live_settle(p_room);
  select * into r from live_rooms where id = p_room for update;
  if r.id is null or r.quick or r.is_party or r.host is distinct from auth.uid() or r.starts_at is not null then return json_build_object('error', 'host'); end if;
  n := (select count(*) from live_players where room = p_room);
  if n < live_rule('min') then return json_build_object('error', 'few'); end if;
  if live_load() + n * n > live_rule('load') then return json_build_object('error', 'busy'); end if;
  update live_rooms set starts_at = now() + live_rule('host') * interval '1 second' where id = p_room;
  return json_build_object('ok', true);
end
$$;

-- The lobby for another go with the same people: the first to ask makes it, as long as the supporter whose match it
-- was is still around, or they're one themselves.
create or replace function public.live_rematch(p_room text) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r live_rooms%rowtype;
  boss uuid;
begin
  select * into r from live_rooms where id = p_room for update;
  if r.id is null or r.quick or r.ended_at is null or not exists (select 1 from live_players where room = p_room and user_id = uid union all select 1 from live_watchers where room = p_room and user_id = uid) then return json_build_object('error', 'gone'); end if;
  if r.next is null then
    boss := case when is_supporter(r.owner) and exists (select 1 from live_players where room = p_room and user_id = r.owner and seen_at > now() - interval '30 seconds'
      union all select 1 from live_watchers where room = p_room and user_id = r.owner) then r.owner when is_supporter(uid) then uid end;
    if boss is null then return json_build_object('error', 'supporter'); end if;
    r.next := live_new(false, uid);
    update live_rooms set owner = boss, pace = r.pace where id = r.next;
    update live_rooms set next = r.next where id = p_room;
    perform live_add(r.next, uid);
  end if;
  return json_build_object('room', r.next);
end
$$;

create or replace function public.live_leave(p_room text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('live_queue'));
  perform live_settle(p_room);
  select * into r from live_rooms where id = p_room for update;
  if r.id is null then return; end if;
  delete from live_watchers where room = p_room and user_id = auth.uid();
  if r.ended_at is not null then return; end if;
  if r.starts_at is null or now() < r.starts_at then
    delete from live_players where room = p_room and user_id = auth.uid();
    delete from live_queue where user_id = auth.uid() and party = p_room;
  else
    update live_players set out_at = now(), why = 'left', place = (select count(*) from live_players where room = p_room and out_at is null)
      where room = p_room and user_id = auth.uid() and out_at is null;
  end if;
  perform live_settle(p_room);
end
$$;

-- Once a second from everyone in a match: here's my try so far, how is everyone doing?
-- p_have: what I have of the others' tries already, {slot: [run, numbers of inputs]}: only the rest is sent.
-- The last pair of inputs can still grow, so it's always sent again (from: where the sent part goes).
-- p_at: when my try set off, ms after the start of the match, so everyone sees us leave the line side by side.
-- What's left of a message: rude words, links and phone numbers become ***. The words are the names' (is_bad_name), without the ones only a name can't be.
create or replace function public.chat_clean(p text) returns text
language plpgsql immutable as $$
declare
  t text := btrim(regexp_replace(left(coalesce(p, ''), 120), '[[:space:][:cntrl:]]+', ' ', 'g'));
  w text;
  res text[] := '{}';
  spelled text;
begin
  t := regexp_replace(t, 'k+i+l+\s*(yo?u?r?|u+r)\s*se?lf', '***', 'gi');
  t := regexp_replace(t, '(\d[\s().+-]*){7,}', '*** ', 'g');
  for spelled in select m[1] from regexp_matches(t, '((?:^|\s)(?:\S\s+){2,}\S(?=\s|$))', 'g') m loop -- s p e l l e d out
    if is_bad_name(replace(spelled, ' ', '')) then t := replace(t, spelled, ' ***'); end if;
  end loop;
  foreach w in array regexp_split_to_array(btrim(t), '\s+') loop
    if w ~* '(https?:|www\.|\.(com|net|org|gg|io|me|co|tv|ru|xyz|app|link|ly)([/?:]|$))' then w := '***';
    elsif name_key(w) !~ '^(admin|administrator|moderator|mod|official|support|staff|developer|dev|schussle|shussle)s?$' and is_bad_name(w) then w := '***'; end if;
    res := res || w;
  end loop;
  return btrim(array_to_string(res, ' '));
end
$$;
-- Say something to everyone in your match (players, also when they're out, and people watching).
-- slow: too much at once. name: yours was hidden. empty: nothing left to say. banned: from chatting.
create or replace function public.live_say(p_room text, p_text text) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t text := chat_clean(p_text);
begin
  if uid is null or not (exists (select 1 from live_players where room = p_room and user_id = uid and why is distinct from 'left')
    or exists (select 1 from live_watchers where room = p_room and user_id = uid)) then return json_build_object('error', 'gone'); end if;
  if not exists (select 1 from profiles where id = uid and name is not null and name_hidden_at is null) then return json_build_object('error', 'name'); end if;
  if exists (select 1 from profiles where id = uid and chat_ban > now()) then return json_build_object('error', 'banned'); end if;
  if t = '' then return json_build_object('error', 'empty'); end if;
  perform pg_advisory_xact_lock(hashtext('chat' || uid::text));
  if (select count(*) from live_chat where user_id = uid and at > now() - interval '10 seconds') >= live_rule('chat')
    or (select count(*) from live_chat where user_id = uid and room = p_room) >= 150 then return json_build_object('error', 'slow'); end if;
  insert into live_chat (room, user_id, text, raw) values (p_room, uid, t, case when position('***' in t) > 0 then left(p_text, 120) end);
  update live_log set messages = messages + 1 where id = (select log from live_rooms where id = p_room); -- (after the end)
  return json_build_object('ok', true);
end
$$;
-- Report what someone said in a match you were in: 'ok', or 'gone' (not in it, no such player, or they said nothing),
-- 'self', 'limit' (20 a day). Again for the same match: the copy is brought up to date.
create or replace function public.live_report(p_room text, p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  tid uuid;
  said jsonb;
begin
  if uid is null or not (exists (select 1 from live_players where room = p_room and user_id = uid)
    or exists (select 1 from live_watchers where room = p_room and user_id = uid)) then return 'gone'; end if;
  select id into tid from profiles where lower(name) = lower(left(p_name, 32));
  if tid = uid then return 'self'; end if;
  select jsonb_agg(jsonb_build_object('at', at, 'text', coalesce(raw, text)) order by id) into said from live_chat where room = p_room and user_id = tid;
  if said is null then return 'gone'; end if;
  if (select count(*) from chat_reports where reporter = uid and at > now() - interval '1 day') >= 20 then return 'limit'; end if;
  insert into chat_reports (reporter, target, room, messages) values (uid, tid, p_room, said)
    on conflict (reporter, target, room) do update set messages = excluded.messages;
  return 'ok';
end
$$;

-- p_chat: the last message you have (0: none yet); null: no chat for you.
drop function if exists public.live_sync(text, int, int[], int, jsonb, jsonb, int); -- before p_chat
create or replace function public.live_sync(p_room text, p_run int default 0, p_inputs int[] default null, p_gates int default 0,
  p_have jsonb default '{}', p_loadout jsonb default null, p_at int default null, p_chat bigint default null) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r live_rooms%rowtype;
  seeks boolean := exists (select 1 from live_rooms where id = p_room and seeking is not null);
  watch boolean := false;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_inputs is not null and (cardinality(p_inputs) > 4000 or cardinality(p_inputs) % 2 <> 0) then p_inputs := null; end if;
  if seeks then perform pg_advisory_xact_lock(hashtext('live_queue')); end if;
  update live_players set seen_at = now(),
      run = case when p_inputs is null then run else greatest(0, p_run) end,
      inputs = coalesce(p_inputs, inputs),
      set_off = case when coalesce(cardinality(p_inputs), 0) = 0 then set_off else p_at end, -- (kept for a finished run that's being checked)
      gates = greatest(gates, least(coalesce(p_gates, 0), 100)),
      loadout = coalesce(loadout, own_loadout(uid, p_loadout))
    where room = p_room and user_id = uid;
  if not found then
    update live_watchers set seen_at = now() where room = p_room and user_id = uid;
    if not found then return json_build_object('error', 'gone'); end if;
    watch := true;
  end if;
  select * into r from live_rooms where id = p_room;
  if r.ended_at is null then
    perform live_settle(p_room);
    select * into r from live_rooms where id = p_room;
  end if;
  if seeks and not watch and r.seeking is not null then
    insert into live_queue (user_id, party) values (uid, p_room) on conflict (user_id) do update set seen_at = now(), party = p_room;
    perform live_match();
    select * into r from live_rooms where id = p_room;
  end if;
  return json_build_object(
    'now', extract(epoch from clock_timestamp()), 'starts', extract(epoch from r.starts_at), 'ended', extract(epoch from r.ended_at),
    'cuts', (select json_agg(extract(epoch from c)) from unnest(r.cuts) c), 'done', r.done, 'quick', r.quick, 'next', r.next,
    'seeking', case when r.seeking is not null then (select count(*) from live_queue) end, 'pals', case when r.is_party then live_rule('party') end,
    'need', case when r.quick and r.cuts is null then live_need(p_room) end,
    'found', (select f.id from live_rooms f join live_players m on m.room = f.id and m.user_id = uid
      where f.id = r.found and f.ended_at is null and m.out_at is null),
    'set', case when r.ended_at is not null and r.quick then live_mine() end,
    'party', (select party from live_players where room = p_room and user_id = uid),
    'grace', live_rule('grace'), 'check', live_rule('check'), 'rest', live_rule('rest'),
    'host', (select slot from live_players where room = p_room and user_id = r.host),
    'watch', watch, 'watchers', (select json_agg(f.name order by f.name) from live_watchers w join profiles f on f.id = w.user_id where w.room = p_room),
    -- A private lobby: whether you're its host, their name, and what they chose.
    'mine', r.host = uid, 'boss', (select name from profiles where id = r.host),
    'set_to', case when r.starts_at is null and not r.quick and not r.is_party then json_build_object('map', r.map, 'pace', r.pace, 'max', live_rule('private'),
      'mins', live_mins(greatest(live_rule('min'), (select count(*) from live_players where room = p_room)::int), (select gold from live_tracks where id = r.map), r.pace)) end,
    'chat', case when p_chat is not null then (select json_agg(json_strip_nulls(json_build_object('id', c.id, 'name', f.name, 'text', c.text,
        'me', case when c.user_id = uid then true end, 'i', (select slot from live_players where room = p_room and user_id = c.user_id))) order by c.id)
      from (select * from live_chat where room = p_room and id > p_chat order by id desc limit 30) c join profiles f on f.id = c.user_id where f.name_hidden_at is null) end,
    -- The winner's emote, for the results.
    'emote', case when r.ended_at is not null then (select f.emote from live_players w join profiles f on f.id = w.user_id where w.room = p_room and w.place = 1) end,
    'players', (select json_agg(json_strip_nulls(json_build_object(
        'i', p.slot, 'me', case when p.user_id = uid then true end, 'name', coalesce(f.name, b.name), 'bot', case when p.bot is not null then true end, 'title', f.title, 'supporter', case when is_supporter(p.user_id) then true end,
        'best', p.best, 'top', p.top, 'finished', p.finished, 'place', p.place, 'why', p.why, 'coins', nullif(p.coins, 0), 'globes', nullif(p.globes, 0),
        'talked', case when p_chat is not null and p.user_id <> uid and r.ended_at is not null and exists (select 1 from live_chat where room = p_room and user_id = p.user_id) then true end,
        -- Joined while it was running: after how many rounds, and at the end which share of the rounds they played.
        'came', nullif(p.came, 0), 'share', case when p.user_id = uid and p.came > 0 and r.ended_at is not null then to_json(live_share(p.came, p.out_at, r.cuts, r.done)) end,
        -- (for the lists before and after the match, where you can add them)
        'friend', case when p.user_id <> uid and p.bot is null and (r.ended_at is not null or now() < r.starts_at) then coalesce(friend_state(uid, p.user_id), 'none') end,
        'prize', case when p.user_id = uid and r.ended_at is not null then p.prize end, 'piece', case when p.user_id = uid then p.piece end, 'points', case when p.user_id = uid then nullif(p.points, 0) end,
        'loadout', case when p.user_id <> uid and not (coalesce(p_have, '{}') ? p.slot::text) then p.loadout end,
        'run', case when p.user_id <> uid then p.run end,
        'at', case when p.user_id <> uid then p.set_off end,
        'from', case when p.user_id <> uid then h.at end,
        'inputs', case when p.user_id <> uid then to_json(p.inputs[h.at + 1:]) end)) order by p.slot)
      from live_players p left join profiles f on f.id = p.person left join live_bots b on b.n = p.bot
      cross join lateral (select case when (p_have->(p.slot::text)->>0)::int = p.run
        then greatest(0, least((p_have->(p.slot::text)->>1)::int, cardinality(p.inputs)) - 2) else 0 end as at) h
      where p.room = p_room));
end
$$;

-- For the checker only: the mountain of a match, and a run it skied again.
create or replace function public.live_map(p_room text) returns json
language sql stable security definer set search_path = public as $$ select json_build_object('map', map, 'track', track) from live_rooms where id = p_room $$;

-- A finished try with every gate. Refused: over (the match, or for you), bad (too short), copied (someone else's run),
-- time (more skiing than the match has had time for),
-- round (it's from before this round), late (over the line after the last chance).
create or replace function public.live_finish(p_user uuid, p_room text, p_hash text, p_time double precision, p_ticks int) returns json
language plpgsql security definer set search_path = public as $$
declare
  r live_rooms%rowtype;
  p live_players%rowtype;
  began timestamptz; -- this round
begin
  perform live_settle(p_room);
  select * into r from live_rooms where id = p_room;
  select * into p from live_players where room = p_room and user_id = p_user for update;
  if p.user_id is null then return json_build_object('error', 'gone'); end if;
  if r.ended_at is not null or p.out_at is not null or r.starts_at is null or now() < r.starts_at then return json_build_object('error', 'over'); end if;
  if p_hash = any(p.hashes) then return json_build_object('ok', true, 'best', p.best); end if; -- sent twice
  if p_time is null or p_time < 5 then return json_build_object('error', 'bad'); end if;
  if exists (select 1 from live_players where room = p_room and user_id <> p_user and p_hash = any(hashes)) then return json_build_object('error', 'copied'); end if;
  if p.ticks + p_ticks > 60 * (extract(epoch from now() - r.starts_at) + 3) then return json_build_object('error', 'time'); end if;
  began := case when r.done = 0 then r.starts_at else r.cuts[r.done] + live_rule('rest') * interval '1 second' end;
  if p_ticks > 60 * (extract(epoch from now() - began) + 1) then return json_build_object('error', 'round'); end if;
  if least(now(), coalesce(r.starts_at + p.set_off * interval '1 ms' + p_ticks * interval '1 second' / 60, now() - interval '1.5 seconds'))
    > r.cuts[r.done + 1] + (live_rule('grace') + 0.3) * interval '1 second' then return json_build_object('error', 'late'); end if;
  update live_players set ticks = ticks + p_ticks, hashes = hashes || p_hash, finished = finished + 1,
      top = least(top, p_time),
      best = least(best, p_time),
      best_at = case when best is null or p_time < best then now() else best_at end
    where room = p_room and user_id = p_user returning * into p;
  return json_build_object('ok', true, 'best', p.best);
end
$$;

revoke execute on function public.live_need(text), public.live_late(text, int), public.live_share(int, timestamptz, timestamptz[], int), public.live_part(int[], int), public.live_drive(text, timestamptz), public.live_pick(text, text, uuid, int, int, boolean), public.live_fill(text, int), public.live_alone(), public.live_rule(text), public.live_round(int, real, text), public.live_first(text), public.live_outs(int, int), public.live_rounds(int), public.live_mins(int, real, text), public.live_load(), public.live_coins(int, int), public.live_globes(int, int), public.live_points(int, int), public.live_mine(), public.live_new(boolean, uuid), public.live_put(text, text), public.live_match(), public.live_add(text, uuid), public.live_pay(text), public.live_settle(text),
  public.live_map(text), public.live_finish(uuid, text, text, double precision, int), public.chat_clean(text), public.live_note(text), public.live_waited() from public, anon, authenticated;
grant execute on function public.live_map(text), public.live_finish(uuid, text, text, double precision, int) to service_role;
revoke execute on function public.live_wait(), public.live_unwait(), public.live_now(), public.live_create(boolean), public.live_join(text), public.live_start(text), public.live_seek(text, boolean), public.live_pals(text), public.live_invite(text, text), public.live_invited(), public.live_decline(text),
  public.live_role(text, boolean), public.live_maps(), public.live_set(text, text, text), public.live_rematch(text), public.live_leave(text), public.live_sync(text, int, int[], int, jsonb, jsonb, int, bigint), public.live_say(text, text), public.live_report(text, text) from public, anon;
grant execute on function public.live_wait(), public.live_unwait(), public.live_now(), public.live_create(boolean), public.live_join(text), public.live_start(text), public.live_seek(text, boolean), public.live_pals(text), public.live_invite(text, text), public.live_invited(), public.live_decline(text),
  public.live_role(text, boolean), public.live_maps(), public.live_set(text, text, text), public.live_rematch(text), public.live_leave(text), public.live_sync(text, int, int[], int, jsonb, jsonb, int, bigint), public.live_say(text, text), public.live_report(text, text) to authenticated;

-- Matches from before there was a log.
select live_note(id) from live_rooms where log is null and ended_at is not null;
