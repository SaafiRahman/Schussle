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

## Hotfixes
Anything that breaks playing, posting runs or the leaderboard goes straight to `main` at any time. Add it to the next batch's notes (or its own small entry if players noticed).

## Cadence
No fixed schedule: the user: "the timings of releases dont really matter". Release when a batch is ready and the user says so. Claude never pushes or merges to `main` without being asked.
