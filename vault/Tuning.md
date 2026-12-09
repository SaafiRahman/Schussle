---
tags: [log, feel]
updated: 2026-12-08
---
# Tuning

Config values tried (`src/config.ts`) and how they felt, from the user's feedback. Newest first. Targets are in [[Skiing Feel]].

## 2026-12-08: starting values (before playtest)
Picked to hit the [[Skiing Feel]] targets; measured with `npm run check`.
- `downhillAccel` 15, `drag` 0.02, `snowFriction` 0.4 → top ≈ 99 km/h, 90% of it after ~3.8 s (first try 11 / 0.0157 took 4.7 s, too slow).
- `tuckDragMul` 0.65, `tuckAccelMul` 1.1 → tuck top ≈ 132 km/h (+33%).
- `turnRateFast` 2.75 (was 2.4 → 0.70 s), `turnRateSlow` 4.0, `steerRise` 9 → 90° turn at cruise 0.62 s.
- `gripAccel` 60: full lock at top speed slides a little; tuck steering never skids; carve always skids.

_No playtest feedback yet._
