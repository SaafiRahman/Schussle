---
tags: [design, tech]
updated: 2026-12-16
---
# Tech Stack

- **Three.js** + **TypeScript** + **Vite**
- **Node 22.12 or newer** (or 20.19+). Vite 8's bundler (Rolldown) refuses older Node, and npm then silently skips its Windows binary, so `npm run dev` fails with "Cannot find native binding". Fix: newer Node, then delete `node_modules` and `npm ci`.
- **Custom movement physics** (no physics engine): skier moves over a heightmap with our own math. See [[Determinism]].
- **Supabase** for leaderboard and run storage. Project `Schussle` (URL `https://cfjevgajijccnodwqbqf.supabase.co`, publishable key in `src/net/online.ts`; both public by design). `@supabase/supabase-js` is lazy-loaded (own ~57 KB gz chunk) after the game starts. Database: `supabase/schema.sql` (+ generated shop/medals/quests SQL). Push with `npm run db` (runs every changed file through the Management API; token in `.env.local`; all safe to re-run). Don't ask the user to paste SQL by hand. With many players online, re-running the whole schema can deadlock with live requests (2026-12-20): push single functions, or do it at a quiet time. Supabase: org on **Pro**, project on **Micro** compute since 2026-12-20 (Nano ran out of room at ~300 players a day: see [[Decisions]]). The game keeps its calls down: streak/quests aren't re-asked once done for the day, title reloads are batched.
  - Anonymous sign-in on first visit; tables `profiles` (name, unique case-insensitive) and `runs` (best per player per day+track, with RLE inputs). RLS on and no direct table access: only the functions `my_name`, `set_name`, `submit_run`, `board` (security definer) for signed-in users.
  - Server rules: name trimmed/squeezed/NFC-normalized, 3–16 chars of English + accented Latin letters, digits, space, `_ . -`, at least 2 letters/digits; word filter (`is_bad_name`, same lists as `src/net/names.ts`) after removing accents (`fold_name`); unique ignoring case and accents; runs only for today's Eastern date (+15 min grace), 5–900 s, ticks must match the time, keeps the faster run.
  - Runs are keyed by `track` = `seed.reroll.generatorVersion`, so a regenerated mountain gets a fresh board.
- Static site deploy (Vercel, Netlify or Cloudflare Pages).
- Free CC0 low-poly assets to start (Kenney, Quaternius). Toon look via `MeshToonMaterial` + outlines.

Ask the user before adding any dependency not listed here.

Versions in use: Vite 8, TypeScript 7, Three.js 0.187.

- **Daily analytics email** (2026-12-23): `daily_report(day)` in `supabase/report.sql` works out a game day's numbers; the `report` Edge Function (`supabase/functions/report`, layout in `email.ts`) sends them through **Resend** (free tier; `RESEND_API_KEY`, `REPORT_TO` in `.env.local`); pg_cron + pg_net call it every night at 12:30 am ET (since 2026-12-24). `npm run report` previews any day in the browser, `npm run report -- --send` sends now, `npm run report:deploy` puts it online and schedules it.

## Code layout
- `src/config.ts`: every tunable number, one comment each (SIM, TERRAIN, SKI, CAMERA, VISUAL).
- `src/sim/`: deterministic simulation, no Three.js. `math.ts`, `terrain.ts`, `skier.ts`, `replay.ts`. Imports use `.ts` extensions so Node can run it directly.
- `src/render/`: Three.js only (world, skier view, chase camera). `src/input.ts` maps keys/touch to the input bitmask; `src/speedometer.ts` is the speed HUD; `src/main.ts` is the fixed-step loop with interpolation.
- `replay/index.html` + `src/replay/`: the overlay video page. Private: runs only locally (`npm run video`), never in the live build. Draws with Three.js, words on a 2D canvas, turns that into an MP4 frame by frame with the browser's `VideoEncoder`.
- `scripts/check-determinism.ts` (`npm run check`): bot run + replay must match exactly; prints feel numbers.
