---
tags: [design, tech]
updated: 2026-12-08
---
# Tech Stack

- **Three.js** + **TypeScript** + **Vite**
- **Custom movement physics** (no physics engine): skier moves over a heightmap with our own math. See [[Determinism]].
- **Supabase** for leaderboard and run storage (Milestone 5, not before).
- Static site deploy (Vercel, Netlify or Cloudflare Pages).
- Free CC0 low-poly assets to start (Kenney, Quaternius). Toon look via `MeshToonMaterial` + outlines.

Ask the user before adding any dependency not listed here.

Versions in use: Vite 8, TypeScript 7, Three.js 0.187.

## Code layout
- `src/config.ts`: every tunable number, one comment each (SIM, TERRAIN, SKI, CAMERA, VISUAL).
- `src/sim/`: deterministic simulation, no Three.js. `math.ts`, `terrain.ts`, `skier.ts`, `replay.ts`. Imports use `.ts` extensions so Node can run it directly.
- `src/render/`: Three.js only (world, skier view, chase camera). `src/input.ts` maps keys/touch to the input bitmask; `src/speedometer.ts` is the speed HUD; `src/main.ts` is the fixed-step loop with interpolation.
- `scripts/check-determinism.ts` (`npm run check`): bot run + replay must match exactly; prints feel numbers.
