---
tags: [design, generator]
updated: 2026-12-30
---
# Track Generation

**Generate ahead, not live.** `scripts/generate.ts` (Node) builds each day's mountain from the date and saves `public/tracks/YYYY-MM-DD.json`. The game loads only today's file. Lets us preview the week, reroll bad tracks, and keep old tracks (and their replays) unchanged when the generator changes. Each file stores a `generatorVersion`.

Daily reset time: undecided, see [[Open Questions]].

## Steps
1. **Day settings** from the date seed: length (players ~25–45 s; bot targets 36–56 s by weekday, see [[Decisions]] 2026-12-10), difficulty, snow conditions, optional twist (fog, night).
2. **Main route:** winding spline down the mountain; tighter bends on harder days.
3. **Terrain:** base slope + rolling noise; smooth a corridor around the route so it's always skiable.
4. **Gates (all mandatory, in order):** alternating left/right, ~5 s of skiing apart (never closer than 2.5 s), close to the line (2–4.5 m off it by difficulty). No gates beside a shortcut: one 25 m before it splits off and one 20 m after it rejoins. 4–9 gates per run (generator 11).
5. **Shortcuts (1–3):** tree run, narrow gully or cliff jump that rejoin the route; save 1–3 s if clean, cost more on a crash.
6. **Jumps:** a few lips where a good landing matters.
7. **Obstacles:** trees/rocks dense off-piste, sparse near the route, never blocking the path between consecutive gates.
8. **Snow zones:** groomed on route, powder off-piste, occasional ice on fast sections.
9. **Start, finish, split checkpoints.**

## Bot validation
A bot skis the main route through every gate. If unfinishable, a gate is unreachable, or the bot's time is out of range → reroll with a new sub-seed. Never ship a broken mountain.

## Difficulty by weekday
Mon Easy, Tue Medium, Wed Tricky, Thu Hard, Fri Tricky, Sat Expert (long), Sun Chaos (weather, extra ice). Set in `GEN.weekdays`; labels in `UI.difficultyLabels`.

All generator numbers (gate spacing, bend tightness, tree density…) go in a config. Must follow [[Determinism]] (seeded PRNG).

## As built (generatorVersion 2)
- Code: `src/gen/genConfig.ts` (all numbers), `src/gen/generate.ts`, `src/gen/bot.ts`; CLI `npm run gen -- [--date YYYY-MM-DD] [--days N] [--force] [--reroll]`. Writes `public/tracks/YYYY-MM-DD.json` + `index.json`. Format: `src/track/types.ts`; terrain is rebuilt from the file by `src/sim/world.ts`.
- **Route:** cosine S-curves between alternating bend apexes (spacing and amplitude by difficulty, capped traverse).
- **Shortcuts:** spans are picked first; the main route then swings out into a detour there and the shortcut keeps the straightened direct line. Kinds: tree run (groomed centre line through trees), gully (channel cut into the snow), cliff (2.4 m drop-off that recovers over 60 m). The detour gets only 3 gates (spread over 15–85% of its length), skippable by shortcut takers (small orange caps). Entrances are hinted by faint ski tracks and a small wooden stake, no sign. You've taken a shortcut if you're nearer its line than the route's at its midpoint. See [[Decisions]].
- **Jumps:** 2–5 kickers (±1 per day; ~1.0–1.6 m, each varies; ramp length 6.5× height) where the route is straight enough. No gates from 15 m before a lip to 40–50 m after it (landing); gate spacing restarts right after a jump or shortcut instead of leaving a hole.
- **Cliffside:** `edges` sections (90–220 m) with wall or drop per side; ridge chance [0, 0.55], valley chance [0.3, 0]; shoulder [14, 5] m of off-piste before the edge; the start always has exactly one drop. Falling off = respawn at the last gate (see [[Skiing Feel]]).
- **Obstacle line clearing:** after placing obstacles the bot skis the main line and each shortcut (every caution level), and anything it hits is removed (up to 4 passes).
- **Obstacles:** jittered grid, fixed number of random draws per cell (so changing one density doesn't reshuffle everything), kept 4 m off the racing line.
- **Validation bot (planning):** builds a racing line through gate windows (taut string, then curvature smoothing), plans a max speed per point from bend radius and grip with a backward braking pass, then follows it (look-ahead steering, carve to slow, tuck on fast stretches). Steady, near-optimal times, so its time works as a par.
- **Validation:** the bot must finish clean; if it only missed gates, each missed gate moves halfway towards where the bot crossed (up to 3 rounds) instead of a reroll. Second pass rescales length so the bot's time is within 90–110% of the target. Each shortcut must be clean and save ≥ 0.5 s. Else reroll (max 30).
- generatorVersion 6 (2026-12-10): tuned for the +20% top speed (expectedSpeed 25 m/s, bend spacing [178, 90] m, shortcut span [155, 240] m) and the planning bot. 56 test dates: 53 pass on the first attempt, 3 on the second, none fail. Week of 2026-12-07: 1 attempt each, 17–31 gates, 815–1480 m.
- generatorVersion 7 (2026-12-10): track format 2, a 2D route built from sections (straights, sweepers, S-curves, hairpins), oriented gates and lines, shortcuts as straight chords cutting corners, walls on both sides around hairpins. Route numbers in `src/gen/genConfig.ts` under `route`. Week of 2026-12-07: 1–2 attempts each, 900–1444 m.
- generatorVersion 8 (2026-12-10): v7 corners were too timid (hairpin ≈ 100°, course drifted ~20 m sideways). Now hairpins turn 140–155° with 40–70 m traverse legs, S-curves and sweepers bend 35–60°; courses swing 100–190 m sideways.
- generatorVersion 9 (2026-12-10): terrain zones (`track.zones`, `GEN.zones`): forest, moguls, bowl, chute, ridge. Each has its own piste half-width (blended over 30 m); the sim measures corridor distance against the local width, so walls, drops, snow and the bench follow it. Moguls are a diagonal sine grid on the piste (from version 10: separate bumps with flat lanes, see below); chutes add steep wall rise; ridges move the cliff edge to 1.5 m past the piste and force drops both sides; forest/bowl/chute force walls. Gates shrink and move inward to fit narrow zones. Bot plans with the local width.
- generatorVersion 10 (2026-12-10): moguls are separate bumps on a square grid (`terrain.mogulShape: 'bumps'`, crests `mogulSpacing` 7.5 m apart across and down the hill, 0.8 m tall) with flat lanes straight down and diagonally between them, so you can weave through. Tracks without `mogulShape` keep the old egg-crate. In the game, mogul-field cells of the terrain mesh are split 3×3 (0.83 m) and each bump is shaded light/dark by which way it faces the sun.

## Section-based overhaul (decided 2026-12-10; stages A and B built)
See [[Decisions]]. Two stages, user playtests between them.
- **Stage A, foundation + corners:** route stored as a 2D polyline sampled by arc length (still always heading downhill: headings within about ±80° of the fall line, so even hairpins turn *through* the fall line). Gates, splits, finish and shortcut decision lines become oriented segments judged by crossing. Terrain shaped around the polyline (nearest-point queries via a grid); traverses are benched into the hillside (uphill bank, downhill drop). Generator builds the route from sections: straights, long sweepers, S-curves/chicanes, hairpins.
- **Stage B, terrain types:** forest trail, mogul field, open bowl, narrow chute as per-section properties (width, obstacles, bumps, walls).


## Weather (generator 12)
- Per day from the date alone (`pickWeather`, `GEN.weather`): snow 30% (blizzard share 0–40% by difficulty), fog 12%, night 7%, combinable. Sunday chaos: blizzard / snow+fog / snow+night / blizzard+night / fog+night.
- Snowy days: `track.powder` patches (snow 1–3, blizzard 3–5; 40–90 m; powder from −0.2…0.35 of the half width out to one edge). Own random stream: the course is identical to a clear day.
- Old files: `settings.twist` still written (fog/night) and read via `src/track/weather.ts`.
- Looks: `LOOK.snowing`, `LOOK.blizzard`, `LOOK.snowfall` (flake counts, phones draw 55%); `AUDIO.snowWind` / `blizzardWind`. Dev preview: `?weather=blizzard,fog,night`.

## Medals (2026-12-11)
Each track file has `medals` (gold/silver/bronze seconds) from the bot: gold = the bot's time with every shortcut + 35% of what the shortcuts save (no shortcuts: gold = bot time); silver = 1.12 × gold, bronze = 1.3 × gold; rounded up to 0.1 s. Tunable in `GEN.medals`; `npm run medals -- --force` recomputes the files. See [[Decisions]].

## Scenery check (2026-12-11)
After generating, run `npm run check:scenery`: the drawn terrain must equal the sim's ground wherever a skier can stand (a mismatch let you ski on thin air over a drawn cliff on Dec 8). Scenery only takes over past the fence or past a cliff's point of no return.

## Generator 16 (2026-12-16): themes and variety
See [[Decisions]] 2026-12-16. Numbers in `src/gen/genConfig.ts` (`themes`, `route.switchbacks/tightener/wiggle/berm/fork`, `profile`, `features`, `similarity`); physics in `src/config.ts` (`SKI.bermGripMul`, `SKI.bermTurnMul`, `AIR.rollerHop`, `AIR.pitLandMul`).
- **Theme** per day (`pickTheme`, a chain from `themes.epoch` 2026-12-17 so no theme repeats within `avoidDays` 3): classic, speed (shown as Downhill), switchbacks, giantslalom, technical, freeride, forest, bobsled. Each multiplies corner weights, piste width, zone weights, and sets pitches, jumps, gaps, rollers, berm chance on hairpins, lift chance, drift, finish style odds, gate offset, minCorners; twisty themes have `minJumps: 1` and allow ramps on traverses (`jumpHeading`). Labels: `src/track/themes.ts`.
- **Corners:** switchbacks (3–4 stacked hairpins), tightener (3 arcs, radius 62 → 34 → 18), wiggle (4–6 quick arcs), berm (a hairpin with a banked turn), fork (route bows one side, the other way, a `fork` shortcut of powder with a packed middle lane, bows less the other side; outcrop of rocks/trees between; signpost; may save −1.5…+2.5 s).
- **Steepness:** `track.profile` (grade per 10 m of z; pitches ×1.3–1.6 steep or ×0.4–0.6 flat; smoothed). Heights = integral of the grade (`profileHeight` in `src/sim/world.ts`; `world.baseH(z)` for the renderer).
- **Features:** `track.features`: rollers (humps across the piste, whole waves) and berms (outside of the turn raised smoothly). Gap jumps are `Jump.kind 'gap'` (kicker + pit `gap` m long, `depth` deep, across the whole piste); the bot must never land in a pit.
- **Finish:** `finishStyle` plain / jump (kicker 24 m before the line) / lake (ice and a flat grade from 70 m before).
- **Drift:** the route's "middle" leans sideways (up to 0.3 m per m down × theme).
- **Set pieces:** `track.setPieces` (lift, forkSign), drawn by `src/render/setPieces.ts`; their towers/post are obstacles of kind `pylon` (not drawn as rocks).
- **Repeat check:** `similarity()`; `scripts/generate.ts` passes the last 3 days' files.

## Generator 14 (2026-12-14)
See [[Decisions]]. Knobs: `weekdays`, `route` radii, `terrain.pisteHalfWidth`, `jumps.minCount`, `shortcuts.minCount/minBranch/branchBefore/branchAfter/screenDensity`, `bot.cornerSpeed/minCorners/shortcutMaxSave`. Look: `VISUAL.groomSpacing/groomStrength/poleSpacing/turnSigns`.
**Careful:** `npm run gen` also runs `npm run db` (postgen), which pushes medals and quests to the live database straight away. Medals are per track version, so that's safe; quests are overwritten per day.

## Generator 17 (2026-12-16)
- Zone `grove` (settings in `GEN.zones.grove`). Caves were tried and removed on 2026-12-16 (see [[Decisions]]).
- Theme `redwood` (label "Redwood Forest") favours groves (several a day).
- Rendering: redwood model `'redwood'` in `src/render/props.ts`.

## Generator 18 (2026-12-30, for 1.5): new types and Sunday storms
**Local, uncommitted, waiting for the user's test.** Starts at `GEN.themes.from18` (2027-02-01 for now, the first day without a mountain; also each new theme's `from`). Why days looked alike: nine themes only re-weighted the same corners, zones and ramps under the same sky, and Sunday was only heavier weather plus two ice patches.
- **Halfpipe:** zone `pipe`, walls curving up to a lip (`terrain.pipeHeight` 4.2 m), blue dye lines. Popping off the lip gives the normal landing boost. Also turns up on Bobsled days.
- **Terraces:** staircases of 2–4 drops right across the piste (`GEN.steps`; ordinary `drop` jumps, orange line on the edge). Sometimes on Downhill and Freeride.
- **Chaos:** every Sunday, outside the no-repeat chain. At least `GEN.chaosKinds` (4) different big features, and one of ten storms in turn, week by week (`GEN.storms`): wind with rain, snow, a blizzard, fog or night, and **thunder only one Sunday in five**, never together with wind. Also compared with last Sunday.
- **Not random:** wind (`track.wind`) always blows the same way and strength in the same places, and lightning only answers to what you do.
- **Wind** isn't only for Sundays: 35% of other days have 1–3 windy stretches (`GEN.wind.chance`, `countWeek`); a windy Sunday has 3–5, with all three kinds: **across** (blue) carries you 2.4–3.8 m/s sideways; **from behind** (green) and **in your face** (orange) speed you up or slow you down by 2.6–3.8 m/s² (`WindZone.along`), about 10–15 km/h by the end of a stretch. All ×1.9 in the air, ×0.55 in a tuck (`STORM`): tuck through a headwind, stand up to catch a tailwind. A headwind fades below 15 m/s so it can't stop you, and is never put before a gap jump.
- **Lightning** (`track.lightning.air`, from `GEN.lightning.air`, 1.4 s): stay in the air that long and it strikes you: a normal crash with 45% of your speed kept. The charge fills in the air and drains twice as fast on the snow (`STORM.chargeDrain`), so a quick touch-down between two flights doesn't clear it. A ring closing in, sparks, crackling and a meter warn you. Every ramp on the thunder test days taken flat out stays under 1.2 s; the bot's lines must get through or the day is rerolled. The point: find a way to ski the course, not to fly over it.
- **Skies** on clear days: dawn, golden, dusk (`LOOK.skies`, `GEN.skies`, `weather.sky`).
- Test days: Feb 1 Terraces, Feb 13 Halfpipe, Feb 7 / 14 / 21 / 28 Sundays (lightning on 14 only), Feb 23 Bobsled with blizzard and wind, Feb 27 Terraces with wind.
- **Dropped the same day:** a Glacier type with crevasses, and lightning on fixed spots ([[Decisions]]).

## Planned days with a secret (2027-01-01)
- `GEN.planned` gives a date a type of mountain by hand, with generator 18's features, before `from18`. Empty now: the secret is parked ([[Decisions]]).
- `scripts/secret.ts --date D --first N --out FILE` looks through mountains for one with room for a secret: a straight line over a halfpipe's wall, through the trees behind it and back onto the piste. Run several `--first` ranges side by side; it stops after 50 s. Then copy the file into `public/tracks/`, and run `scripts/generate.ts --date D` for the index (not `npm run gen`: that pushes to the live database).
- In the simulation: `terrain.pipeBack`, how the snow falls away behind the wall. Mountains without it are unchanged.
- Kept quiet: not counted on the menu, no ski tracks, stake or quest. "SECRET FOUND!" when you take it, "Secret found" on the finish card.
