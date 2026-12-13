---
tags: [progress]
updated: 2026-12-13
---
# Milestones

Build in order, one per session if possible. Stop at the end of each, summarize, explain how to run it, update the vault.

| # | Milestone | Status |
|---|---|---|
| 1 | **Skiing feel prototype**: Vite + Three.js + TS, noisy sloped heightmap, capsule skier, chase camera, all controls, timer, instant restart, all numbers in `src/config.ts`. Most important; stop for the user to tune. | done (2026-12-08); feel signed off for now |
| 2 | **Track generator + gameplay**: offline generator → daily track JSON; game loads today's. Gates, trees, rocks, jumps, shortcuts, snow types, checkpoints, collisions, tumbles, penalties, finish screen. | done (2026-12-10): built 2026-12-08, playtest fixes and track overhaul (corners, terrain types) [[2026-12-10]]; user: "pretty good" |
| 3 | **Look and feel**: toon shading, outlines, low-poly skier/trees, snow spray, speed FOV, landing shake, wind/carve sounds, 3-2-1 countdown, green/red splits, mobile touch controls. | done (2026-12-10): skier model + poses, props kit, snow spray, ski tracks, landing shake, sounds + volume setting, countdown, personal best + green/red splits, touch + portrait, readable moguls; user signed off after playtest fixes [[2026-12-10]] |
| 4 | **Replays and ghosts**: record inputs per tick, local PB (try/catch around localStorage), ghost of best run, verify replay reproduces exact finish time. | **done** (2026-12-10, signed off and committed): best run's inputs saved, see-through ghost + faint line, live gap, ghost toggle, watch-best replay; replay verified exact in Chrome. Also: mandatory gates (miss = void, Backspace back to last gate, next-gate arrow, 0.75 m grace), generator 11 [[2026-12-10]] |
| 5 | **Leaderboard**: Supabase; display name (no login) + anonymous account; submit time + inputs; today's top 100 and your rank. | **done** (2026-12-10): anonymous accounts, display names with filter, best run per day posted with inputs, top 100 + your rank; user tested the full finish flow [[2026-12-10]] |
| 6 | **Overlay video page**: `/replay` loads a date's top N, simulates all at once, colored trails at 1080×1920, winner glows, top 3 named, crash graveyard; saved as MP4 frame by frame with `VideoEncoder`. | done 2026-12-13, approved by the user and pushed; a real TikTok upload still to try [[2026-12-13]] |
| 7 | **Deploy**. Live at https://schussle.com (Vercel, builds from GitHub) since 2026-12-12. | done |

## Added 2026-12-11 (before deploy, one by one)
User asked for these before M7. Status: todo unless marked.

| # | Feature | Notes |
|---|---|---|
| A | **Ghosts wear the player's skin** (done 2026-12-11, user: works great) | Send each run's outfit + trail with the run; ghosts (and later the overlay video) show it. Small, and needed for M6. |
| B | **Daily medals** (bronze / silver / gold, like Trackmania) (done 2026-12-11: reveal, gentle bot times) | Medal times per track; reward depends on the medal. |
| C | **Currency** (done 2026-12-11) | Earned only (medals, first run, streaks, podium). Never bought. |
| D | **Shop** (done 2026-12-11 as the Cases screen inside Customize; no direct buying yet) | Spend currency on skins. |
| E | **Cases** (done 2026-12-11) | Bought with earned currency only; odds shown, duplicates refund, pity counter. |
| F | **Titles** (done 2026-12-11: 30 titles, run ones unlock mid-run, coins per title) | Earned titles you can show off. |
| G | **Profile page** (built 2026-12-11; SQL to run) | Shows medals, titles, outfit; made to look good on TikTok. |

Rules from [[Cosmetics and Economy]] still apply: cosmetic only, real money never buys anything random.
 [[2026-12-08]] (M1 and M2), [[2026-12-10]] (M2 to M5, UI redesign, customize; committed and pushed 607eefa), [[2026-12-11]] (economy list, ghost skins).
