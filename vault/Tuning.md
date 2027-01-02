---
tags: [log, feel]
updated: 2027-01-01
---
# Tuning

Config values tried (`src/config.ts`) and how they felt, from the user's feedback. Newest first. Targets are in [[Skiing Feel]].

## Living mountain: trees, clouds, snow dust (2027-01-01, for 1.5)
- **Trees** (`LIFE.trees`). User: barely noticeable; then: they rustle well before you reach them, and it should depend on speed; then: "way too much where im going slow. reduce that way more". Now nothing below 7 m/s (25 km/h) and a late build-up (`curve` 1.8). Share of the full shake: 54 km/h 38 -> 7%, 72 km/h 49 -> 17%, 108 km/h 72 -> 47%, 151 km/h still 100%. Falling snow and small trees you ski over follow it. User: "still too strong, and can happen from too far away". Now `gap` 9 -> 4 m and fading to nothing at the edge, `lean` 0.25 -> 0.13, `brushLean` 0.55 -> 0.35, `snowGap` 3.4 -> 2.2, and trees far ahead no longer shake by themselves (they still drop a little snow). Not confirmed yet.
- **Deer and hares**. User: they "phase into the ground" when they despawn (they shrank to nothing on the snow). Now they run at least 3.2 s, stop where there's room, look back, and run again if you follow. They also go round cliffs (a hare could drop 46 m). Not confirmed yet.
- **Cloud shadows** (`LIFE.clouds`). User: too weak; then darkness good, but sharp edges and holes "like a piece of cheese", and too fast. Now rounded clouds, slower. "These effects look good."
- **Blowing snow** (`LIFE.drift`). User: a flat texture on the ground, not dust. Now real drifting wisps (`render/dust.ts`). "These all look good."

## Graphics detail and gates (2026-12-31, untested by the user yet)
- `SURFACE` in config: `cell` 9 m rock blocks (5.5 with random snow looked like camouflage), `tilt`, `ripple`, bank and hollow colours, `sparkle`. `SKY`: clouds, ranges, plumes, sun direction. Lowest graphics level turns the surface detail off (`GRAPHICS.levels.surface`).
- Speed (PC, Feb 13, old and new alternating): 148-149 vs 147 fps, 4.15 ms on the graphics card both ways. Triangles in the whole scene 378k to 386k (Feb 27: 360k to 368k).
- Gates: first version (`beamRadius` 0.3, `beamBase` 0.42): user: "too thick and strong". Now `beamRadius` 0.14, `beamBase` 0.24, `beamArrowWhite` 0.3, `postRadius` 0.28 (was 0.44), `postBase` 0.4, `postArrows` 0.5.

## Music build-up (2026-12-29, for 1.4, not committed)
- User: you are almost always above 110 km/h, and the 8 and 15 km/h steps go by before you'd notice. Right: over 48 real runs (Dec 22-28) the median speed was 117 km/h, 121 after 3 s; everything was in by about 3 s and the melody was heard 72% of the time.
- Now (`MUSIC` in `src/config.ts`): bass 20-40 km/h, arpeggio 45-70, kick 75-95, drums 100-120, melody 130-155; `rise` 0.7 → 1.2 s, `fall` 3.5 → 2.5 s. On the same runs: melody half in at about 6 s, heard 27% of the time, not at all in 9 of 48. User, same day: "ok the music is good".

## 2026-12-26: 1.4 look and sound (untested by feel yet)
- **Feedback:** new animations hard to notice. `SKIER_LIFE` raised a lot (land 9 → 24, look 24 → 40°, air arms 13 → 34°, push 38/52 → 62/78°).
- **Feedback:** too flaily after that. Now: air arms 4°, turn arms 8°, one push of 34/40°, look 26°, land 17, springs barely bounce (0.75 to 0.8). Lesson: show movement with the knees and body, keep the arms quiet. User: "a bit better" (from a video, not played yet).
- Starting guesses, no physics: `CAMERA.roll` 0.24 (max 3.5°), `CAMERA.landDip` 0.42 m, `CAMERA.airBack` 1.6 m, `SKIER_LIFE`, `MUSIC.layers` and `mix`, `CASES.crackWait` and `hush`.

## 2026-12-16: new feature physics (untested by feel yet)
- `SKI.bermGripMul` 1.6, `SKI.bermTurnMul` 1.3 (banked corners), `AIR.rollerHop` 3 m/s (no boost off rollers), `AIR.pitLandMul` 0.6 (landing in a gap jump's pit). Starting guesses; waiting on the user's feel feedback.
- Steep pitches ×1.3–1.6 of the day's grade, flats ×0.4–0.6 (`GEN.profile`): grades now range ~0.07–0.52.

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

## 2026-12-10: top speed +20% (user: "fun to go fast")
- SKI.drag 0.02 → 0.014. Normal top 97 → 116 km/h (90% after 3.2 s), tuck 126 → 151 km/h (3.8 s).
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
- Measured (sim, Wednesday moguls, no input): g 16 → 69% / 92% / 99% of the time airborne at 54 / 90 / 119 km/h, hops up to 11 m high. Kicker 1.25 m at 108 km/h: 1.1 s air.
- Tried: AIR.gravity 26, absorb 3, mogulGrip 0.4 → moguls 0% airborne, kickers 0.55–0.8 s.
- User: "reduced way too much… you don't jump at all", camera shakes the whole time. Wants little mogul hops, airtime between before and now.
- Grip sweep (g 20, grip 0…0.25): all-or-nothing. Hop cap alone: no help (the trough behind each crest is ~1.1 m deep). Pull ×2/3/4/5 sweep → ×4: 23 / 57 / 83% airborne at 54 / 90 / 119 km/h, hops ≤ 0.17–0.37 s.
- Now: gravity 20, absorb 3, mogulHop 2.2, mogulPull 4, boostMinAir 0.3, boostPerAirSecond 0.13; CAMERA.vertLag 0.12. Kickers 0.68–1.02 s air, boosts +6 / +10 / +14 km/h at 60 / 90 / 120.
- _Waiting for the user to try it._

## Skier poses (2026-12-10)
- `SKIER_POSE.steerCarve` 0.6 → 0.35: user couldn't tell carving (S) apart from plain steering. Carve+steer = full carve lean; S alone = Brake (snowplow) pose.

## Trees and rocks (2026-12-10)
- Props kit, picked by scenario; trees sized ×1.15 from collision radius, `LOOK.propOutline` 0.045, edge decor spacing 7 m / chance 0.45. User: "looks pretty nice". No changes.

## Milestone 3 game feel, starting values (2026-12-10, not yet playtested)
- Spray `SPRAY`: carveRate 160/s, skidRate 140/s, turnRate 35/s, powderRate 22/s, bits 0.05–0.13 m, life 0.35–0.8 s, burst 70.
- Shake `CAMERA`: shakeMax 0.35 m, decay 1.8/s, landShakeMinAir 0.3 s, landShakeMin 5 m/s, landShakeFull 14 m/s, crashShake 0.75. Measured impacts: mogul hops 4–7 m/s, big jumps 9–10 m/s.
- Audio `AUDIO`: master 0.7, wind 0.35, hiss 0.22, land 0.9, crash 0.9, gate 0.12, beep 0.16.
- Countdown step 0.6 s; touch drag 6% of screen height; portrait FOV ×1.3, cap 100°.
- User first reaction: "this is not bad". Detailed feel feedback still to come.
- 2026-12-10: user: sound effects "super loud". Added a volume slider in the settings panel, starting at `AUDIO.defaultVolume` 0.5 (= half the old loudness). Player setting saved in localStorage.
- 2026-12-10: user: not enough snow spray when turning. Spray: turnRate 35 → 110/s (and 35% of it even at low speed, `turnMinSpeed`), extra sideways throw from steering (`turnKick` 3 m/s), carveRate 160 → 220, skidRate 140 → 200, bits bigger (0.07–0.19 m), thrown higher, a touch bluer (0xe8f0fa) so they read on white snow, maxBits 600 → 1200. Awaiting the user's verdict.
- Ski tracks `TRACKS` (new): groove 0.09 m, gap 0.26 m, smear band 0.9 m at full skid (carve smears 70%), colour 0xcbd8ea multiplied onto the snow, a piece every 0.35 m, 6000 pieces per ski kept.
- 2026-12-10: user: carve L/R poses look great, plain and tucked turns too subtle, "exaggerate them". Cause: plain and tucked turns only blended 35% into their poses (`steerCarve`). Now `SKIER_POSE`: steerLean 0.8 (plain → Carve_L/R), tuckTurnLean 1.25 (Tuck_L/R, extrapolated past the authored pose), turnLowSpeed 0.5, plus a whole-body bank onto the edges: bankPlain 10°, bankTuck 15°, bankCarve 4°. Awaiting the user's verdict.
- 2026-12-10: user: pole shafts clip through the body in tucked turns, "angle them outwards". `SKIER_POSE.poleSplayYaw` 18° (outward seen from above) and `poleSplayRoll` 8° (outward seen from behind), applied to the hand bones by tuck weight. User: "a bit too outwards", wants the middle → yaw 9°, roll 4° (inside pole near the leg again in tucked turns) → tried 12°/6°; user: back to 9°/4°, and instead push the outside pole of a tucked turn out (left pole when turning right): `poleTurnSplayYaw` 10°, `poleTurnSplayRoll` 6° extra, weighted by turn × tuck.
- 2026-12-10: user: moguls hard to see and too many, wants room to swerve between them. Generator 10: `mogulShape` 'bumps', `mogulSpacing` 7.5 m (crest to crest), `mogulHeight` 0.8 m (was an egg-crate of ±0.55 m, 5.5 m). Render: mogul cells split 3×3, `LOOK.mogulShade` 1.8 (1.1 looked too soft). Awaiting the user's verdict.
- 2026-12-10: user: on ice the trail should be smaller and a different colour, and spray reduced or gone. Ice now gets its own track layer: thin white scratches (`TRACKS.iceColor` white, `iceOpacity` 0.35, `iceWidth` 0.04 m, `iceSmearWidth` 0.35 m) instead of grooves. `SPRAY.iceMul` 0: no spray or landing bursts on ice (crash bursts kept).
- 2026-12-10: user (racing the ghost): jumps hinder or give no clear advantage. Measured on a test slope, time saved per jump [kicker 0.9 / kicker 1.6 / cliff 2.4]: old boost 0.03/−0.02/−0.03 s. Swept: bigger boost only (0.12+0.3/s, max 0.4) → 0.25/0.20/0.08; carry 1.5 s @0.4 with the old boost → 0.25/0.20/0.20; **chosen: landBoost 0.08, boostPerAirSecond 0.2, maxBoost 0.3, boostCarry 1.5 s, boostDragMul 0.4 → 0.37/0.32/0.27 s** (tucked, 90 km/h). Stronger option if needed: carry 2 s @0.3 → ≈ 0.5 s.
- 2026-12-10: gate overhaul (generator 11, see [[Decisions]]): `GEN.gates.spacingSeconds` 1.1 → 5, `minGapSeconds` 2.5, `shortcutGateBefore` 25 m, `shortcutGateAfter` 20 m; `RACE.missedGatePenalty` removed; `CRASH.missedGateBack` 8 m. Dec 7–20 regenerated: 4–9 gates per run (Mon 14th only 4 over 26 s). Awaiting the user's verdict; 4 s spacing would give ≈ 5–12.
- 2026-12-10: user wanted gates more forgiving than they look → `GATES.grace` 0.75 m (sim counts you through up to 0.75 m outside each pole; drawn gate unchanged). Generator/bot still judge strictly, so tracks didn't need regenerating.

## Launch cap (2026-12-10)
- `AIR.maxClimbSlope` 0.5 (kicker lips are at most 0.31), `AIR.climbSlack` 1.5 m/s. Lower them if odd hops remain; raising maxClimbSlope above ~1 brings the wall launches back.

## Collisions and falls (2026-12-10)
- `CRASH.treeHitHeight` 1 (cone as tall as the 6 m obstacle height), `CRASH.treeTipShrink` 0.6, `CRASH.airFallDepth` 3 m. Lower airFallDepth (e.g. 2) if falls feel slow to reset.

## Background mountains (2026-12-10, starting values)
- `SCENERY`: peakHeight 170 m, peakRamp 320 m, rangeRise 0.12, wallEase 10 m, crags 14 m, cliffRun 34 m, valleyBelowDrop 110 m, cell 10 m (raise for phones if needed), reach 650 m, rock 0x6f7fa3. First try (peaks 330 m, rise 0.35) gave pale walls filling the sky.

## Gates and arches (2026-12-10, starting values)
- Gate banner bottom 4.6 m above the snow (the chase camera passes about 1–2 m above the gate's snow, so no clipping); arrow at 7.6 m; light bar pulse 1.6/s.
- Finish arch 9 m, start arch 10 m (at 7 m its beam showed as a dark strip at the top of the starting view).

## Run length (2026-12-10)
- v12 targets (Mon 26 … Sat 54 s bot) gave sub-20 s player runs on Mondays. v13: Sun 44, Mon 36, Tue 38, Wed 41, Thu 44, Fri 48, Sat 56 (bot s), jitter ±3. Rule of thumb: player time ≈ fastest bot shortcut time × 0.9.

## 2026-12-10: Customize preview framing
- User: on desktop the skier was small and off to the side. Now the camera frames the skier in the centre of the empty area between the category list and the card, filling `COSMETICS.previewFill` (0.78) of its height; distance follows the screen size.
- 2026-12-10: user saw skis half in the snow on the Customize preview. Skier now lies along the slope (`slopeTilt 1`); set lower for a more upright body.
- 2026-12-10: user: side mountains looked like plain snow slopes. Now rock with snow ledges: `snowSlope 0.74`, `snowLine 28`, `snowCap 120`, rock `0x6f7591` / dark `0x4b4f66` / light `0x8b91aa`.

## Medals (`GEN.medals`, 2026-12-11)
- First try: bronze 1.0 × bot, silver 0.92 / gold 0.78 × bot best line. User: too hard ("Dec 7 gold, I don't know how you're supposed to get that"); days without shortcuts were worst (gold 22% under the bot).
- Now: bronze 1.08, silver 0.95, gold 0.86. Dec 7: 19.0 / 21.0 / 23.9; Dec 11: 31.8 / 35.1 / 47.9. Recomputed all files with `npm run medals -- --force`.
- Still too hard on Dec 7 (easy day, no shortcuts, "not much place to cut time"). The bot can't measure how much a track has to cut: even at its most aggressive it does Dec 11 in 36.7 s vs the user's 25.95, and Dec 7 stays 22.1 s.
- Tried author times (Trackmania style: user's own run sets medals). Built, then **dropped at the user's request** before use.
- **Now:** gold = bot's fastest line + 35% of the shortcuts' saving (no shortcuts: gold = bot time), silver 1.12 × gold, bronze 1.3 × gold. Dec 7: 22.1 / 24.8 / 28.8; Dec 11: 39.5 / 44.3 / 51.4; Dec 12: 46.4 / 51.9 / 60.3. Gold is easy for the user on hard days; that's accepted (more players get medals).
- **2026-12-13:** all runs on the board beat gold by 9-20 s. From 2026-12-14, gold is cut by up to 20% on long days with shortcuts (10% without, nothing at 24 s of bot time or less, so short simple days stay fair); silver takes half the cut, bronze none. Dec 14: 26.9 / 32.4 / 40.3; Dec 19: 40.6 / 51.2 / 66.0. Knobs: `cutFrom`, `cutFull`, `cutPlain`, `cutShortcuts`, `cutSaved`. User after playing Dec 14: "feels pretty good".
- `SNOW.corduroy`: drag 0.85 made Dec 14's first shortcut pointless (saved 0.03 s); 0.9 keeps it worth 1.1 s.

## Exploit caps (2026-12-11)
- `SKI.maxPushGrade` 1.2 (bot max 1.03), `AIR.maxNaturalLaunch` 4 m/s (bot natural take-offs ≤ 1.2, mogul hops 2.2). Raise maxNaturalLaunch if rollers feel dead; the exploit needed 20+.
- 2026-12-11: cliff resets: `CRASH.dropDepth` 4 m (a fall needs a real hole), `CRASH.maxAirLook` 2 s (flight projected to the landing before resetting). User: jumps across gaps were reset though they made it.
- 2026-12-11: camera shots: `CAMERA.glideTime` 1.0 s, `menuAngle` 0.45 rad, `menuFill` 0.62 (first try, not yet played by the user).
- 2026-12-12: user: the crash looked like floating on your head, should be belly on the ground → belly flop (`CRASH_LOOK.bellyHeight` 0.16, `legKick` 45°). User: more flair on a jump boost → `BOOST_FX` (first with a shockwave ring and world streaks; user: not good, wants speed lines round the screen edges, no ring, text upper middle → `lines` 110, `lineSpeed` 3.2, `lineInner` 0.62, `fireBlast` 45, `fovKick` 17°). User: the fall is fine, boost "not too bad"; wants speed lines always, growing with speed → `lineFrom` 13 m/s, `lineFull` 36 m/s. Awaiting playtest.
- 2026-12-12: user on the first jump boost sound: super quiet, delayed, no impact; wants a satisfying thud, an extra whoosh, a little rocket. Two made-up versions rejected; the user then picked real recordings by ear: slow jump T3 quiet + R6, fast jump T2 quiet + R6 (`AUDIO.boost`: level 2.4, thud 0.5, rocket 1, fastFrom 28 m/s, duck 0.3). In game it went on too long (1.3 s) → trails off by landing speed: 0.4 s at 65 km/h to 0.85 s at 130 km/h (`lengthSlow`, `lengthFast`).
- 2026-12-16: a player on Reddit: the boost sound is "way too loud and abrasive". `AUDIO.boost.level` 2.4 → 1.5, `rocket` 1 → 0.75 (the rocket is about 7 dB quieter, the thud about 4 dB). Waiting on the user's ear.

## Touch controls (2026-12-13)
- Drag up = tuck straight ahead (before: tuck and turn). `tuckThreshold` 0.08 of the height, carve stays at 0.06. Awaiting a playtest on a real phone.
- Later that day: user: phone controls still really difficult. Drags removed, four buttons instead: `TOUCH.padSize` 84 px, Button size slider in Settings (`padMin` 60, `padMax` 120, 50 = 84 px), `padFill` 0.5 (0.34 was too faint on day snow). User after trying it live: "100 times better than it was before". Keep this scheme.

## 2026-12-14: track generator 14
- User: easy tracks "way too easy", shortcut obvious, main path doesn't look like a path, no room for improvement. Share of the course that forces you out of the tuck went from 0-22% on Mon-Wed to about 40%. User after playing Dec 14: "feels pretty good".
- `SNOW.corduroy`: drag 0.85 made Dec 14's first shortcut pointless (saved 0.03 s); 0.9 keeps it worth 1.1 s.

## 2026-12-16: redwoods (untested first guesses)
- Redwoods: 1 per 150 m² in groves, 7 m apart, grove piste 1.35× wide.

## Recap v2 cameras (2026-12-17)
- Chase cam "way too close" (was 6.5 m back, 2.6 m up, 64° fixed). Now uses the game's own `CAMERA` numbers: 6.5–9.5 m back, 3–3.8 m up, 62–84° × 1.3 for the tall screen, growing with speed.
- Side view of a jump "too close, basically a chase cam pointed sideways". Now a fixed camera off to the side of the whole jump (`RECAP.sideAway` 18 m + 0.3 m per metre of jump, 5 m up, lower side of the slope), turning partly to follow (`sideFollow` 0.55).
- Script said "X takes the lead" twice. Now a lead must hold 3 s (`RECAP.leadHeld`), each skier is named once, the two lines are worded differently, and a chase shot with a lead line follows the skier it names.
- Round 2 (same day): user: the finish showed early ("star wins", then replays). Now every replay comes before the winner's finish, which is always the last shot before the results; a close finish runs on until 2nd is home ("star beats pister by 0.45 seconds!"). The close-finish replay is gone.
- Round 2: side cam "still basically a chase cam off to the side". Now a cameraman who never moves: 45 m + 0.6 m per metre of jump off to the side, long lens (30°), only pans to follow the skier, standing at least 3 m above the jump's middle so the slope stays behind the skier (from below it was all sky), raised further if snow blocks the view.
- Round 3: user wants analysis of what people found (unintended lines, flying off the side, shortcut stats like "8 of 25", the tree everyone hit), not "X takes the lead". Built `analysis.ts`. Dec 16 result: gully stats, two corner cuts off the piste (2.2 s and 4.1 s faster, 3 skiers each), a 2.1 s launch with no jump, then the finish. Replays shortened (1 s before, 0.8 s after, 0.6× speed) so ~4–5 fit. Replay clock now shows the replayed skier's own time.
- Round 4 (Swervle-style rebuild): user: "camera spazzing" 16–25 s, an underneath angle, nobody in view; zoom too tight for 9:16; quick cuts at the end. Now: fixed cameras try several spots and keep the one that sees its skiers most (`pickRise`, `pickClear` margin over crests, `pickNear` so it doesn't end up over their heads, penalised for looking up from below); shots of the field zoom out to hold everyone for the whole shot, shots of one skier track them (`trackZoom`); no chase cam on leader shots (it jumped around on drops); launches off drops filmed from the high wide camera. Opening is front-on (`front`). Finish: one long front-on shot keeping 1st and 2nd in frame (`finish` 6 s), last `finishPov` 1.5 s from the winner's own view.
- Round 5: overhead mountain view back as one of the cameras for shots of the whole field. Finish: after the winner's own view through the line, a low camera where they stop shows the slide and the sideways pose (`finishSlide` 2.6 s), then the winner card already zoomed in (no swoop out and back). Dec 16: 57 s.
- Round 6 (2026-12-17): user: jolt at 0:03, spazzy tracking at ~0:16, the finish skipped the sideways stop, captions too fast and too wordy, and "we need a method that automatically fixes these jittery camera angles". Now every shot's camera is planned over the whole shot, smoothed (`smoothTurn` 0.35 s, `smoothZoom` 0.6 s, `smoothMove` 0.25 s) and checked: turns faster than `maxTurn` 70°/s or zooms faster than `maxZoom`, skiers in view less than `minSeen` 70% of it, or skiers under `minPx` 26 px → another camera takes it (side/chase for one skier; wide/front/overhead for the field). The editor shows the swap. Crowd framing weights skiers by distance (no popping in/out). Name tags hidden past `tagFar` or behind snow. Finish slide runs until the winner stops + `finishHold` 1 s. Script lines cut short, captions 3 words at a time at `wordsPerSecond` 2.3.
- Round 7: "star beats pister by 0.45" came too early (said while they were still coming in). Moved to the slide-to-a-stop shot, after both have crossed.

## Crevasses (2026-12-30)
- **User, on the first version (Feb 27):** "completely straight and uniform. it looks weird and unnatural". Redrawn jagged and diagonal; still not good, and not fun: removed ([[Decisions]]).

- **2027-01-02, look of new displays (user):** a round speed dial with a gradient, tick marks and a glow was "too cool looking, it doesnt match the aesthetic of the game". Keep to flat, chunky, white and yellow, like the buttons.
