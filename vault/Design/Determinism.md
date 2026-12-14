---
tags: [design, tech]
updated: 2026-12-10
---
# Determinism

Replays store only inputs, so the simulation must give identical results in every browser and in Node. Ask the user before changing these rules.

- **Fixed timestep**: 60 ticks/s, separate from rendering. Rendering interpolates between ticks.
- **Inputs** recorded per tick as a bitmask (left, right, tuck, carve), stored run-length encoded.
- **No `Math.random()`** in the sim or generator. Seeded PRNG (mulberry32) seeded from the date.
- **No `Math.sin/cos/tan/atan2/exp/pow`** (non-integer) in the sim: results can differ between browsers. Use our own implementations in `src/sim/math.ts`. `+ − × ÷` and `Math.sqrt` are safe. Rendering may use anything.
- Sim lives in `src/sim/` with **no Three.js imports**, so it runs in Node (cheat checks, video renderer).
- **Test:** replaying a recorded run gives the exact same finish time, to the tick.

## Replays in the game (Milestone 4)
- A run's inputs are recorded from your first input until you finish (one mask per tick). A new personal best is saved with them (RLE, `skidle.best.<date>.<seed>.<reroll>` in localStorage) only after replaying them gives **exactly** the same race time.
- On load the saved inputs are replayed again; if the time no longer matches (physics tuned in `config.ts` since), the best time stays but there's no ghost or replay until you set a new best.
- The ghost steps one tick for each of yours, starting on your first input, so you race it on the same clock.
- Verified 2026-12-10: a 2186-tick run recorded in Chrome replayed to 36.42692643669945 s exactly, on save, after a reload and in the watch-replay view.

Related: [[Track Generation]], [[Tech Stack]].

## Runs are checked on the server
`supabase/functions/run` packs `src/sim` and skis every posted run again: the time, medals and title stats come from there, never from the player's game. After changing the simulation or its numbers: `npm run run:deploy`, then publish the site (`npm run build` refuses until it's done).
