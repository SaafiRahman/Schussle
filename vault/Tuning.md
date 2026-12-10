---
tags: [log, feel]
updated: 2026-12-10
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

## 2026-12-08: Milestone 2 numbers (untested by the user yet)
- AIR: gravity 16, steerMul 0.2, landTolerance 0.3, lossPerSlope 0.9, maxLoss 0.55, sideLoss 0.6. A clean 0.9 m kicker costs ~5% speed, a 1.6 m kicker 8–20%; the cliff costs ~1% at speed and ~10% when slow.
- CRASH: tumbleTime 0.8 s, keepSpeed 0.3, getting up facing downhill.
- GEN shortcuts: span 130–200 m, route bulge 26–36 m → saves ~0.6–3.4 s.

## 2026-12-08: first M2 playtest (user)
- "A bit too easy … not enough obstacles … more jumps." Missing a gate to take a bigger cut can be worth it.
- Changes: missedGatePenalty 2 → 1.5 s (user's call); gate width [13, 7.5] → [10, 6]; offset [1.5, 7] → [3, 8.5]; jumps [1, 3] → [2, 5]; piste obstacles 1/1400 → [1/900, 1/260]; line clearance 4 → [3.5, 2.2]; cliffside edges with shoulder [14, 5] m.

## 2026-12-08: playtest 2 (user)
- Jumps: "no reason to ever do a jump because you just lose speed." Wants a speed boost for a correct landing and air control to line it up.
- Gates: too far apart and spread too wide; around shortcuts you can be forced to miss ~4 gates.
- Tracks: "still a bit too weird".

## 2026-12-10: gate layout after playtest 2 (generatorVersion 3)
- GEN.gates: spacingSeconds 1.3 → 1.1, offset [3, 8.5] → [2, 4.5], shortcutOffset removed, shortcutGates 3 over [0.15, 0.85] of the span, shortcutEndClear 8, clearAfterJump 40 → [40, 50].
- GEN.shortcuts.bulge [26, 36] → [30, 40].
- Result: 11–25 gates per day, typical gap 26–60 m (wider inside shortcut detours and around jumps); shortcuts save 0.5–3.5 s.
- _Waiting for the user to try it._

## 2026-12-10: jumps simplified (after the user rejected the pitch model)
- AIR: steerMul 0.2 → 0.5 (air steering now turns velocity as well), landBoost 0.06, boostMinAir 0.35 s. Removed the pitch, landing-loss and quality numbers.
- `npm run check`: every kicker/cliff gives +4…+7 km/h (60–120 km/h approach).
- Knobs: `landBoost` (size of the boost), `steerMul` (air steering).
- _Waiting for the user to try it._

## 2026-12-10: top speed +20 % (user: "fun to go fast")
- SKI.drag 0.02 → 0.014. Normal top 97 → 116 km/h (90 % after 3.2 s), tuck 126 → 151 km/h (3.8 s).
- HUD.speedBarMax 150 → 180; CAMERA.speedForMax 32 → 38 m/s (FOV keeps widening to the new speeds).
- Generator: expectedSpeed 21 → 25, bendSpacing [150, 75] → [178, 90]; bot.maxRerolls is 60.
- Note: above ~100 km/h a full-lock turn now skids a little (grip limit 60 m/s²). Knob if turns at top speed feel too slidey: SKI.gripAccel.
- _Waiting for the user to try it._

## 2026-12-10: boost grows with air time (user request)
- AIR: landBoost 0.06 → 0.04 (at boostMinAir 0.35 s), boostPerAirSecond 0.08, maxBoost 0.2.
- `npm run check`: kickers +5…+12 km/h (0.8–1.25 s of air, 60–120 km/h approach); the 2.4 m cliff +4…+6 km/h (only 0.52 s of air).
- Generator: shortcut span [130, 200] → [155, 240] m; bot.maxRerolls 60 (Saturday needed 30).
- _Waiting for the user to try it._


## 2026-12-10: corner size (generatorVersion 8)
- User: Tuesday's "hairpin" wasn't one. v7 values were too timid (hairpin heading ±0.85–1.15 rad, legs 18–32 m; course drifted ~20 m sideways).
- Now in `GEN.route`: maxHeading 1.4; hairpin heading [1.2, 1.4], traverse [40, 70], radius [26, 18]; scurve heading [0.75, 1.1], gap [10, 22], radius [40, 24]; sweeper heading [0.6, 1.05], radius [100, 60]; hairpin weight [0.12, 0.4]; xSoft 70, xMax 200. Jumps: maxHeading 0.95, maxTurn 0.25.
- Result: hairpins 142–155°, courses swing 100–190 m sideways, 2–4 jumps a day.
- _Waiting for the user to try it._

## 2026-12-10: gravity and moguls
- User: moguls launch you constantly; whole game feels floaty.
- Measured (sim, Wednesday moguls, no input): g 16 → 69 % / 92 % / 99 % of the time airborne at 54 / 90 / 119 km/h, hops up to 11 m high. Kicker 1.25 m at 108 km/h: 1.1 s air.
- Tried: AIR.gravity 26, absorb 3, mogulGrip 0.4 → moguls 0 % airborne, kickers 0.55–0.8 s.
- User: "reduced way too much… you don't jump at all", camera shakes the whole time. Wants little mogul hops, airtime between before and now.
- Grip sweep (g 20, grip 0…0.25): all-or-nothing. Hop cap alone: no help (the trough behind each crest is ~1.1 m deep). Pull ×2/3/4/5 sweep → ×4: 23 / 57 / 83 % airborne at 54 / 90 / 119 km/h, hops ≤ 0.17–0.37 s.
- Now: gravity 20, absorb 3, mogulHop 2.2, mogulPull 4, boostMinAir 0.3, boostPerAirSecond 0.13; CAMERA.vertLag 0.12. Kickers 0.68–1.02 s air, boosts +6 / +10 / +14 km/h at 60 / 90 / 120.
- _Waiting for the user to try it._
