---
tags: [design, process]
updated: 2026-12-20
---
# Release Process

From 2026-12-20, with ~300 players a day, changes ship in **batches** with patch notes, not one push per fix. Decided 2026-12-20 ([[Decisions]]).

## How a batch ships
1. Work happens on the `next` branch. Pushing it gives a Vercel preview link to try things on a phone. **Previews use the live Supabase database**: runs posted there are real.
2. Release day: add an entry at the top of `src/patchNotes.ts` (new `id`, date, title, what changed in plain words). Returning players see it once in a popup; everyone can read all notes from the bell button at the top right of the menu ([[Decisions]] 2026-12-20).
3. Database first: `npm run db`, and only changes old clients can live with (players keep tabs open for hours). Then merge `next` into `main` and push; Vercel deploys `main`.
4. Devlog entry and `Home.md` status line, as always.

**v1.1 database: all live (2026-12-22, ~23:50 MST).** Pushed one at a time: `run_stats` columns + index, `past_rewards` (locked to the server in the same push; it was missing from the revoke list), `post_past_runs`, `day_stats`, `day_totals`, `title_stats`, then `shop.sql` (Time Traveler, History Maker). A function-by-function check against the live database showed nothing else differing. Released 2026-12-23 (ce941b9); Dead Heat given the same night.

## Did people read it? (v1.1.2, 2026-12-23)
Each patch note's views are counted per player (`note_views`, `log_note`, sent by `src/news.ts`): popup or bell, seconds on screen (stops while the tab is hidden, at most 5 minutes), whether they scrolled to the last line, how they closed it. Shown in the daily email on days someone opens one. The v1.1 note was out before counting began, so its numbers are partial and have no "of N".

## Versions (user, 2026-12-21)
Everything up to 2026-12-21 was **1.0**. Each batch with patch notes bumps the middle number (**1.1** is the first: past mountains, thousandths, Dead Heat, feedback, new-day popup); a quiet fix in between bumps the last (1.1.1), with no patch note; **2.0** for something that changes the game. On release: set `VERSION` in `src/config.ts` and `version` on the patch note. Shown as "v1.1 · date" on the patch note, at the bottom of Settings, and sent with feedback reports.

## Hotfixes
Anything that breaks playing, posting runs or the leaderboard goes straight to `main` at any time. Add it to the next batch's notes (or its own small entry if players noticed).

## Cadence
No fixed schedule: the user: "the timings of releases dont really matter". Release when a batch is ready and the user says so. Claude never pushes or merges to `main` without being asked.
