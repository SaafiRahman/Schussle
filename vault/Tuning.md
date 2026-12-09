---
tags: [log, feel]
updated: 2026-12-08
---
# Tuning

Config values tried (`src/config.ts`) and how they felt, from the user's feedback. Newest first. Targets are in [[Skiing Feel]].

## 2026-12-08: feel signed off for now
User: speed looks good, but hard to judge without real level design; feel is good enough to move on. Revisit turning/carve/speed once M2 tracks with gates exist.

## 2026-12-08: backwards skiing
**Feedback:** carve changes feel way better. Asked for backwards skiing (facing uphill used to stop you dead).
**Change:** `allowBackwards` true, `switchGripMul` 1.0. Measured: facing uphill with no input reaches 82 km/h backwards after 3 s.

## 2026-12-08: carve toned down (second playtest)
**Feedback:** you slow down way too quickly, and carve turns so fast that things get too easy. Hard to judge on a big wide straight slope; narrower/tighter slopes would help.
**Measured before:** carve + full steer from 90 km/h → 30 km/h in 0.8 s; holding it spun the skis 453° (pivoting on the spot).
**Changes:**
- New slip-angle limit: skis can't point more than ≈37° (`maxSlipSin` 0.6) from the direction of travel, ≈64° at full carve (`carveMaxSlipSin` 0.9); off below `pivotSpeed` 3 m/s.
- Carve ramps in over `carveRise` 0.3 s (fades over `carveRelease` 0.12 s), so taps are gentle.
- `carveRadiusMul` 0.6 → 0.75, `carveBrake` 6 → 3, `skidBrake` 18 → 9 (longer, slidier stops), `skidDrag` 0.5 → 0.3.
**Measured after:** carve + steer 90 → 30 km/h in 1.17 s (turning 265°, mostly from ending up pointing uphill). A 90° carve turn at 90 km/h: 0.47 s, exits at 78 km/h (normal turn: 0.57 s, exits 81).
_Waiting for the user to try it._ A winding, narrower test corridor would make this easier to judge (offered; the real one comes with the M2 generator).

## 2026-12-08: turning now depends on speed (first playtest)
**Feedback:** good starting point, but turning felt like three fixed radii (normal, tuck, carve); speed barely changed it.
**Cause:** turn rate only blended 4.0 → 2.75 rad/s up to 26 m/s and was constant above that; tuck/carve were flat multipliers.
**Change:** turning is now by radius, `radius = radiusMin + radiusGrowth × speed²`, rate = speed ÷ radius (floor `turnRateMin` 2.2, cap `turnRateMax` 4.0). Tuck/carve multiply the radius (`tuckRadiusMul` 2.5, `carveRadiusMul` 0.6). Values: `radiusMin` 0.5, `radiusGrowth` 0.0125. Removed `turnRateSlow/Fast`, `turnSpeedRef`, `tuckSteerMul`, `carveTurnMul`.

| Speed | Normal 90° turn | Tuck | Carve |
|---|---|---|---|
| 30 km/h | 0.45 s, r 2 m | 1.03 s, r 5 m | 0.28 s, r 1.3 m |
| 60 km/h | 0.45 s, r 4 m | 1.15 s, r 10 m | 0.28 s, r 2.5 m |
| 90 km/h | 0.57 s, r 8 m | 1.42 s, r 21 m | 0.35 s, r 5 m |
| 130 km/h | 0.70 s, r 16 m | 1.70 s, r 41 m | 0.43 s, r 10 m |

_Waiting for the user to try it._ Knob for "more speed effect": raise `radiusGrowth`.

## 2026-12-08: starting values (before playtest)
Picked to hit the [[Skiing Feel]] targets; measured with `npm run check`.
- `downhillAccel` 15, `drag` 0.02, `snowFriction` 0.4 → top ≈ 99 km/h, 90% of it after ~3.8 s (first try 11 / 0.0157 took 4.7 s, too slow).
- `tuckDragMul` 0.65, `tuckAccelMul` 1.1 → tuck top ≈ 132 km/h (+33%).
- `turnRateFast` 2.75 (was 2.4 → 0.70 s), `turnRateSlow` 4.0, `steerRise` 9 → 90° turn at cruise 0.62 s.
- `gripAccel` 60: full lock at top speed slides a little; tuck steering never skids; carve always skids.

_No playtest feedback yet._
