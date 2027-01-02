// All track generator numbers. Changing anything here changes future tracks only:
// already-generated files in public/tracks/ stay as they are. Bump `version` when the
// output for the same date would change.
// "easy"/"hard" pairs are blended by the day's difficulty (0 … 1).

import type { SkyId, Weather } from '../track/types.ts';

export interface ThemeConfig {
  from?: string; // first day it can be picked (generator 18's types; older days keep their themes)
  weight: number; // chance of being picked (before the no-repeat rule)
  corners: Partial<Record<'straight' | 'sweeper' | 'scurve' | 'hairpin' | 'switchbacks' | 'tightener' | 'wiggle' | 'berm' | 'fork', number>>; // × section weights
  width: number; // × piste width
  pitches: { steep: number; flat: number }; // chance a pitch is steep / flat (else normal)
  zones: Partial<Record<'forest' | 'moguls' | 'bowl' | 'chute' | 'ridge' | 'grove' | 'pipe', number>>; // × zone weights
  zoneCount: number; // + zones per day
  jumps: number; // + kickers
  gaps: [number, number]; // gap jumps [min, max] (some kickers become gaps)
  rollers: [number, number]; // roller sections [min, max]
  bermHairpins: number; // chance a hairpin's turn is banked
  shortcuts: number; // + shortcuts
  lift: number; // chance of a chairlift
  drift: number; // × route.drift
  finish: { plain: number; jump: number; lake: number }; // finish style chances
  gateOffset: number; // × gate offset (wider-set gates)
  minCorners: number; // × bot.minCorners (speed days may have fewer real corners)
  steps?: [number, number]; // staircases of drops across the whole piste [min, max]
  skies?: Partial<Record<SkyId, number>>; // light on clear days (default GEN.skies)
  minJumps?: number; // fewest kickers (default jumps.minCount)
  jumpHeading?: number; // kickers may sit where the route points this far (rad) from the fall line (default jumps.maxHeading)
}

export const GEN = {
  version: 18, // 18: Halfpipe and Terraces days; Sundays are a type of their own (Chaos) with wind and lightning; skies. 17: a Redwood Forest theme (giant trees on the piste in groves); no more ice arches. 16: a theme per day (speed, switchbacks, giant slalom, technical, freeride, forest, bobsled, classic) that never repeats within 3 days; new corners (switchback stacks, tightening corners, quick wiggles, banked berms, forks round an outcrop); steepness that changes along the run (steep pitches, flats); rollers, gap jumps, jump or frozen-lake finishes; courses that drift across the mountain; a chairlift; a check against the last 3 days. 15: lined snow (corduroy) days ski differently. 14: no more dull days: easy days are harder, narrower pistes, at least 2 ramps and 2 shortcuts a day, none of them straight ahead (they leave sideways, between trees), a minimum of real corners. 13: longer runs on the easy days (bot targets 36–56 s, so players land ~25–45 s), splits re-banded. 12: weather (snow, blizzard, fog, night, combined) + powder patches on snowy days; courses unchanged. 11: every gate is mandatory (no penalties): one per ~5 s, none beside shortcuts, a gate before each split and after each rejoin. 10: 10: moguls are separate bumps with lanes between (mogulShape 'bumps'), fewer and taller. 9: 9: terrain zones (forest, moguls, bowl, chute, ridge). 8: bigger corners (hairpins turn 140–160°, long traverses). 7: section-based route (2D polyline: straights, sweepers, S-curves, hairpins), track format 2. Before: 2: cliffside edges, more jumps and obstacles, tighter gates. 3: closer gates, 3 per shortcut. 4: tuned for +20% top speed (longer bends, gate spacing). 5: longer shortcuts. 6: planning bot (line + speed profile), gate repair

  // Day settings by weekday (0 = Sunday … 6 = Saturday). seconds = target run length.
  weekdays: [
    // seconds are bot times: a good player with shortcuts finishes ~20–25% faster.
    { difficulty: 0.65, seconds: 46, twist: 'chaos' }, // Sunday: chaos day (heavy weather, extra ice)
    { difficulty: 0.18, seconds: 39, twist: 'none' }, // Monday: easy (2026-12-14 was made at 0.35 and the user likes it: don't regenerate it)
    { difficulty: 0.35, seconds: 41, twist: 'none' }, // Tuesday: medium
    { difficulty: 0.46, seconds: 43, twist: 'none' }, // Wednesday: tricky
    { difficulty: 0.68, seconds: 47, twist: 'none' }, // Thursday: hard
    { difficulty: 0.55, seconds: 46, twist: 'none' }, // Friday: tricky
    { difficulty: 0.9, seconds: 56, twist: 'none' }, // Saturday: the long, hard run
  ],
  secondsJitter: 3, // ± random seconds added to the weekday's target length
  expectedSpeed: 25, // m/s first guess of average speed, to turn seconds into metres (bot corrects it)
  routeStep: 2, // metres of arc length between route samples

  // The route is built from sections, like track pieces. Headings are measured from the fall
  // line (0 = straight downhill); the route never points uphill.
  route: {
    preStart: 80, // metres of route above the start line
    startStraight: 45, // straight after the start
    finishStraight: 45, // straight before the finish
    runOut: 160, // route continues this far past the finish
    maxHeading: 1.4, // rad (~80°): steepest the route may cut across the slope
    xSoft: 70, // beyond this |x| (m), corners turn back towards the middle
    xMax: 200, // routes wandering further sideways are rejected
    separation: 12, // extra metres between corridor edges of route parts that aren't neighbours
    // Chance of each section type, [easy, hard].
    weights: {
      straight: [0.2, 0.14], sweeper: [0.26, 0.2], scurve: [0.34, 0.36], hairpin: [0.32, 0.42],
      switchbacks: [0.08, 0.14], tightener: [0.12, 0.14], wiggle: [0.08, 0.14], berm: [0.1, 0.12], fork: [0.08, 0.08],
    },
    straight: { length: [40, 90] }, // straights also ease the heading back towards the fall line
    sweeper: { radius: [64, 50], heading: [0.75, 1.05] }, // long constant bend to a new heading (rad)
    scurve: { radius: [28, 22], heading: [0.85, 1.1], arcs: [2, 3], gap: [10, 22] }, // alternating bends
    hairpin: { radius: [21, 17], heading: [1.15, 1.35], entryRadius: 30, traverse: [40, 70] }, // traverse, tight turn through the fall line, traverse back
    switchbacks: { turns: [3, 4], radius: [20, 17], heading: [1.15, 1.3], traverse: [34, 48] }, // a stack of hairpins zig-zagging down a steep face
    tightener: { heading: [0.75, 1.15], radii: [62, 34, 18] }, // a corner that keeps getting tighter: brake late and you're in trouble
    wiggle: { arcs: [4, 6], heading: [0.32, 0.5], radius: [24, 19] }, // quick left-right flicks, no straights between
    berm: { radius: [26, 22], heading: [1.15, 1.3], traverse: [26, 40], tilt: [0.24, 0.32] }, // a big banked turn through the fall line
    fork: { length: [140, 190], bow: [22, 27], altBow: [0.6, 0.78], altHalfWidth: 6.5 }, // the course splits round a rock outcrop: long groomed way or short powder way
    drift: 0.3, // up to this many metres sideways per metre down: the course cuts across the mountain instead of down its middle (× theme)
    maxForks: 1,
  },

  // Days planned by hand (for the daily video, scripts/secret.ts): this type of mountain, made with
  // everything generator 18 has, whatever the date says.
  planned: { '2027-01-02': 'terraces' } as Record<string, string>,
  plannedSky: { '2027-01-02': 'dawn' } as Record<string, SkyId>, // … and this light, if it's a clear day

  // A secret way, added by hand to a planned day (scripts/secret.ts): over a halfpipe's wall and down a line
  // through the trees behind it, which can't be seen from inside.
  secret: {
    halfWidth: 4, // m either side of its middle that count as the trail
    clear: 2.8, // m either side of the middle without trees
    rows: 3, // rows of trees on each side…
    rowGap: 2.6, // …this far apart (m)
    spacing: 3, // m between trees along it
    pisteGap: 1, // m kept free beside the piste…
    lipGap: 5, // …and beside a halfpipe's lip
    back: [2, 16] as [number, number], // past the lip the wall falls away again over these metres
    branch: [0.3, 1.1], // it crosses the wall at this angle to the piste (rad)
    minMetres: 30, // metres of piste saved at least…
    goodMetres: 55, // …and a mountain is only tried if it has one that saves this many
    length: [60, 220], // m long
    save: [1.2, 5], // seconds the bot must save with it
  },

  // The day's character. Picked from the date (never one of the last `avoidDays` days' themes);
  // each scales the corner mix, piste width, steepness, zones and features. Multipliers default to 1.
  themes: {
    // First day of generator 18's mountain types and Sunday storms. Days before it keep the themes they
    // were made with, so the no-repeat rule still knows them. Move it to the day 1.5 goes out.
    from18: '2027-01-02',
    epoch: '2026-12-17', // first day with themes; the no-repeat chain starts here
    avoidDays: 3,
    list: {
      classic: {
        weight: 0.8, corners: {}, width: 1, pitches: { steep: 0.25, flat: 0.15 }, zones: {}, zoneCount: 0,
        jumps: 0, gaps: [0, 1], rollers: [0, 1], bermHairpins: 0.2, shortcuts: 0, lift: 0.4, drift: 0.6,
        finish: { plain: 0.6, jump: 0.25, lake: 0.15 }, gateOffset: 1, minCorners: 1,
      },
      speed: { // downhill: long straights, steep pitches, big air, few corners (you live in the tuck)
        weight: 1, corners: { straight: 2.6, sweeper: 2.4, scurve: 0.35, hairpin: 0.15, switchbacks: 0, tightener: 0.8, wiggle: 0, berm: 0.3, fork: 0.6 },
        width: 1.15, pitches: { steep: 0.45, flat: 0.25 }, zones: { bowl: 2, ridge: 1.5, forest: 0.4, moguls: 0.3 }, zoneCount: -1,
        jumps: 2, gaps: [1, 2], rollers: [1, 2], bermHairpins: 0, shortcuts: 0, lift: 0.5, drift: 0.4, steps: [0, 1],
        finish: { plain: 0.2, jump: 0.65, lake: 0.15 }, gateOffset: 0.8, minCorners: 0.35,
      },
      switchbacks: { // a steep face with hairpin after hairpin, like a mountain road
        weight: 1, corners: { switchbacks: 4, hairpin: 2, straight: 0.4, sweeper: 0.6, scurve: 0.4, wiggle: 0.2, berm: 0.8, fork: 0.3 },
        width: 0.95, pitches: { steep: 0.5, flat: 0.1 }, zones: { bowl: 0.3, chute: 1.2 }, zoneCount: -1,
        jumps: -1, gaps: [0, 0], rollers: [0, 1], bermHairpins: 0.35, shortcuts: 1, lift: 0.6, drift: 1.4,
        finish: { plain: 0.7, jump: 0.15, lake: 0.15 }, gateOffset: 1, minCorners: 1.2, minJumps: 1, jumpHeading: 1.4,
      },
      giantslalom: { // wide piste, long flowing turns, gates set wide
        weight: 1, corners: { sweeper: 2.4, scurve: 2, tightener: 1, straight: 0.5, hairpin: 0.4, switchbacks: 0.2, wiggle: 0.1, berm: 0.4, fork: 0.5 },
        width: 1.25, pitches: { steep: 0.2, flat: 0.15 }, zones: { bowl: 1.5, forest: 0.6, chute: 0.3 }, zoneCount: -1,
        jumps: 0, gaps: [0, 0], rollers: [0, 1], bermHairpins: 0, shortcuts: 0, lift: 0.5, drift: 0.8,
        finish: { plain: 0.8, jump: 0.1, lake: 0.1 }, gateOffset: 1.7, minCorners: 1,
      },
      technical: { // narrow, twisty, bumpy: quick flicks, tightening corners, moguls
        weight: 1, corners: { wiggle: 3, scurve: 1.8, tightener: 2, hairpin: 0.8, straight: 0.4, sweeper: 0.4, switchbacks: 0.5, berm: 0.5, fork: 1 },
        width: 0.82, pitches: { steep: 0.3, flat: 0.2 }, zones: { moguls: 2.5, chute: 1.5, bowl: 0.2 }, zoneCount: 1,
        jumps: -1, gaps: [0, 0], rollers: [1, 2], bermHairpins: 0.1, shortcuts: 0, lift: 0.3, drift: 0.5,
        finish: { plain: 0.8, jump: 0.1, lake: 0.1 }, gateOffset: 1, minCorners: 1.2, minJumps: 1, jumpHeading: 1.2,
      },
      freeride: { // open faces, cliffs and lots of ways down: pick your own line
        weight: 1, corners: { sweeper: 1.5, scurve: 1, hairpin: 1, fork: 3, tightener: 0.8, wiggle: 0.3, berm: 0.3, switchbacks: 0.3 },
        width: 1.1, pitches: { steep: 0.45, flat: 0.2 }, zones: { bowl: 2.5, ridge: 1.8, forest: 0.4 }, zoneCount: 1,
        jumps: 1, gaps: [1, 1], rollers: [0, 1], bermHairpins: 0, shortcuts: 1, lift: 0.2, drift: 1.2, steps: [0, 1],
        finish: { plain: 0.4, jump: 0.3, lake: 0.3 }, gateOffset: 1.4, minCorners: 0.8,
      },
      forest: { // a trail through the trees: narrow, twisting, dark
        weight: 0.9, corners: { scurve: 2, wiggle: 1.6, tightener: 1.4, sweeper: 1, hairpin: 0.6, straight: 0.6, switchbacks: 0.3, berm: 0.6, fork: 0.8 },
        width: 0.85, pitches: { steep: 0.25, flat: 0.2 }, zones: { forest: 5, ridge: 0.2, bowl: 0.2 }, zoneCount: 1,
        jumps: 0, gaps: [0, 1], rollers: [1, 2], bermHairpins: 0.2, shortcuts: 0, lift: 0, drift: 0.6,
        finish: { plain: 0.7, jump: 0.2, lake: 0.1 }, gateOffset: 0.9, minCorners: 1, minJumps: 1, jumpHeading: 1.2,
      },
      redwood: { // a forest of giant trees: weave between trunks as wide as a car
        weight: 1, corners: { sweeper: 1.6, scurve: 1.5, straight: 1, wiggle: 0.5, hairpin: 0.5, tightener: 0.8, switchbacks: 0.2, berm: 0.4, fork: 0.6 },
        width: 1, pitches: { steep: 0.2, flat: 0.2 }, zones: { grove: 60, forest: 0.6, ridge: 0.2, bowl: 0.2, moguls: 0.4 }, zoneCount: 1,
        jumps: 0, gaps: [0, 1], rollers: [0, 1], bermHairpins: 0.2, shortcuts: 0, lift: 0.2, drift: 0.6,
        finish: { plain: 0.7, jump: 0.2, lake: 0.1 }, gateOffset: 1, minCorners: 0.9,
      },
      bobsled: { // banked berms and rollers, like a pump track on snow
        weight: 0.9, corners: { berm: 4, hairpin: 0.5, scurve: 1.2, wiggle: 0.8, sweeper: 0.8, straight: 0.6, switchbacks: 0.6, tightener: 0.5, fork: 0.3 },
        width: 0.9, pitches: { steep: 0.3, flat: 0.15 }, zones: { chute: 1.5, bowl: 0.3, pipe: 8 }, zoneCount: 0,
        jumps: 0, gaps: [0, 1], rollers: [2, 3], bermHairpins: 0.9, shortcuts: 0, lift: 0.3, drift: 0.6,
        finish: { plain: 0.6, jump: 0.3, lake: 0.1 }, gateOffset: 1, minCorners: 1, minJumps: 1, jumpHeading: 1.2,
      },
      halfpipe: { // long U-shaped channels: swing up the walls, pop off the lip, land with a boost
        from: '2027-01-02',
        weight: 1, corners: { sweeper: 2, straight: 2, scurve: 0.8, hairpin: 0.5, switchbacks: 0, tightener: 0.4, wiggle: 0.3, berm: 1.2, fork: 0.4 },
        width: 1, pitches: { steep: 0.3, flat: 0.1 }, zones: { pipe: 60, moguls: 0.3, ridge: 0.2, bowl: 0.2, forest: 0.4 }, zoneCount: 1,
        jumps: 0, gaps: [0, 1], rollers: [0, 1], bermHairpins: 0.7, shortcuts: 0, lift: 0.5, drift: 0.6,
        finish: { plain: 0.4, jump: 0.5, lake: 0.1 }, gateOffset: 0.8, minCorners: 0.7, minJumps: 1,
        skies: { blue: 3, dusk: 2, golden: 1 },
      },
      terraces: { // the mountain drops away in giant steps: launch, land, launch again
        from: '2027-01-02',
        weight: 1, corners: { sweeper: 1.8, straight: 2, scurve: 1.4, hairpin: 1.1, switchbacks: 0.3, tightener: 0.7, wiggle: 0.2, berm: 0.4, fork: 0.6 },
        width: 1.05, pitches: { steep: 0.35, flat: 0.1 }, zones: { bowl: 0.8, ridge: 0.8, moguls: 0.3, forest: 0.6 }, zoneCount: -1,
        jumps: -2, gaps: [0, 0], rollers: [0, 0], bermHairpins: 0.1, shortcuts: 0, lift: 0.3, drift: 0.8, steps: [1, 3],
        finish: { plain: 0.7, jump: 0.2, lake: 0.1 }, gateOffset: 1, minCorners: 0.7, minJumps: 0,
        skies: { golden: 3, dawn: 2, blue: 1 },
      },
      chaos: { // every Sunday, and only then: a bit of everything, in a storm
        from: '2027-01-02',
        weight: 0, corners: { straight: 1.6, sweeper: 1.6, scurve: 0.8, hairpin: 0.8, switchbacks: 0.7, tightener: 1, wiggle: 1, berm: 1.4, fork: 2 },
        width: 1.1, pitches: { steep: 0.5, flat: 0.25 }, zones: { pipe: 6, moguls: 1.5, chute: 1.5, ridge: 1.2, bowl: 0.8, forest: 0.4, grove: 3 }, zoneCount: 1,
        jumps: 0, gaps: [1, 2], rollers: [1, 1], bermHairpins: 0.6, shortcuts: 0, lift: 0, drift: 1.2, steps: [0, 1],
        finish: { plain: 0, jump: 0.7, lake: 0.3 }, gateOffset: 1, minCorners: 0.7, minJumps: 1,
      },
    } as Record<string, ThemeConfig>,
  },

  // Steepness along the run (generator 16): pitches of steeper or flatter snow, by z.
  profile: {
    knot: 10, // metres of z between grade knots
    length: [45, 120], // metres of z per pitch
    steep: [1.3, 1.6], // × the day's grade on a steep pitch (drop-ins)
    flat: [0.4, 0.6], // × on a flat (tuck or lose it)
    calmStart: 50, // metres after the start before the first pitch
    smooth: 2, // knots averaged either side, so pitches roll in
    lakeGrade: 0.07, // the frozen lake at the finish (finishStyle 'lake')
  },

  features: {
    rollers: { length: [45, 75], wave: [12, 16], height: [0.55, 0.9], maxTurn: 0.35 }, // humps across the piste
    gap: { length: [8, 12], depth: 2.2, minAfter: 30 }, // a trench after a kicker's lip; the bot must clear it
    lift: { spacing: 55, offset: [22, 34], clearance: 6, minTowers: 4 }, // chairlift towers beside the course
    finishJump: { before: 24, height: 1.3 }, // a kicker this far before the finish line
    lake: { before: 70, after: 140 }, // ice from this far before the finish to this far after
  },

  // Generator 18. Light on clear days, by chance (a theme can have its own).
  skies: { blue: 4, dawn: 1.5, golden: 2, dusk: 1 } as Partial<Record<SkyId, number>>,
  steps: { // a staircase of drops across the whole piste
    count: [2, 4], // drops per staircase
    minDrops: 3, // a Terraces day has at least this many altogether
    spacing: [34, 44], // metres from one edge to the next (land, breathe, launch)
    height: [1.7, 2.5], // m each
    maxTurn: 0.5, // the piste turns at most this much (rad) along one
    maxHeading: 1.1, // … and points at most this far (rad) from the fall line
    clear: 40, // metres from other ramps, and from where shortcuts leave and rejoin
  },
  chaosKinds: 4, // a Sunday has at least this many different ones of: halfpipe, moguls, ridge, chute, redwoods, gap jump, staircase, rollers, banked corner, fork

  // Sunday storms, in turn week after week, so no two Sundays running are alike. Thunder is a rare treat
  // (it's the least forgiving one): one Sunday in five, and never together with wind.
  storms: [
    { snowfall: 'none', fog: false, night: false, rain: true, thunder: true }, // THUNDERSTORM
    { snowfall: 'snow', fog: false, night: false, wind: true }, // gale
    { snowfall: 'none', fog: false, night: true, rain: true, wind: true }, // wind and rain at night
    { snowfall: 'blizzard', fog: false, night: false, wind: true }, // blizzard with gusts
    { snowfall: 'snow', fog: true, night: false, wind: true }, // gale in the fog
    { snowfall: 'none', fog: false, night: true, rain: true, thunder: true }, // THUNDER AT NIGHT
    { snowfall: 'snow', fog: false, night: true, wind: true }, // gale at night
    { snowfall: 'none', fog: true, night: false, rain: true, wind: true }, // wind, rain and fog
    { snowfall: 'blizzard', fog: false, night: false, wind: true }, // blizzard with gusts
    { snowfall: 'none', fog: false, night: false, rain: true, wind: true }, // wind and rain
  ] as Weather[],
  wind: {
    chance: 0.35, // of a windy day, Monday to Saturday (Sundays: storms above)
    count: [3, 5], // windy stretches on a Sunday …
    countWeek: [1, 3], // … and on any other windy day
    length: [80, 140], // m
    speed: [2.4, 3.8], // m/s it carries you sideways on the snow (STORM in config.ts: more in the air, less in a tuck)
    tail: [2.6, 3.8], // m/s² from behind
    head: [2.6, 3.8], // m/s² in your face
    apart: 40, // m of calm between them
  },
  lightning: {
    air: 1.4, // seconds in the air before it strikes you (a clean line's longest jump is about 1.2 s)
  },

  // A new day must not look like the last few: scores (0–5) shared traits, rerolls at or above this.
  similarity: { maxScore: 3, days: 3 },

  terrain: {
    grade: [0.27, 0.33], // [easy, hard] base slope (drop per metre)
    pisteHalfWidth: [13.5, 12.5], // [easy, hard] groomed corridor half-width (keep > gate offset + width/2 + ~5)
    bank: 10, // metres beyond the piste over which the benched corridor blends into the mountain
    pisteNoise: 2.0, // bump height on the piste (m)
    offPisteNoise: 5.0, // bump height off-piste (m)
    noiseCell: 75, // bump size (m)
    detailNoise: 0.45, // small bumps everywhere (m)
    detailCell: 18,
    valleyCurve: 0.004, // off-piste rises by k × distance² beyond the piste edge
    valleyHalfWidth: 65, // distance from the route where steep walls start
    wallSteepness: 0.05,
    mogulHeight: 0.8, // mogul bump height (m); the snow between them stays flat
    mogulSpacing: 7.5, // metres between mogul crests (across and down the hill); lanes run between them
    ridgeShoulder: 1.5, // on a ridge the edge starts this close to the piste (m)
    pipeHeight: 4.2, // a halfpipe's walls at the edge of the piste (m)
    chuteWall: 0.06, // a chute's walls rise this much steeper (× distance²) right past the piste
  },

  // Terrain types: stretches of the course with their own character.
  zones: {
    count: [1.5, 3.5], // [easy, hard] zones per day (±1 at random)
    length: [90, 180], // metres of route per zone
    gap: 60, // metres of normal piste between zones
    clearStart: 70, // none this close after the start…
    clearFinish: 60, // …or before the finish
    // Per kind: chance [easy, hard], piste half-width as a share of the day's normal width,
    // and the lowest day difficulty it appears on.
    kinds: {
      forest: { weight: [0.35, 0.2], width: 0.75, minDifficulty: 0 }, // forest trail: trees right up to the edge, walls
      moguls: { weight: [0.25, 0.25], width: 1.0, minDifficulty: 0.2 }, // mogul field: regular bumps across the piste
      bowl: { weight: [0.4, 0.15], width: 1.8, minDifficulty: 0 }, // open bowl: wide, few obstacles
      chute: { weight: [0.15, 0.2], width: 0.5, minDifficulty: 0.4 }, // narrow chute: steep walls both sides
      ridge: { weight: [0.3, 0.35], width: 0.45, minDifficulty: 0.25 }, // ridge: drops on both sides, nothing to hit
      grove: { weight: [0.02, 0.02], width: 1.35, minDifficulty: 0 }, // redwood grove: giant trees standing on a wide piste (mostly Redwood days)
      pipe: { weight: [0.02, 0.02], width: 1.12, minDifficulty: 0 }, // halfpipe: walls curving up both sides, nothing to hit
    } as Record<'forest' | 'moguls' | 'bowl' | 'chute' | 'ridge' | 'grove' | 'pipe', { weight: number[]; width: number; minDifficulty: number }>,
    grove: { density: 1 / 150, radius: [1.5, 2.4], height: 40, spacing: 7 }, // redwoods on a grove's piste (per m²), trunk radius (m), height (m), least gap between trunks (m)
    redwoodShare: 0.35, // share of off-piste trees that are redwoods on a Redwood day (and in any grove)
    forestDensity: 3, // × off-piste tree density in a forest zone
    bowlDensity: 0.3, // × obstacle density in a bowl (piste and off-piste)
  },

  gates: {
    spacingSeconds: 5, // seconds of skiing between gates (× expectedSpeed = metres). Every gate is mandatory
    offset: [2, 4.5], // [easy, hard] how far gates sit off the route line, alternating sides
    shortcutGateBefore: 25, // a gate this many metres before each shortcut splits off (none beside it)
    shortcutGateAfter: 20, // and one this many metres after it rejoins
    minGapSeconds: 2.5, // gates are never closer than this (seconds of skiing)
    width: [10, 6], // [easy, hard] distance between gate poles (m)
    startClear: 55, // no gates in the first metres after the start
    finishClear: 30, // no gates in the last metres before the finish
    clearBeforeJump: 15, // no gates this close before a jump lip
    clearAfterJump: [40, 50], // [easy, hard] or this close after it (landing zone; hard days have bigger jumps)
  },

  jumps: {
    count: [3, 5], // [easy, hard] (±1 at random per day)
    minCount: 2, // days with fewer ramps are rerolled
    shortcutClear: 35, // metres kept clear around where a shortcut leaves or rejoins (between them the main route may have ramps)
    lengthPerHeight: 6.5, // ramp length = height × this (keeps the kick gentle enough to land clean)
    height: [1.0, 1.6], // [easy, hard] typical lip height (m), each jump varies -20…+15%
    width: 11,
    minSpacing: 80, // metres between jumps
    maxHeading: 0.95, // only where the route points at most this far (rad) from the fall line…
    maxTurn: 0.25, // …and turns at most this much (rad) from the start of the ramp…
    straightAfter: 20, // …to this far past the lip
  },

  shortcuts: {
    count: [2, 3], // [easy, hard]
    minCount: 2, // days with fewer are rerolled
    // A shortcut is a straight line cutting a corner: it leaves the route at s0 and rejoins at s1.
    routeSpan: [70, 320], // metres of route it cuts out
    minSave: 40, // route metres saved at least (route span − shortcut length)
    minRatio: 1.4, // route span ÷ shortcut length at least
    maxHeading: 0.6, // the shortcut line points at most this far (rad) from the fall line
    maxBranch: 1.35, // and at most this far (rad) from the route's direction where it leaves and rejoins
    minBranch: 0.5, // it leaves the route at least this far (rad) to the side, so it never looks like the way on…
    branchBefore: 30, // …measured from this many metres before it splits off…
    branchAfter: 20, // …to this many after
    branchClear: 40, // the shortcut may pass close to the route within this distance (m) of where it leaves/rejoins
    gap: 40, // metres of route between shortcuts
    halfWidth: { trees: 6, gully: 4, cliff: 5 },
    gullyDepth: 2.6, // how deep a gully channel is cut (m)
    cliffHeight: 2.4, // drop at the cliff edge (m)
    cliffRecover: 60, // metres after the edge over which the ground recovers to the normal slope
    treeDensity: 1 / 70, // trees per m² inside a tree-run shortcut
    screenWidth: 9, // trees this far (m) either side of a shortcut…
    screenDensity: 1 / 24, // …this dense (per m²), so you see a gap in the trees and not a second piste
    treeRunClear: 3, // metres either side of a tree run's centre line kept free of trees
  },

  obstacles: {
    cell: 6, // sampling grid (m); at most one obstacle per cell
    offPisteDensity: 1 / 45, // obstacles per m² off-piste
    shoulderShare: 0.15, // on the shoulder before a cliff edge, only this share of the off-piste density
    pisteDensity: [1 / 900, 1 / 260], // [easy, hard] obstacles per m² on the piste
    rockShare: 0.22, // fraction of obstacles that are rocks
    treeRadius: [0.5, 0.75], // collision radius range (m)
    rockRadius: [0.8, 1.6],
    treeHeight: 6,
    rockHeight: [0.7, 1.3],
    lineClearance: [3.5, 2.2], // [easy, hard] metres kept clear around the racing line between gates
    startClear: 35, // keep the piste clear this far after the start
    finishClear: 25, // and around the finish
  },

  edges: {
    sectionLength: [90, 220], // metres per cliffside section
    ridgeChance: [0, 0.55], // [easy, hard] chance a section is a ridge (drops on both sides)
    valleyChance: [0.3, 0], // [easy, hard] chance a section has walls on both sides (no drop)
    switchSide: 0.35, // chance a one-sided section swaps which side the drop is on
    shoulder: [14, 5], // [easy, hard] metres of off-piste snow between the piste and the edge
    dropDepth: 70, // how far the ground falls past the edge (m)
    startSafe: 60, // the first metres after the start always have exactly one drop
  },

  // Weather, picked from the date only (rerolls keep it). Snowfall and fog change what you can
  // see; snowy days also get powder patches on the piste. Handling is never changed.
  weather: {
    snowChance: 0.3, // chance of snowfall on a normal day
    blizzardChance: [0, 0.4], // [easy, hard] chance that a snowy day is a blizzard
    fogChance: 0.12, // chance of fog (can come with snow)
    nightChance: 0.07, // chance of a night run (can come with anything)
    // Sunday chaos: one of these, equally likely.
    chaos: [
      { snowfall: 'blizzard', fog: false, night: false },
      { snowfall: 'snow', fog: true, night: false },
      { snowfall: 'snow', fog: false, night: true },
      { snowfall: 'blizzard', fog: false, night: true },
      { snowfall: 'none', fog: true, night: true },
    ] as const,
    powder: {
      count: { snow: [1, 3], blizzard: [3, 5] }, // patches on the piste [min, max]
      length: [40, 90], // metres along the route
      from: [-0.2, 0.35], // where powder starts across the piste (fraction of half width; groomed lane on the other side)
      clearStart: 60, // none this close to the start or finish
    },
  },

  corduroyChance: 0.2, // share of days with lined snow on the piste (SNOW.corduroy: faster, a little less grip); the rest are plain white

  ice: {
    count: [0, 2], // [easy, hard] ice patches on the route
    chaosExtra: 2, // extra patches on chaos day
    length: [35, 75], // metres
  },

  splits: {
    twoAbove: 40, // target seconds above which there are 2 splits (else 1)
    threeAbove: 52, // and 3 above this
  },

  bot: {
    maxRerolls: 600, // attempts before giving up on a date
    clearPasses: 4, // times the bot skis each line removing obstacles it hits (keeps a clean line open)
    minSeconds: 30, // bot time must land in [minSeconds, maxSeconds]
    maxSeconds: 64,
    cornerSpeed: 38, // m/s: a real corner is one that can't be taken faster than this (you have to leave the tuck)
    minCorners: [0.3, 0.5], // [easy, hard] share of the course that has to be real corners, or it's a dull day (reroll)
    tolerance: [0.9, 1.1], // and within this factor of the day's target seconds
    shortcutMinSave: 0.5, // each shortcut must be clean for the bot and save at least this many seconds
    shortcutMaxSave: 4, // and at most this many, or there'd be no point in the main route
    forkSave: [-1.5, 2.5], // a fork's other way may be this much faster (+) or slower (−) than the main way
    repairRounds: 3, // times a missed gate may be moved towards the bot's line before rerolling
    repairShare: 0.5, // how far (share of the gap) a missed gate moves towards where the bot crossed
  },

  // Medal times, from the bot. Gold = the bot's time on its fastest line (main route with every
  // shortcut it can ski cleanly), plus a share of what the shortcuts save, so gold doesn't demand
  // nailing every shortcut. No shortcuts: gold = the bot's time. Silver and bronze are steps above gold.
  medals: {
    shortcutAllowance: 0.35, // share of the shortcuts' total saving added back onto gold
    // The longer the day and the more its shortcuts save, the more players beat the bot by, so gold
    // is cut by up to this share. Short days (little to gain) keep the bot's time.
    cutFrom: 24, // s of bot time: no cut at or below this …
    cutFull: 40, // … the whole cut from this
    cutPlain: 0.1, // the whole cut on a day without shortcuts
    cutShortcuts: 0.2, // … and with shortcuts that save cutSaved or more
    cutSaved: 4, // s saved by all shortcuts together
    silver: 1.12, // × gold before the cut (silver then takes half of it)
    bronze: 1.3, // × gold before the cut (bronze isn't cut)
    round: 0.1, // medal times are rounded up to this (s)
  },
};
