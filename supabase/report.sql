-- The daily analytics email (2026-12-23): daily_report(day) works out one game day's numbers as JSON;
-- the report Edge Function (supabase/functions/report) turns them into an email and sends it, and
-- pg_cron calls that function every night at 12:30 am US Eastern (see the bottom of this file and scripts/report-deploy.ts).
-- Read-only. Only the server may call it. Safe to run again. Pushed with npm run db.
-- Days are game days (midnight US Eastern, like the game). A run on a past mountain counts on the
-- day it was skied (played_on), not the mountain's day.

create or replace function public.daily_report(p_day date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  et constant text := 'America/New_York';
  out jsonb := '{}';
begin
  -- Who played which day, over the last 31 days (enough for 7- and 30-day comparisons).
  create temp table if not exists rep_active (user_id uuid, day date, runs int, fin int, ticks bigint) on commit drop;
  truncate rep_active;
  insert into rep_active
    select user_id, case when past then played_on else day end d, count(*), count(*) filter (where finished), coalesce(sum(ticks), 0)
    from run_stats
    where case when past then played_on else day end between p_day - 30 and p_day
    group by 1, 2;
  create temp table if not exists rep_first (user_id uuid primary key, first date) on commit drop;
  truncate rep_first;
  insert into rep_first select user_id, min(case when past then played_on else day end) from run_stats group by 1;

  -- Players: total, new, returning, and how many of yesterday's / last week's came back.
  out := out || jsonb_build_object('players', (
    select jsonb_build_object(
      'total', count(*),
      'new', count(*) filter (where f.first = p_day),
      'returning', count(*) filter (where f.first < p_day),
      'yesterday', (select count(*) from rep_active where day = p_day - 1),
      'back_from_yesterday', count(*) filter (where exists (select 1 from rep_active y where y.user_id = a.user_id and y.day = p_day - 1)),
      'new_yesterday', (select count(*) from rep_first where first = p_day - 1),
      'new_yesterday_back', count(*) filter (where f.first = p_day - 1),
      'new_week_ago', (select count(*) from rep_first where first = p_day - 7),
      'new_week_ago_back', count(*) filter (where f.first = p_day - 7),
      'weekly', (select count(distinct user_id) from rep_active where day > p_day - 7),
      'monthly', (select count(distinct user_id) from rep_active),
      'all_time', (select count(*) from rep_first where first <= p_day))
    from rep_active a join rep_first f using (user_id) where a.day = p_day));

  -- The last 14 days, for the trend table.
  out := out || jsonb_build_object('trend', (
    select coalesce(jsonb_agg(jsonb_build_object('day', d, 'players', n, 'new', nw, 'runs', r) order by d), '[]')
    from (select a.day d, count(*) n, count(*) filter (where f.first = a.day) nw, sum(a.runs) r
          from rep_active a join rep_first f using (user_id) where a.day > p_day - 14 group by 1) t));

  -- Runs: how many, how long, how hard people played.
  out := out || jsonb_build_object('runs', (
    select jsonb_build_object(
      'runs', coalesce(sum(runs), 0),
      'finishes', coalesce(sum(fin), 0),
      'hours', round(coalesce(sum(ticks), 0) / 60.0 / 3600, 1),
      'median_runs', percentile_cont(0.5) within group (order by runs),
      'median_minutes', round((percentile_cont(0.5) within group (order by ticks) / 3600.0)::numeric, 1),
      'played_10', count(*) filter (where runs >= 10),
      'played_100', count(*) filter (where runs >= 100))
    from rep_active where day = p_day));
  out := out || jsonb_build_object('grinders', (
    select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(p.name, '?'), 'runs', a.runs, 'minutes', round(a.ticks / 3600.0)) order by a.runs desc), '[]')
    from (select * from rep_active where day = p_day order by runs desc limit 5) a left join profiles p on p.id = a.user_id));

  -- How the runs went (today's mountain only).
  out := out || jsonb_build_object('play', (
    select jsonb_build_object(
      'finish_rate', round(100.0 * count(*) filter (where finished) / nullif(count(*), 0)),
      'avg_time', round(avg(time) filter (where finished)::numeric, 2),
      'crashes_per_run', round(avg(crashes)::numeric, 2),
      'shortcut_rate', round(100.0 * count(*) filter (where finished and shortcuts > 0) / nullif(count(*) filter (where finished), 0)),
      'top_speed', round(max(top_speed)::numeric * 3.6),
      'longest_air', round(max(longest_air)::numeric, 2))
    from run_stats where day = p_day and not past));

  -- The day's board: top 10, the medal times and how many reached each.
  out := out || jsonb_build_object('board', (
    select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(p.name, '?'), 'time', r.time) order by r.time, r.achieved_at), '[]')
    from (select * from runs where day = p_day order by time, achieved_at limit 10) r left join profiles p on p.id = r.user_id));
  out := out || jsonb_build_object('medals', (
    select jsonb_build_object('gold', m.gold, 'silver', m.silver, 'bronze', m.bronze, 'on_board', count(r.*),
      'got_gold', count(*) filter (where r.time <= m.gold), 'got_silver', count(*) filter (where r.time <= m.silver), 'got_bronze', count(*) filter (where r.time <= m.bronze))
    from day_medals m left join runs r on r.day = m.day and r.track = m.track
    where m.day = p_day group by m.track, m.gold, m.silver, m.bronze order by count(r.*) desc limit 1)); -- the version people skied (rerolled ones stay listed)

  -- Past mountains: runs skied today on older days.
  out := out || jsonb_build_object('past', (
    select jsonb_build_object('runs', count(*), 'players', count(distinct user_id),
      'hours', round(coalesce(sum(ticks), 0) / 60.0 / 3600, 1),
      'median_minutes', (select round((percentile_cont(0.5) within group (order by t) / 3600.0)::numeric, 1)
                         from (select sum(ticks) t from run_stats where past and played_on = p_day group by user_id) x),
      'days', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'players', pl, 'runs', n, 'finishes', f, 'minutes', m) order by m desc), '[]')
               from (select day, count(distinct user_id) pl, count(*) n, count(*) filter (where finished) f, round(sum(ticks) / 3600.0) m
                     from run_stats where past and played_on = p_day group by 1) t))
    from run_stats where past and played_on = p_day));
  -- The calendar: who opened it, how many of them skied a past mountain, who met the supporter lock.
  out := out || jsonb_build_object('calendar', (
    select jsonb_build_object('opened', count(*) filter (where step = 'calendar'),
      'skied', count(*) filter (where step = 'calendar' and exists (select 1 from run_stats r where r.user_id = s.user_id and r.past and r.played_on = p_day)),
      'locked', count(*) filter (where step = 'cal_locked'), 'pack', count(*) filter (where step = 'cal_pack'))
    from steps s where day = p_day));

  -- Patch notes someone first opened that day, with everyone who has opened them up to then. due: players from
  -- before the note who have opened the game since (only for notes after 2026-12-23, when counting began).
  out := out || jsonb_build_object('notes', (
    select coalesce(jsonb_agg(to_jsonb(t) order by t.note desc), '[]') from (
      select v.note, count(*) filter (where v.day = p_day) today, count(*) seen, count(*) filter (where v.how = 'popup') popup,
        round((percentile_cont(0.5) within group (order by v.seconds))::numeric, 1) median_seconds,
        count(*) filter (where v.reached_end) reached, count(v.reached_end) scrollable,
        count(*) filter (where v.closed = 'ok') ok, count(*) filter (where v.closed = 'all') more,
        case when left(v.note, 10) > '2026-12-23' then (
          select count(distinct s.user_id) from steps s where s.step = 'open' and s.day between left(v.note, 10)::date and p_day
            and exists (select 1 from steps o where o.user_id = s.user_id and o.day < left(v.note, 10)::date)) end due
      from note_views v where v.day <= p_day group by v.note having count(*) filter (where v.day = p_day) > 0) t));

  -- Players without a name (not in any number above).
  out := out || jsonb_build_object('unnamed', (
    select jsonb_build_object('players', count(distinct user_id), 'runs', coalesce(sum(runs), 0), 'finishes', coalesce(sum(finishes), 0),
      'hours', round(coalesce(sum(ticks), 0) / 60.0 / 3600, 1), 'past_players', count(distinct user_id) filter (where day < played_on))
    from unnamed_play where played_on = p_day));

  -- Where players came from and on what (the step log).
  out := out || jsonb_build_object('funnel', (
    select coalesce(jsonb_object_agg(step, n), '{}') from (select step, count(*) n from steps where day = p_day group by 1) t));
  out := out || jsonb_build_object('sources', (
    select coalesce(jsonb_agg(jsonb_build_object('src', coalesce(src, 'unknown'), 'n', n) order by n desc), '[]')
    from (select src, count(*) n from steps where day = p_day and step = 'open' group by 1 order by 2 desc limit 10) t));
  out := out || jsonb_build_object('devices', (
    select coalesce(jsonb_object_agg(coalesce(device, 'unknown'), n), '{}') from (select device, count(*) n from steps where day = p_day and step = 'open' group by 1) t));

  -- Coins, cases, streaks, quests, titles.
  out := out || jsonb_build_object('coins', (
    select jsonb_build_object('earned', coalesce(sum(amount) filter (where amount > 0), 0), 'spent', coalesce(-sum(amount) filter (where amount < 0), 0),
      'by_kind', (select coalesce(jsonb_object_agg(k, s), '{}') from (
        select case when reason like 'live %' or reason like 'livebots %' then 'live matches' when reason like 'title%' then 'titles' when reason like 'quest%' or reason like 'weekly%' then 'quests' when reason like 'case%' then 'duplicate refunds'
                    when reason in ('first', 'bronze', 'silver', 'gold') then 'finishes and medals' when reason like 'podium%' or reason like 'top%' then 'podium and top 10%'
                    else reason end k, sum(amount) s
        from coin_log where day = p_day and amount > 0 group by 1) t),
      'quests_done', (select count(*) from coin_log where day = p_day and reason like 'quest%'),
      'held', (select sum(coins) from profiles))
    from coin_log where day = p_day));
  out := out || jsonb_build_object('cases', (
    select jsonb_build_object('opened', count(*), 'by_rarity', (
      select coalesce(jsonb_object_agg(rarity, n), '{}') from (select rarity, count(*) n from case_log where (opened_at at time zone et)::date = p_day group by 1) t))
    from case_log where (opened_at at time zone et)::date = p_day));
  out := out || jsonb_build_object('streaks', (
    select jsonb_build_object('given', count(*), 'longest', max(day)) from streak_log where (given_at at time zone et)::date = p_day));
  out := out || jsonb_build_object('titles', (
    select coalesce(jsonb_agg(jsonb_build_object('title', title, 'n', n) order by n desc), '[]')
    from (select p.title, count(*) n from rep_active a join profiles p on p.id = a.user_id where a.day = p_day and p.title is not null group by 1 order by 2 desc limit 5) t));

  -- Money and accounts.
  out := out || jsonb_build_object('money', (
    select jsonb_build_object(
      'sales', count(*) filter (where (created_at at time zone et)::date = p_day),
      'revenue', coalesce(sum(amount) filter (where (created_at at time zone et)::date = p_day), 0),
      'sales_all', count(*), 'revenue_all', coalesce(sum(amount), 0), 'currency', min(currency))
    from purchases where status = 'paid' and not test));
  out := out || jsonb_build_object('accounts', (
    select jsonb_build_object('saved', count(*) filter (where email is not null and not is_anonymous)) from auth.users));

  -- Things to read: feedback, and names and chat messages reported, that came in that day.
  out := out || jsonb_build_object('feedback', (
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'message', left(message, 2000), 'contact', contact) order by at), '[]')
    from feedback where (at at time zone et)::date = p_day));
  out := out || jsonb_build_object('feedback_open', (select count(*) from feedback where done_at is null));
  out := out || jsonb_build_object('reports', (
    select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc), '[]')
    from (select name, count(*) n from name_reports where (at at time zone et)::date = p_day group by 1
      union all select p.name || ' (chat)', count(*) from chat_reports c join profiles p on p.id = c.target where (c.at at time zone et)::date = p_day group by 1) t));

  -- Live knockout (supabase/live.sql: live_log, live_log_players, live_waits). Bots are never counted as players.
  out := out || jsonb_build_object('live', (
    with p as (select l.day, l.quick, x.* from live_log_players x join live_log l on l.id = x.match),
      d as (select user_id, count(*) n, count(*) filter (where place = 1) won from p where day = p_day group by 1)
    select jsonb_build_object(
      'matches', (select count(*) from live_log where day = p_day),
      'private', (select count(*) from live_log where day = p_day and not quick),
      'with_bots', (select count(*) from live_log where day = p_day and bots > 0),
      'people', (select round(avg(people), 1) from live_log where day = p_day),
      'most', (select max(people) from live_log where day = p_day),
      'minutes', (select round((percentile_cont(0.5) within group (order by seconds) / 60)::numeric, 1) from live_log where day = p_day and seconds is not null),
      'messages', (select coalesce(sum(messages), 0) from live_log where day = p_day),
      'players', (select count(*) from d),
      'again', (select count(*) from d where n > 1),
      'first', (select count(*) from d where not exists (select 1 from p where p.user_id = d.user_id and p.day < p_day)),
      'yesterday', (select count(distinct user_id) from p where day = p_day - 1),
      'back', (select count(*) from d where exists (select 1 from p where p.user_id = d.user_id and p.day = p_day - 1)),
      'all_time', (select count(distinct user_id) from p where day <= p_day),
      'seats', (select count(*) from p where day = p_day),
      'left', (select count(*) from p where day = p_day and gone = 'left'),
      'lost', (select count(*) from p where day = p_day and gone = 'lost'),
      'no_finish', (select count(*) from p where day = p_day and finished = 0),
      'tries', (select percentile_cont(0.5) within group (order by tries) from p where day = p_day),
      'party', (select count(*) from p where day = p_day and party),
      'coins', (select coalesce(sum(coins), 0) from p where day = p_day),
      'pieces', (select count(piece) from p where day = p_day),
      -- Joining a match that's running, and matches that started with only two people (both from 2026-12-31).
      'two', (select count(*) from live_log l where day = p_day and quick and (select count(*) from live_log_players x where x.match = l.id and x.filled is null) = 2),
      'fills', (select json_build_object('n', count(*), 'people', count(distinct user_id), 'matches', count(distinct match), 'won', count(*) filter (where place = 1 and gone is null),
          'out_at_once', count(*) filter (where played = 1 and gone is null and place > 1), 'gone', count(*) filter (where gone is not null), 'no_finish', count(*) filter (where finished = 0),
          'rounds', round(avg(played), 1), 'joined', (select json_agg(json_build_object('round', f, 'n', c) order by f) from (select filled f, count(*) c from p where day = p_day and filled is not null group by 1) t))
        from p where day = p_day and filled is not null),
      'wait_fill', (select percentile_cont(0.5) within group (order by seconds) from live_waits where day = p_day and matched and filled),
      'wait_new', (select percentile_cont(0.5) within group (order by seconds) from live_waits where day = p_day and matched and not filled),
      'waits', (select count(*) from live_waits where day = p_day),
      'gave_up', (select count(*) from live_waits where day = p_day and not matched),
      'wait', (select percentile_cont(0.5) within group (order by seconds) from live_waits where day = p_day and matched),
      'gave_up_after', (select percentile_cont(0.5) within group (order by seconds) from live_waits where day = p_day and not matched),
      'friends', (select count(*) from friends f where (f.asked_at at time zone et)::date = p_day and exists (select 1 from live_log_players a
        join live_log_players b on b.match = a.match join live_log l on l.id = a.match
        where a.user_id = f.asker and b.user_id = f.friend and f.asked_at between l.at - interval '1 minute' and l.at + interval '20 minutes')),
      'top', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n, 'won', won) order by n desc, won desc), '[]')
        from (select f.name, d.n, d.won from d join profiles f on f.id = d.user_id order by d.n desc, d.won desc limit 5) t),
      'hours', (select coalesce(jsonb_agg(jsonb_build_object('h', h, 'n', n) order by h), '[]')
        from (select extract(hour from at at time zone et)::int h, count(*) n from live_log where day = p_day group by 1) t),
      'days', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'matches', m, 'players', n) order by day desc), '[]')
        from (select l.day, count(distinct l.id) m, count(distinct x.user_id) n from live_log l join live_log_players x on x.match = l.id where l.day between p_day - 6 and p_day group by 1) t))));

  -- The day's top 10, to look for slow motion and programs (runs.extra, and what was pressed).
  out := out || jsonb_build_object('checks', (select coalesce(jsonb_agg(jsonb_build_object('rank', k, 'name', name, 'time', time, 'extra', extra, 'ticks', ticks, 'inputs', inputs) order by k), '[]')
    from (select row_number() over (order by r.time, r.achieved_at) k, p.name, r.time, r.extra, r.ticks, r.inputs from runs r join profiles p on p.id = r.user_id
      where r.day = p_day and r.track = (select track from day_medals where day = p_day limit 1) order by r.time, r.achieved_at limit 10) t));
  return jsonb_build_object('day', p_day) || out;
end $$;

revoke execute on function public.daily_report(date) from public, anon, authenticated;
grant execute on function public.daily_report(date) to service_role; -- the report Edge Function
