// All track generator numbers. Changing anything here changes future tracks only:
// already-generated files in public/tracks/ stay as they are. Bump `version` when the
// output for the same date would change.
// "easy"/"hard" pairs are blended by the day's difficulty (0 … 1).

export const GEN = {
  version: 15, // 15: lined snow (corduroy) days ski differently. 14: no more dull days: easy days are harder, narrower pistes, at least 2 ramps and 2 shortcuts a day, none of them straight ahead (they leave sideways, between trees), a minimum of real corners. 13: longer runs on the easy days (bot targets 36–56 s, so players land ~25–45 s), splits re-banded. 12: weather (snow, blizzard, fog, night, combined) + powder patches on snowy days; courses unchanged. 11: every gate is mandatory (no penalties): one per ~5 s, none beside shortcuts, a gate before each split and after each rejoin. 10: 10: moguls are separate bumps with lanes between (mogulShape 'bumps'), fewer and taller. 9: 9: terrain zones (forest, moguls, bowl, chute, ridge). 8: bigger corners (hairpins turn 140–160°, long traverses). 7: section-based route (2D polyline: straights, sweepers, S-curves, hairpins), track format 2. Before: 2: cliffside edges, more jumps and obstacles, tighter gates. 3: closer gates, 3 per shortcut. 4: tuned for +20 % top speed (longer bends, gate spacing). 5: longer shortcuts. 6: planning bot (line + speed profile), gate repair

  // Day settings by weekday (0 = Sunday … 6 = Saturday). seconds = target run length.
  weekdays: [
    // seconds are bot times: a good player with shortcuts finishes ~20–25 % faster.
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
    weights: { straight: [0.2, 0.14], sweeper: [0.26, 0.2], scurve: [0.34, 0.36], hairpin: [0.32, 0.42] },
    straight: { length: [40, 90] }, // straights also ease the heading back towards the fall line
    sweeper: { radius: [64, 50], heading: [0.75, 1.05] }, // long constant bend to a new heading (rad)
    scurve: { radius: [28, 22], heading: [0.85, 1.1], arcs: [2, 3], gap: [10, 22] }, // alternating bends
    hairpin: { radius: [21, 17], heading: [1.15, 1.35], entryRadius: 30, traverse: [40, 70] }, // traverse, tight turn through the fall line, traverse back
  },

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
    },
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
    height: [1.0, 1.6], // [easy, hard] typical lip height (m), each jump varies -20…+15 %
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
