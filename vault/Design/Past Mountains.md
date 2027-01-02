---
tags: [design]
updated: 2026-12-23
---
# Past Mountains

Ski any earlier day's mountain again. Decided 2026-12-20 ([[Decisions]]); on `next`, ships with the next patch.

## Who can ski what
- **Today:** everyone, as always (coins, quests, streak, titles).
- **The last 7 days** (`UI.pastFreeDays` in `src/config.ts` = `free_past_days()` in `supabase/schema.sql`): everyone; runs post as later runs.
- **Older:** supporters only (a supporter pack perk). Others get the calendar with a lock and a "Get the supporter pack" button. Opening an older day by link (`/?date=`) sends them back to today with the calendar open and a note (`/?calendar=DATE`).
- **Future days:** admin only (`?admin` / dev server).
- Watching runs on any day from the leaderboard stays free.

## A name is needed (user, 2026-12-23; v1.1.1)
- Without a name, SCHUSS on a past mountain (menu, Customize, racing someone from the board, ski again) and the calendar's SCHUSS IT open the "Pick a name" popup; saving carries on, "Not now" doesn't ski (`nameFirst` in `src/main.ts`). Offline: not blocked.

## What's counted
- Named players: every run in `run_stats` (mountain, day played, ticks).
- Calendar steps, once per player and day (`steps`): `calendar` (opened), `cal_locked` (picked a locked mountain), `cal_pack` (went on to the supporter pack).
- Players without a name, any mountain: `unnamed_play` (`src/unnamedPlay.ts`, `log_unnamed`).
- Shown in the daily email (players, runs, finishes, minutes per past mountain) and `npm run steps`.

## Rewards (user, 2026-12-21: "no rewards at all is too harsh")
- **Coins, every past mountain:** the first finish and each medal pay **half** (25 / 10 / 15 / 25), once per day and reason (`past_rewards`; `coin_log` is shared with the day's own rewards, so a day you already finished or medalled on pays nothing again). Older days (supporters only) pay too: the user, 2026-12-21: "it's fine if supporters get coins. Literally all you can buy with it are cosmetics anyways." No streak, podium or top-10 bonus.
- **Stats count:** past runs go in `run_stats` with `past = true` and `played_on` = the day they were skied. They count for titles (runs, air, speed, crashes, shortcuts …) and for **today's** quests (`day_stats` counts past runs played today; the quest medal is still today's mountain only). They never count in that day's own totals (`day_totals`, the recap).
- **Record titles:** Time Traveler (epic, 150 coins: beat a past mountain's winning time) and History Maker (legendary, 300: on 5 mountains). Stat `pastrecord` in `title_stats`: archive runs faster than that day's winner, however much later (only within 7 days until 2027-01-02, which the title never said).
- Idea (user): **weekly quests**, more to work towards. Not built: see [[Open Questions]].

## Boards (one board, user 2026-12-22)
- A past mountain has **one leaderboard**. It opens on the day's own results (the `runs` table: podium, rewards, recap all use it; never changes).
- An **After hours** switch (named by the user, 2026-12-22; hover explains it) adds runs skied after the day closed (`archive_runs`; each player's best either way). Those rows carry a clock-back icon (`late` in `board()`). Off by default, also on a past mountain you're skiing.
- Your rank on a past mountain (finish screen, menu "Rank") counts later runs. Watching a run from another day's board and going back returns to the mountain you came from (`&from=`), not today.
- Was until 2026-12-22: two boards, "All time" (default on past days) and "That day".

## How it works
- `post_runs` sends runs on a closed day to `post_past_runs` (checks the day is open to the player: `past_open`). The run checker edge function is unchanged.
- `day_best(day, track, all)` feeds `board`, `standing_of`, `next_run`, `watch_run`, `top_run` (all take `p_all`). `my_days()` gives your best per day for the calendar.
- Calendar: `src/calendar.ts` (menu button "Calendar", key K). Day facts from `public/tracks/index.json` (name, weekday, theme, medals added 2026-12-20 by `npm run gen`). Medal dots from this device's bests and `my_days`.
- Shared rules: `src/pastDays.ts` (`dayState`).
