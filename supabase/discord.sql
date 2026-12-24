-- What the Discord posts need (2026-12-24): the numbers for the nightly results, and a note of what was
-- posted so nothing goes out twice. Used by the discord Edge Function (supabase/functions/discord) only.
-- Safe to run again. Pushed by scripts/discord-deploy.ts.

create table if not exists public.discord_posts (
  kind text not null,               -- 'daily'
  day date not null,
  at timestamptz not null default now(),
  primary key (kind, day)
);
alter table public.discord_posts enable row level security; -- no policies: the functions below only
revoke all on public.discord_posts from public, anon, authenticated;

-- A finished day's results. A day whose mountain was swapped: the version most people skied (like podium()).
create or replace function public.discord_daily(p_day date) returns json
language sql stable security definer set search_path = public as $$
  with main as (
    select track, count(*) as finishers from runs where day = p_day group by track order by count(*) desc, track limit 1
  )
  select json_build_object('day', p_day,
    'finishers', coalesce((select finishers from main), 0),
    'totals', day_totals(p_day),
    'top', (select coalesce(json_agg(json_build_object('name', t.name, 'time', t.time) order by t.time, t.achieved_at), '[]'::json) from (
      select p.name, ru.time, ru.achieved_at from runs ru join main m on ru.track = m.track join profiles p on p.id = ru.user_id
      where ru.day = p_day order by ru.time, ru.achieved_at limit 3) t))
$$;

-- True once per post: the first to ask may send it. discord_unclaim gives it back when Discord refused it.
create or replace function public.discord_claim(p_kind text, p_day date) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into discord_posts (kind, day) values (p_kind, p_day) on conflict do nothing;
  return found;
end $$;
create or replace function public.discord_unclaim(p_kind text, p_day date) returns void
language sql security definer set search_path = public as $$
  delete from discord_posts where kind = p_kind and day = p_day
$$;

-- Runs players posted from the game ("Post to Discord" on the finish screen).
create table if not exists public.discord_shares (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  time double precision not null,
  at timestamptz not null default now()
);
create index if not exists discord_shares_player on public.discord_shares (user_id, day);
alter table public.discord_shares enable row level security; -- no policies: the functions below only
revoke all on public.discord_shares from public, anon, authenticated;

-- A player posts their best run of today: checks they may, notes it, and returns what the post says. The code
-- (share_codes) lets whoever opens the link watch and race it, whatever their replay setting: they chose to post it.
-- {error}: name, day (it's over), none (nothing on the board), same (posted already), wait (one a minute), limit (5 a day).
create or replace function public.discord_share(p_user uuid, p_day date) returns json
language plpgsql security definer set search_path = public as $$
declare
  who text;
  r record;
  n int;
  c text;
  made bigint;
begin
  select name into who from profiles where id = p_user for update; -- one at a time per player
  if who is null then return json_build_object('error', 'name'); end if;
  if p_day <> today_et() then return json_build_object('error', 'day'); end if;
  select ru.track, ru.time, ru.achieved_at into r from runs ru where ru.user_id = p_user and ru.day = p_day order by ru.achieved_at desc limit 1;
  if not found then return json_build_object('error', 'none'); end if;
  if exists (select 1 from discord_shares s where s.user_id = p_user and s.day = p_day and s.time = r.time) then return json_build_object('error', 'same'); end if;
  if exists (select 1 from discord_shares s where s.user_id = p_user and s.at > now() - interval '1 minute') then return json_build_object('error', 'wait'); end if;
  select count(*) into n from discord_shares s where s.user_id = p_user and s.day = p_day;
  if n >= 5 then return json_build_object('error', 'limit'); end if;
  insert into discord_shares (user_id, day, time) values (p_user, p_day, r.time) returning id into made;
  insert into share_codes (user_id, day, code) values (p_user, p_day, substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) on conflict do nothing;
  select s.code into c from share_codes s where s.user_id = p_user and s.day = p_day;
  return json_build_object('id', made, 'name', who, 'time', r.time, 'code', c,
    'rank', (select count(*) + 1 from runs f where f.day = p_day and f.track = r.track and (f.time, f.achieved_at) < (r.time, r.achieved_at)),
    'total', (select count(*) from runs f where f.day = p_day and f.track = r.track),
    'medal', (select case when r.time <= m.gold then 'gold' when r.time <= m.silver then 'silver' when r.time <= m.bronze then 'bronze' end
      from day_medals m where m.day = p_day and m.track = r.track));
end $$;
-- Discord refused it: they may try again.
create or replace function public.discord_unshare(p_id bigint) returns void
language sql security definer set search_path = public as $$
  delete from discord_shares where id = p_id
$$;
revoke execute on function public.discord_share(uuid, date), public.discord_unshare(bigint) from public, anon, authenticated;
grant execute on function public.discord_share(uuid, date), public.discord_unshare(bigint) to service_role;

revoke execute on function public.discord_daily(date), public.discord_claim(text, date), public.discord_unclaim(text, date) from public, anon, authenticated;
grant execute on function public.discord_daily(date), public.discord_claim(text, date), public.discord_unclaim(text, date) to service_role;
