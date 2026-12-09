---
tags: [design, tech]
updated: 2026-12-08
---
# Determinism

Replays store only inputs, so the simulation must give identical results in every browser and in Node. Ask the user before changing these rules.

- **Fixed timestep**: 60 ticks/s, separate from rendering. Rendering interpolates between ticks.
- **Inputs** recorded per tick as a bitmask (left, right, tuck, carve), stored run-length encoded.
- **No `Math.random()`** in the sim or generator. Seeded PRNG (mulberry32) seeded from the date.
- **No `Math.sin/cos/tan/atan2/exp/pow`** (non-integer) in the sim: results can differ between browsers. Use our own implementations in `src/sim/math.ts`. `+ − × ÷` and `Math.sqrt` are safe. Rendering may use anything.
- Sim lives in `src/sim/` with **no Three.js imports**, so it runs in Node (cheat checks, video renderer).
- **Test:** replaying a recorded run gives the exact same finish time, to the tick.

Related: [[Track Generation]], [[Tech Stack]].
