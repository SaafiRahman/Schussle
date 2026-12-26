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

-- --- While the day is on (2026-12-25): a new #1 in #records, one hour left in #daily-results, and feedback from the
-- game in the private #dev-feeds. pg_cron asks discord_due() every minute and only calls the function when it says yes.
create table if not exists public.discord_leads (
  day date not null,
  time double precision not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (day, time)
);
create table if not exists public.discord_marks (
  kind text primary key,            -- 'feedback'
  upto bigint not null              -- the newest one posted
);
alter table public.discord_leads enable row level security; -- no policies: the functions below only
alter table public.discord_marks enable row level security;
revoke all on public.discord_leads, public.discord_marks from public, anon, authenticated;
-- Feedback from before this was switched on isn't posted.
insert into public.discord_marks (kind, upto) select 'feedback', coalesce(max(id), 0) from public.feedback on conflict do nothing;

-- A new #1 worth a post, or null. Not before 20 people have finished (first place changes hands constantly early on),
-- and at most one post every 15 minutes: whoever leads by then.
create or replace function public.discord_lead(p_day date) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  t text;
  n int;
  first record;
  second record;
  was record;
begin
  select track, count(*) into t, n from runs where day = p_day group by track order by count(*) desc, track limit 1;
  if n is null or n < 20 then return null; end if;
  select ru.user_id, ru.time, p.name, p.replays into first from runs ru join profiles p on p.id = ru.user_id
    where ru.day = p_day and ru.track = t order by ru.time, ru.achieved_at limit 1;
  select ru.time, p.name into second from runs ru join profiles p on p.id = ru.user_id
    where ru.day = p_day and ru.track = t order by ru.time, ru.achieved_at offset 1 limit 1;
  select user_id, time, at into was from discord_leads where day = p_day order by at desc limit 1;
  if was.at is not null and (was.at > now() - interval '15 minutes' or first.time >= was.time) then return null; end if;
  return json_build_object('user', first.user_id, 'name', first.name, 'time', first.time, 'finishers', n,
    'second', second.name, 'gap', second.time - first.time,
    'before', was.time, 'own', coalesce(was.user_id = first.user_id, false), -- they led already and got faster
    'open', first.replays = 'everyone'); -- a link to the run only if they let everyone watch
end $$;
create or replace function public.discord_lead_claim(p_day date, p_user uuid, p_time double precision) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into discord_leads (day, time, user_id) values (p_day, p_time, p_user) on conflict do nothing;
  return found;
end $$;
create or replace function public.discord_lead_unclaim(p_day date, p_time double precision) returns void
language sql security definer set search_path = public as $$
  delete from discord_leads where day = p_day and time = p_time
$$;

-- Feedback not posted yet, oldest first. Not what they left to be reached at: only that they did.
create or replace function public.discord_feedback() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', f.id, 'kind', f.kind, 'message', f.message, 'name', f.name, 'contact', f.contact) order by f.id), '[]'::json)
  from (select fb.id, fb.kind, fb.message, p.name, coalesce(fb.contact, '') <> '' as contact
    from feedback fb left join profiles p on p.id = fb.user_id
    where fb.id > (select upto from discord_marks where kind = 'feedback') order by fb.id limit 5) f
$$;
create or replace function public.discord_feedback_done(p_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update discord_marks set upto = p_id where kind = 'feedback' and upto < p_id;
  return found;
end $$;

create or replace function public.discord_due() returns boolean
language sql stable security definer set search_path = public as $$
  select discord_lead(today_et()) is not null
    or exists (select 1 from feedback where id > (select upto from discord_marks where kind = 'feedback'))
    or (now() at time zone 'America/New_York')::time between '23:00' and '23:20' and not exists (select 1 from discord_posts where kind = 'hour' and day = today_et())
$$;

revoke execute on function public.discord_lead(date), public.discord_lead_claim(date, uuid, double precision), public.discord_lead_unclaim(date, double precision),
  public.discord_feedback(), public.discord_feedback_done(bigint), public.discord_due() from public, anon, authenticated;
grant execute on function public.discord_lead(date), public.discord_lead_claim(date, uuid, double precision), public.discord_lead_unclaim(date, double precision),
  public.discord_feedback(), public.discord_feedback_done(bigint) to service_role;
