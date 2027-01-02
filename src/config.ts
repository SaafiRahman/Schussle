// All tunable numbers for Schussle. Units: metres, seconds, radians unless noted.
// Tuning history lives in vault/Tuning.md. Track generator numbers live in src/gen/genConfig.ts.

export const SIM = {
  tickRate: 60, // simulation ticks per second (fixed; changing it changes every replay)
};

export const SKI = {
  downhillAccel: 15, // m/s² of push when pointing straight down a slope of refGrade
  refGrade: 0.3, // slope (drop per metre) at which downhillAccel applies; steeper pushes more
  maxPushGrade: 1.2, // steepest slope (rise per metre) that can push you; cliff faces are far steeper (the bot never skis above ~1.03)
  drag: 0.014, // air drag coefficient (decel = drag × speed²); sets normal top speed ≈ 32 m/s
  tuckAccelMul: 1.1, // tuck multiplies downhill push by this
  tuckDragMul: 0.65, // tuck multiplies drag by this (≈30% higher top speed)
  // Turning works by radius: radius = radiusMin + radiusGrowth × speed², so turns widen
  // continuously with speed (≈4 m at 60 km/h, ≈8 m at 90 km/h, ≈17 m at 130 km/h).
  radiusMin: 0.5, // turning radius (m) at zero speed
  radiusGrowth: 0.0125, // how fast the radius grows with speed²: the main "speed vs turning" knob
  turnRateMin: 2.2, // turn rate floor (rad/s) so you can still pivot when nearly stopped
  turnRateMax: 4.0, // turn rate cap (rad/s) so slow-speed turns don't feel twitchy
  tuckRadiusMul: 2.5, // tuck multiplies the turning radius by this (wide, committed lines)
  steerRise: 9, // how fast steering ramps up to full lock (per second; 9 ≈ 0.11 s)
  steerReturn: 14, // how fast steering recentres when released (per second)
  gripAccel: 60, // m/s² of sideways grip; turns needing more than this skid
  bermGripMul: 1.6, // × grip on a banked corner (generator 16 tracks)
  bermTurnMul: 1.3, // × turn rate on a banked corner: the berm holds you into a tighter line
  gripEfficiency: 0.985, // fraction of speed kept when grip redirects sideways motion forward
  skidBrake: 9, // m/s² at which sliding sideways bleeds off (lost, not redirected)
  skidDrag: 0.3, // extra forward decel per m/s of sideways slide while skidding
  skidThreshold: 1.0, // sideways slide (m/s) above which we count it as a skid (HUD, spray later)
  carveRadiusMul: 0.75, // full carve multiplies the turning radius by this (tight turn → skid)
  maxSlipSin: 0.6, // sine of the max angle (≈37°) the skis can point away from your direction of travel
  carveMaxSlipSin: 0.9, // same limit at full carve (≈64°): carving allows a bigger sideways slide
  pivotSpeed: 3, // below this speed (m/s) the slip limit is off so you can turn on the spot
  allowBackwards: true, // let the skier slide backwards (switch) when facing uphill
  switchGripMul: 1.0, // grip multiplier while skiing backwards (lower = sketchier switch skiing)
  carveRise: 0.3, // seconds for carve to build to full strength (taps stay gentle)
  carveRelease: 0.12, // seconds for carve to fade after letting go
  carveBrake: 3, // m/s² of extra braking at full carve
  carveGripMul: 0.8, // full carve multiplies grip by this, so carving slides more
};

// Snow types: friction (m/s² of constant slowdown), grip multiplier and air-drag multiplier (lower = higher top speed).
export const SNOW = {
  groomed: { friction: 0.4, grip: 1.0, drag: 1 }, // on the piste: fast and predictable
  corduroy: { friction: 0.3, grip: 0.85, drag: 0.9 }, // the piste on lined days: higher top speed, a little less grip
  powder: { friction: 3.0, grip: 1.25, drag: 1 }, // off-piste and tree runs: slower, more grip
  ice: { friction: 0.15, grip: 0.55, drag: 1 }, // patches on fast sections: fast, slides easily
};

export const AIR = {
  gravity: 20, // m/s² while airborne (arcade: stronger than real 9.8 so jumps feel snappy, not floaty)
  absorb: 3, // m/s of upward speed the legs soak up when leaving the ground over bumps (not kickers)
  stickGap: 0.06, // metres the ground may fall away per tick before you leave it (stops crest hops)
  mogulPull: 4, // × gravity while airborne over moguls (keeps the hops short)
  rollerHop: 3, // m/s: most upward speed you leave a roller's crest with (no landing boost on rollers)
  pitLandMul: 0.6, // × speed when you land in a gap jump's pit (you came up short)
  mogulHop: 2.2, // m/s: most upward speed you leave a mogul with (a little hop off each crest, no boost)
  steerMul: 0.5, // turn rate multiplier in the air; air steering turns your direction of travel too
  // Landing boost grows with air time: landBoost + boostPerAirSecond × (air time − boostMinAir).
  landBoost: 0.08, // boost (fraction of speed) for a jump of exactly boostMinAir (0.08 = +8%)
  boostPerAirSecond: 0.2, // extra boost per second in the air beyond boostMinAir
  maxBoost: 0.3, // the boost never exceeds this (+30%)
  boostMinAir: 0.3, // seconds in the air needed for any boost (no boosts off small bumps)
  boostCarry: 1.5, // seconds the boost carries after landing: drag is reduced, fading back to normal
  boostDragMul: 0.4, // drag multiplier right after a boosted landing (1 = no carry, lower = boost lasts longer)
  maxClimbSlope: 0.5, // steepest slope (rise per metre) that can launch you upward; steeper steps and walls give no launch (kicker lips are ≤ 0.31)
  climbSlack: 1.5, // m/s of extra upward speed allowed over what the slope gives (bumps, rounding)
  maxNaturalLaunch: 4, // m/s: most upward speed you can leave the snow with anywhere but a kicker (natural rollers hop you ≤ ~1.2); stops wall and cliff-side launches
};

export const GATES = {
  grace: 0.75, // metres beyond each pole that still count as through the gate (forgives a near miss; the bot doesn't use it)
};

/** After the finish line: the skier pulls up with a hockey stop on the piste (the clock has already stopped). */
export const FINISH_STOP = {
  brake: 16, // slowing down (m/s per second), whatever the slope
  hardBrake: 70, // … up to this when a tree or an edge is close ahead
  lookAhead: 60, // how far ahead it looks for those (m)
  aimAhead: 22, // steers for the middle of the piste this far ahead (m)
  aimTurn: 1.8, // … turning at most this fast (radians/s)
  sideAngle: 1.35, // how far the skis swing sideways (radians; 1.57 = straight across)
  sideFrom: 15, // m/s: the skis start swinging sideways below this speed …
  sideTurn: 3.5, // … this fast (radians/s)
  // The camera swings round to the front of the skier meanwhile.
  camTime: 3.2, // seconds to get there
  camAngles: [0.5, 0.2, 0.8, -0.15, 1.1, -0.5, 1.4, -0.9, -1.3], // where it ends up: the first of these with no tree in the way (radians; 0 = straight in front, looking back up the hill)
  camSway: 0.12, // then it drifts this far to each side, slowly (radians)
  camFill: 0.62, // share of the free space's height the skier fills
};

// Sunday storms (generator 18). Where the wind blows, and how long you can stay in the air before lightning
// strikes you, is in the track file: the same for everyone on every attempt. These are how hard they hit.
export const STORM = {
  windAir: 1.9, // × the wind's push while you're in the air
  windTuck: 0.55, // × in a tuck: you're small, it has less to grab
  headwindFull: 15, // m/s: below this speed a headwind gets weaker, so it never stops you
  chargeDrain: 2, // lightning: ticks of charge lost per tick on the snow (gained 1 per tick in the air)
  strikeKeep: 0.45, // share of your speed left when it gets you
};
export const STORM_LOOK = {
  rain: { count: 1500, phoneShare: 0.5, box: [36, 20] as [number, number], fall: 26, length: 0.75, lean: 0.12, leanWindy: 0.5, opacity: 0.55 },
  wind: {
    perMetre: 0.9, // streaks per metre of windy piste
    speed: 24, // m/s they race across, or at you
    tailSpeed: 52, // m/s from behind (faster than you, so you see them overtake)
    colours: { across: 0x4f7fd0, tail: 0x12a86b, head: 0xe0592a }, // sideways, from behind (faster), in your face (slower)
    nightColours: { across: 0xdfe8ff, tail: 0x7dffc4, head: 0xffa982 },
    length: 4.5, // m
    thick: 0.11, // m at the front
    height: 3.4, // up to this high above the snow (m)
    opacity: 0.6,
    lookups: 12, // streaks per frame whose snow height is looked up again
    poleHeight: 4.6, // windsocks (m)
  },
  lightning: {
    showFrom: 0.35, // share of the charge from which you see and hear it
    ring: [3.2, 0.7] as [number, number], // m: the ring closes in on you, from … to
    colours: [0xffd21f, 0xff3b1f] as [number, number], // building up … about to strike
    sparks: 14, // jagged little arcs round you at full charge
    boltTime: 0.4, // seconds the bolt is seen
    bolt: 0xffffff,
    halo: 0x7fc4ff,
    height: 60, // m
    joints: 11,
    jag: 6, // m it wanders sideways
    width: 0.28, // m
  },
};
export const CRASH = {
  skierRadius: 0.45, // collision radius of the skier (m)
  tumbleTime: 0.8, // seconds of tumbling with no control
  keepSpeed: 0.3, // fraction of speed kept (along the side of the obstacle) when you hit something
  minSpeed: 7, // m/s (25 km/h): slower than this a tree or rock just nudges you round it, no crash
  bounce: 0.12, // a crash throws you back off the obstacle at this share of your speed …
  bounceMin: 1.5, // … at least this fast (m/s)
  getUpSpeed: 4, // m/s you push off with when you get up (if you weren't still faster)
  nudgeTurn: 3, // rad/s your skis turn along the obstacle meanwhile
  nudgeSpeed: 2.5, // m/s you slide round an obstacle after a slow bump, so you can't get stuck on it
  tumbleDecel: 12, // m/s² slowdown while tumbling
  fenceMargin: 15, // metres past the valley walls where an invisible fence stops you
  fallMargin: 2.5, // metres past a cliff edge where you're committed to falling off
  dropDepth: 4, // past an edge, the ground must be this far below the nearest piste to count as falling off (m)
  maxAirLook: 2, // seconds of flight projected ahead to see where you'd land when over a drop
  airFallDepth: 3, // in the air over a drop you only fall once you're this far below the nearest piste (lets jumps clear gaps)
  treeHitHeight: 1, // tree hitbox is a cone this × the tree height tall (1 = obstacle height, 6 m)
  treeTipShrink: 0.6, // how much of the skier's own radius is dropped near the tree top (0 = none, 1 = all)
  fallTime: 0.9, // seconds of falling before you respawn (the timer keeps running)
  flyHold: 1, // going back at speed: you see this many seconds before the last gate again, then steer from the gate. The penalty (the clock runs)
  respawnSpeed: 6, // m/s you set off with after respawning at the last gate (falls, or 'back to last gate')
};

export const CAMERA = {
  // Shots: the camera glides between screens (menu close-up, chase, Customize, Profile).
  glideTime: 1.0, // seconds for the camera to glide from one shot to the next (Schuss waits for it before the 3-2-1)
  menuAngle: 0.45, // menu close-up: angle round the skier (radians; 0 = straight at their face)
  menuFill: 0.85, // menu close-up: share of the empty area's height the skier fills
  vertLag: 0.12, // seconds: camera height and look point follow the skier's height this smoothly (hides bump jitter)
  distMin: 6.5, // distance behind the skier at standstill
  distMax: 9.5, // distance behind at speedForMax
  heightMin: 3.0, // height above the skier at standstill
  heightMax: 3.8, // height above at speedForMax
  fovMin: 62, // vertical field of view (degrees) at standstill
  fovMax: 84, // field of view at speedForMax
  speedForMax: 38, // speed (m/s) where the camera reaches its max pull-back and FOV
  posLag: 0.12, // camera position lag (seconds to close ~63% of the gap)
  dirLag: 0.18, // how slowly the camera swings round behind a turn (seconds)
  fovLag: 0.35, // how slowly the FOV follows speed (seconds)
  lookAhead: 6, // metres ahead of the skier the camera looks at
  lookHeight: 0.8, // height above the skier the camera looks at
  lookRiseMax: 1.5, // m: the point it looks at rises at most this far above the skier (a wall ahead mustn't tip the view up)
  portraitFovMul: 1.3, // on a tall phone screen the field of view is this much wider (sides of the piste stay visible)
  fovCap: 100, // never wider than this (degrees)
  shakeMax: 0.35, // metres of camera wobble at full shake
  shakeDecay: 1.8, // shake fades by this much per second (1 = full shake lasts ~0.55 s)
  shakeFreq: 28, // how fast the camera wobbles
  landShakeMinAir: 0.3, // seconds in the air before a landing can shake/thump (skips mogul hops)
  landShakeMin: 5, // landing impact (m/s, downward into the slope) below which there's no shake (big jumps land at ~9–10)
  landShakeFull: 14, // impact that gives a full-strength shake
  crashShake: 0.75, // shake when you hit a tree or rock
  // The camera moving with you (all of it scales with the player's shake slider, and is off for reduced motion).
  roll: 0.24, // how far the picture rolls into a turn (0 = never)
  rollMax: 3.5, // degrees, at most
  rollLag: 0.16, // seconds
  landDip: 0.42, // metres the camera sinks on a full-strength landing
  airBack: 1.6, // metres farther back in a jump …
  airLag: 0.35, // … and how slowly it gets there (seconds)
  // Players' own camera settings: how far the sliders reach, as multiples of the numbers above
  // (the middle of a slider is 1 = as tuned here). Farther than 1.3 and the start arch gets in the way.
  adjust: { distance: [0.7, 1.3], height: [0.6, 1.7], fov: [0.85, 1.15] } as Record<'distance' | 'height' | 'fov', [number, number]>,
};

/** Mountain view: the high camera for replays (and later the overlay video). */
export const OVERVIEW = {
  // height / front / lookUp are the many-runs framing (the overlay video); one run alone is
  // shown closer, scaled by soloZoom.
  height: 38, // camera height above the followed point (metres)
  front: 105, // how far downhill of the followed point the camera hangs, looking back up the slope (metres)
  soloZoom: 0.45, // one run alone (your own replay): camera distance × this
  clearance: 20, // never lower than this above the ground under the camera (a ridge downhill)
  lookUp: 8, // the camera looks this far uphill of the skier (a bit more of their line in view)
  fov: 50, // vertical field of view (degrees)
  portraitPull: 1.6, // on a tall screen the camera pulls back this much more (the piste is wide)
  lag: 0.5, // smoothing (seconds): evens out turns; the camera still keeps pace (it aims ahead by speed × lag)
  snapDistance: 40, // further than this from the skier (a respawn, a seek) and the camera jumps
  fogNear: 450, // fog pushed this far back in the mountain view (foggy days included), metres
  fogFar: 1400,
  shadowBox: 140, // half-size (m) of the area that gets shadows in the mountain view (25 behind the skier)
  shadowUphill: 90, // its centre is this far uphill of the skier (the camera looks up the slope)
  trailWidth: 0.7, // ribbon width (metres): thin, so many runs side by side stay apart
  trailLift: 0.12, // ribbon height above the snow
  trailOpacity: 0.92,
  breakDistance: 3, // a jump between ticks longer than this (a respawn) breaks the ribbon
  breakAir: 0.3, // seconds in the air before the ribbon breaks (mogul hops don't, jumps do)
  markerPx: 30, // marker size on screen (px)
  markerLift: 2.4, // marker height above the skier (metres)
  classicColour: 0x1e8fff, // ribbon colour for the plain Classic trail (its grey groove would vanish)
};

/** The cinematic view of a replay (src/render/cinema.ts). */
export const CINEMA = {
  open: 3, // seconds of the opening shot (dropping in, from in front)
  shot: 3.2, // about this many seconds between cuts
  shortest: 2, // seconds: with less than this left before a jump's shot, go straight to it
  finish: 3.2, // seconds before the line the finish shot starts
  after: 2, // seconds the replay goes on after the last skier is home
  jump: 0.7, // seconds in the air for a jump to get its own shot …
  jumpLead: 1, // … starting this long before take-off …
  jumpHold: 0.7, // … and ending this long after the landing
  seen: 0.75, // a camera is used if the skier is in sight for this share of the shot
  maxTurn: 150, // degrees a second: a camera that has to turn faster than this isn't used
  gateRoom: 5, // metres: no standing camera is closer than this to a gate pole (its glow would fill the picture)
  poleSize: 0.09, // share of the screen's height: a gate pole looking wider than this spoils the picture (not for chase)
  together: 28, // metres: skiers this close to the watched one are fitted in the picture too
  fill: 0.16, // share of the screen's height the skier fills (cameras zoom to this) …
  fovMin: 16, // … within these fields of view (degrees)
  fovMax: 72,
  droneUp: 19, // metres above the skier …
  droneBack: 17, // … and behind them
  droneSwing: 0.9, // radians it drifts round them during a shot
  smoothMove: 0.3, // seconds: how much the moving cameras' path is evened out …
  smoothTurn: 0.22, // … how they turn …
  smoothZoom: 0.4, // … and how they zoom
};

/** The free camera of a replay, on computers (src/render/freeCam.ts). */
export const FREE_CAM = {
  turn: 0.0045, // radians the view turns for each pixel dragged
  steepest: 1.45, // radians it can look up or down (1.57 = straight)
  start: 9, // metres from the skier, if it has nowhere to start from
  near: 2.5, // metres: closest to the skier …
  far: 90, // … and farthest, with the scroll wheel …
  back: 30, // … and farthest it starts at when it comes back to them (F)
  lookUp: 1, // metres above the skis it looks at
  scrollZoom: 0.0016, // how much closer or farther per pixel scrolled …
  scrollFly: 0.06, // … or metres forward and back when flying
  speed: 22, // m/s it flies (WASD, Q, E) …
  fast: 3.5, // … times this with Shift held
  clear: 0.5, // metres it stays above the snow
  highest: 260, // metres above the snow it can fly
  fov: 62, // field of view (degrees)
};

/** Comparing replays (src/replayCrew.ts). */
export const COMPARE = {
  max: 10, // most skiers in one replay (at least as many colours below)
  colours: [0x1e8fff, 0xff5a36, 0x18b25e, 0xb04fe0, 0xffb400, 0x00b8c4, 0xff4fa8, 0x8b5a2b, 0x1d2433, 0x9fd01e], // each skier's line and dot, the watched one first
  phoneRows: 4, // skiers listed on a phone before "+6 more" (the one you watch is always among them)
  line: 0.11, // width (m) of the lines close up (the mountain view uses OVERVIEW.trailWidth)
  after: 1.5, // seconds the replay goes on after the last skier is home
  stackNear: 2.5, // metres: names of skiers this close together are stacked …
  stackPx: 34, // … this many pixels apart …
  stackRoom: 160, // one name in a stack per this many pixels of screen height …
  stackMost: 5, // … and at most this many: the rest show no name until they spread out (the list has them all)
};

/** Friends (src/friends.ts). */
export const FRIENDS = {
  hereEvery: 60, // seconds between "my game is open" messages (the server counts you online for 150 s after one)
};

/** The daily overlay video (/replay/): everyone's best run of a day at once, 1080 × 1920. */
export const OVERLAY = {
  bolts: 24, // lightning bolts in the picture at once, at most (thunder days)
  brandStyle: 'header' as 'header' | 'card', // schussle.com, always on screen: white lettering above the header, or a white card low down
  brandTop: 140, // header: its height (px from the top of 1920)
  brandY: 1270, // card: schussle.com tag, always on screen: its height (px from the top of 1920), just above the captions …
  brandHigh: 1150, // … and while the winner's card is up (it sits where the tag would)
  brandSize: 40, // its text size (px)
  width: 1080,
  height: 1920,
  maxRuns: 5000, // most runs shown: everyone (user, 2026-12-21: 750 players a day); fetched 250 at a time
  trailFx: 12, // the fastest this many with an effect trail (Blaze, Storm, Confetti …) show the effect, as in the game
  models: 100000, // the fastest this many are drawn as solid skiers; everyone after them as see-through ghost skiers (never dots). User 2026-12-20: everyone solid
  fullDetail: 150, // the fastest this many get outlines and cast shadows; everyone after them is solid but plain (cheaper: 750+ skiers a day)
  ghostOpacity: 0.5, // how solid those ghost skiers are (0 … 1)
  ghostTint: 0.3, // how far their colours are pulled towards the ghost blue (0 = their own outfit, as solid skiers)
  // [with 3 runs or fewer, with manyRuns or more]: in between, in between.
  manyRuns: 80,
  zoom: [0.7, 1.2] as [number, number], // camera distance (× the OVERVIEW framing)
  skierScale: [1.8, 2.4] as [number, number], // skiers are drawn this much bigger than life, so they read from far away
  trailPx: [6, 2.6] as [number, number], // width of a trail next to the leader, in pixels of the video (1080 wide)
  trailOpacity: [0.85, 0.65] as [number, number],
  winnerPx: [9, 6] as [number, number], // the winner's own trail
  lookUp: 24, // the camera looks this far uphill of the leader: higher = leader lower in the picture, more trails behind
  camSmooth: 0.8, // seconds of smoothing on the point the camera follows (the leader)
  // The camera zooms with the race (× zoom), section by section: out on fast straights (the speed and the trails),
  // in on bends and slow technical parts, and out again if the top 3 spread so far apart they'd leave the picture.
  zoomIn: 0.6, // closest
  zoomOut: 1.35, // furthest
  zoomSlow: 28, // m/s (100 km/h): the leader at this speed or slower counts as slow (in) …
  zoomFast: 50, // … at this or faster as fast (out)
  zoomTurn: 40, // degrees a second of turning that counts as a full bend (in)
  spreadNear: 12, // metres between the leader and the furthest of the top 3 that still fits close up …
  spreadFar: 70, // … and that needs the camera all the way out
  airZoom: 0.85, // × while the leader is in the air
  finishZoom: 0.8, // × in the last seconds before the winner crosses the line
  finishZoomTime: 2.5, // … that many seconds
  zoomSmooth: 1.2, // seconds of smoothing on the zoom (so it glides)
  dayOne: '2026-12-15', // the date that is "Day 1" in the video (launch day); the day number counts up from it
  intro: 1.6, // seconds on the start line with the mountain's name before they set off
  after: 5, // longest wait (seconds) after the winner finishes for 2nd and 3rd to arrive
  afterMin: 1.8, // … and the shortest
  winnerCard: 5, // seconds on the winner: the camera swoops in on them, with their name, title and stats
  swoop: 1.3, // seconds that takes, and to pull back out
  winnerFill: 0.29, // share of the picture's height the winner fills
  endCard: 4.5, // seconds the results (top 3) stay up
  endPull: 1.5, // during those the camera pulls back to this many times the distance …
  endMax: 1.25, // … but no further than this (× the OVERVIEW framing): beyond it are only mountains to get stuck in
  closeTrail: 0.4, // metres: width of the winner's trail in their close-up
  glow: [[3, 0.2], [1.9, 0.4]] as [number, number][], // the gold glow under the winner's trail: [× its width, opacity]
  glowColour: 0xffb300,
  sightGap: 4, // metres the view of the leader clears the ground by: the camera rises over ridges in the way
  // Camera angle: it turns up to yawMax degrees either side of straight downhill to look past canyon walls
  // and ridges rather than climb over them, and comes down around jumps so the airtime shows.
  yawMax: 50, // degrees either way
  yawCost: 0.35, // how much it prefers straight on (higher = turns only for a bigger saving in height)
  yawSmooth: 1.5, // seconds of smoothing on the turn (a gentle swing, never a whip)
  jumpLow: 0.5, // × the camera's usual height while the leader is near a jump …
  jumpWindow: 1.2, // … from this many seconds before the take-off to as long after the landing
  maxSteep: 1, // the camera is never higher than this × its distance (1 = looking down at 45° at most; was 2)
  crashSize: 4.2, // metres tall: the crossed skis left where someone crashed
  // Skiers with the plain Classic trail (a grey groove) get one of these, so the slope is colourful.
  palette: [0x1e8fff, 0xff4d6d, 0x18b25e, 0xff7a1a, 0x9b4dff, 0x00b8c4, 0xf23fb3, 0x5b5bff, 0xd99a00, 0xe2332b],
  medals: ['#ffc21a', '#d5dbe6', '#f0b48a'], // rank circles of the top 3 (as on the leaderboard)
  fps: 60,
  bitrate: 22_000_000, // video quality (bits per second)
};

/** Recap v2 (/replay/, "Recap v2"): an edited video with cuts, replays and a voiceover script
 * (src/replay/director.ts picks the shots; src/replay/stage.ts films them). Uses OVERLAY for the rest. */
export const RECAP = {
  // The video goes down the course in order (the style of the user's favourite daily recaps): everyone
  // dropping in together, cameras at spots along the way, the field and the leaders in turn, the places
  // where people found something with its number in the header, then the finish and the results.
  length: 57, // most seconds the director plans for (a ceiling, not a target); leaves room for edits under hardMax
  hardMax: 59.5, // never longer: YouTube claimed the Dec 21 post for running over 60 s. Make video refuses above this
  // Short-form viewers decide in the first 1–3 s (2026-12-17: the first recaps averaged 1 s watched).
  hook: 3.5, // seconds of the opening: everyone dropping in, with the hook line in big letters
  titleTime: 2.2, // seconds the hook's big words stay up over the first shot after the opening (the opening itself is the title)
  captions: true, // show the voiceover script over the preview in /replay/ (never in the made file: TikTok makes the captions)
  shotLen: 3, // seconds of each shot between the moments (the field, or the leaders)
  shotMin: 2.5, // seconds: shortest shot of a moment …
  shotMax: 5, // … longest (a shot grows to fit its line of script, up to this)
  lead: 1.2, // race seconds a shot starts before the skier gets to the spot
  bigWin: 1, // seconds: a winning margin this big gets said at the finish …
  ledSlack: 0.15, // … and 'led from start to finish' when nobody got anywhere down the course more than this many seconds before the winner
  paceStep: 50, // metres: the sections a run's own pace is measured over (times on a stretch are compared at the same pace)
  winnerDip: 3, // score taken off the winner's own moments: they already have the finish
  sameKind: 5, // score taken off each further moment of the same kind (a second corner cut), so the video shows different things
  scSay: 1, // seconds: what a shortcut saves (or costs), at the same pace, is only said this big or bigger (smaller is within what the replays can tell)
  tieSlack: 0.09, // seconds: a corner cut the winner tied with someone else's (within what the replays can measure) goes to the other player
  perPlayer: 2, // most moments about one player (the winner one fewer: they have the finish), so the video isn't all the winner
  momentsMax: 5, // most moments (corner cuts, shortcuts, launches, hotspots) in one video …
  fillMin: 5, // … and time kept for at least this many shots of the field and the leaders in between
  montage: 2, // seconds of each extra skier crashing at a hotspot
  hookBackNear: 150, // the opening ends before anyone is put back within this many metres of the start …
  hookCutBefore: 0.3, // … this many seconds before it (user 2026-12-20: it lingered on a player reset to the top)
  jumpGap: 4, // metres in one tick that mean a skier was put back (a checkpoint): crash shots that would show it are left out
  replayScore: 18, // a moment scoring this much (see director.ts) also gets a replay, at normal speed, from the chase camera …
  replaysMax: 2, // … at most this many
  replayGap: 2, // race seconds: two moments of the same skier closer than this aren't both shown
  firstSpot: 60, // metres down the course where the in-between spots start …
  spotGap: 60, // … and how far apart they (and the moments) stay
  finish: 6, // seconds of the finish shot before the winner crosses: one long shot from in front of the line, 1st and 2nd in frame …
  finishPov: 1.5, // … the last this many of them from the winner's own view (chase camera) …
  finishAfter: 0.6, // … through the line …
  finishHold: 1, // … then a low camera where they stop, for the slide and the sideways pose, until this many seconds after they've stopped
  droneReach: 0.5, // drone camera: how far down the course it flies (share of the winner's run) …
  droneUp: 34, // … metres above the course
  droneBack: 26, // metres behind the point it looks at
  droneFov: 58,
  topRuns: 10, // crashes and jumps are looked for among this many of the fastest
  jumpMin: 0.7, // seconds of air for a jump to be worth showing
  closeFinish: 1, // seconds: a winning margin under this keeps the finish shot running until 2nd is home
  stealLate: 4, // a podium place stolen: the pass came in the last this many seconds before the line …
  stealShare: 0.5, // … after the one passed was ahead for at least this share of the race (shown as a replay after the finish)
  // What people found (analysis.ts):
  offPisteMargin: 4, // metres past the piste's edge that count as off it (not just a wide line)
  offMin: 1, // seconds off the piste (and off every shortcut) for it to count as a line of their own …
  offGap: 0.3, // … a dip back onto the piste shorter than this doesn't end it
  offAfter: 40, // metres of track past where they came back that still count when timing a line off the piste (getting back on line costs time too)
  offSaveMin: 1, // seconds it must save on the field's median over the same stretch (at the same pace) to be shown: as big as a shortcut's saving must be to be said (scSay)
  ownAirMin: 1, // seconds of air with no jump near the take-off to count as finding their own launch …
  jumpNear: 25, // … metres from a built jump's lip that still counts as that jump …
  airNear: 15, // … and only if at most ownAirShare of the field got air within this many metres (along the course) of it
  ownAirShare: 0.2,
  offMax: 2, // most of these lines (off the piste, not a shortcut) shown in one video
  hotNear: 3, // metres from a tree or rock (past its trunk) for a crash to count as hitting it
  hotMin: 3, // skiers who must have hit the same tree, rock or edge to show it
  edgeCell: 12, // metres: falls over an edge this close together count as the same spot
  montageMax: 4, // most skiers shown crashing at one spot, one after another …
  // The chase camera is the game's own (CAMERA: distance, height and field of view grow with speed, wider on a tall screen).
  chaseTurn: 0.25, // seconds of the skier's movement the chase camera follows (smooths out wobbles)
  // Side camera: a cameraman standing well off to the side of a jump with a long lens. He never moves,
  // he only turns to keep the skier in frame as they fly past.
  sideAway: 45, // metres from the jump, at least …
  sideAwayPerM: 0.6, // … plus this much per metre the jump covers, so the whole jump fits in the swing
  sideLevel: 3, // he stands at least this high above the middle of the jump, so the slope stays behind the skier
  // (looking up from below, it's all sky and you can't tell they're moving); higher if a bump is in the way
  sideFov: 30, // long lens: narrow view, so the skier still fills the frame from far away
  // Fixed cameras at a spot (wide, low): they stand still and turn partly toward who they're about.
  wideAway: 34, // wide: metres beside the course …
  wideBack: 6, // … this far back up it …
  wideUp: 22, // … this high above the spot
  wideFov: 50, // (the least zoom: shots zoom out from here to fit everyone)
  lowAhead: 16, // low: metres down the course from the spot, looking back up at it …
  lowAway: 6, // … this far to the side …
  lowUp: 1.4, // … this high above the snow
  lowFov: 60,
  frontAhead: 60, // front (the opening): metres down the course from the start, facing back up it …
  frontUp: 10, // … this high
  frontFov: 50,
  // Every fixed camera zooms out until everyone its shot is about stays in the tall 9:16 frame for the whole shot.
  near: 70, // metres: shots of the whole field are about everyone this close to the spot
  frameMargin: 1.2, // that zoom, times this (room to spare) …
  fovMax: 95, // … but never wider than this (degrees, vertical)
  // Every shot's camera is worked out before it plays, smoothed, then checked. One that still
  // turns or zooms too fast, loses its skiers or shows them tiny is swapped for another camera
  // (side or chase for one skier; wide, front, then overhead for the field). The editor says so.
  smoothTurn: 0.35, // seconds over which the camera's turning is smoothed (bigger = calmer)
  smoothZoom: 0.6, // … its zoom
  smoothMove: 0.25, // … and a moving camera's (chase, drone) position
  maxTurn: 70, // most degrees a second a camera may turn …
  maxZoom: 40, // … or zoom
  canopy: 1.6, // metres: how wide a pine counts as, for whether a tree blocks a recap camera's view …
  propKeep: 3, // … except trees and rocks this close to the skier (the one they hit is what the shot's about)
  maxMove: 1, // most metres a second a fixed camera (wide, low, front, side) may move: they stand still
  minSeen: 0.7, // share of the shot its skier (or someone, for the field) must be in frame and not behind the snow
  tagFar: 120, // name tags in those cameras: none for skiers farther than this (m) or behind the snow
  minPx: 26, // smallest a shot's skier may be on screen (pixels tall, at their biggest in the shot)
  pickRise: 16, // metres a fixed camera may climb above its spot to see over the snow …
  pickClear: 2.5, // … keeping its view this far clear of it (not grazing a crest) …
  pickNear: 14, // … and at least this many metres (sideways) from where skiers go, or it ends up looking straight down on them
  trackZoom: 0.7, // shots about one skier (or 1st and 2nd) zoom in to this share of the camera's usual view, keeping them in frame
  finishBack: 10, // metres before the line where the finish camera's spot is (it stands frontAhead past that, facing up the course)
  follow: 0.5, // how much fixed cameras turn toward who they're about (0 = hold the middle of the shot, 1 = keep them centred)
  wideScale: 1.5, // skiers drawn this much bigger in wide shots, so they read on a phone
  // Story recaps (2026-12-24, vault: Recap Stories): one story a video, cut to the voice.
  storyOpen: 1.3, // race seconds the opening title starts at: everyone already fanning out (at 0 they're one dot)
  storyClose: { away: 17, up: 1.4, fov: 62, push: 0.12, lookUp: 4.5, angles: [28, -28, 42, -42, 60, -60] }, // a shot marked "close" in the story file: a low camera right by its spot, as in CLIP.crashCam
  storyCloseIn: 0.6, // … and seconds after the first skier comes past that it starts, so the first frame is already busy
  storyGap: 0.12, // seconds between one line and the next (no dead air: the big daily recaps never stop talking)
  storyEnd: 0.5, // … and after the last line, before it loops
  storyTrail: 0.22, // how strongly everyone's trails show behind a shot about one skier (× their usual) …
  storyTrailField: 0.6, // … and behind shots of the whole field
  storyNear: 0.62, // the chase camera's distance and height (× the game's): closer, so who it's about reads on a phone
  // In a close shot the skiers around who it's about stay in. Whoever would cover them at some point is
  // shown only for their clear stretches of the shot, so nobody blinks in and out:
  storyClear: 0.9, // metres: covering = this near them, or the line from the camera to them …
  storyFace: 0.35, // … or right in front of the camera (within this much of the way to them)
  storyStay: 0.45, // seconds: a clear stretch shorter than this isn't worth showing
  storyPop: 0.2, // seconds a skier takes to shrink away or grow in at the ends of a stretch
  capWords: 4, // most words in a caption at once …
  capChars: 20, // … and most letters
  capY: 1400, // px from the top (of 1920): above TikTok's own caption and buttons
  wordsPerSecond: 2.2, // how fast the voice speaks (numbers count a word per digit: sayTime in director.ts), to warn when a script line won't fit before the next one. Kokoro am_michael at 1.1 measured ~2.4; a little under, to be safe
};

/** The short daily clip (/replay/, "Short clip"): one moment, no voice (src/replay/clip.ts). */
export const CLIP = {
  // Everyone who hit the same tree or rock, one after another, with a count:
  crashLeast: 8, // people who must have hit it to be offered
  crashList: 3, // most of these offered a day …
  crashApart: 20, // … at least this many metres from each other
  crashMost: 200, // most people shown
  crashFirst: 0.5, // seconds in when the first one hits (they are already in the picture on the first frame) …
  crashSpan: 10, // … the rest arrive over this many seconds at most …
  crashGap: 0.35, // … or this many each, if there are few
  crashRamp: 0.75, // how they speed up (1 = evenly, lower = slowly first and a flood at the end)
  crashAfter: 1.8, // seconds after the last one
  crashCam: { away: 15, up: 4.5, fov: 52, push: 0.22, lookUp: 2.2, angles: [0, 20, -20, 40, -40, 60, -60, 85, -85] }, // metres from it and above it; push: how much closer it glides over the clip (share of the distance); angles: degrees round from straight down the course it may stand
  // The day's longest jumps, the longest one last and in slow motion:
  jumpShow: 3, // how many (one a person)
  jumpMin: 0.9, // seconds of air to count
  jumpBefore: 0.5, // race seconds shown before the take-off …
  jumpAfter: 0.6, // … and after the landing
  jumpRate: 0.55, // speed of the slow motion (1 = normal)
  // The elimination race: 100 people from the middle of the board start together (nobody a recap has shown
  // winning), and at each line only the first so many go on:
  raceCast: 100, // people
  raceSkip: 25, // the top of the board left out
  raceKeep: [50, 20, 5], // how many get past each line …
  raceLines: [0.27, 0.52, 0.77], // … about how far down the course they are …
  raceShift: 0.08, // … give or take this much: where everyone comes through closest together
  raceRate: 0.6, // speed at a line and at the finish (1 = normal)
  raceBefore: 1.1, // race seconds shown before a line closes …
  raceAfter: 0.65, // … and after
  raceOpen: { before: 0.6, rate: 0.4 }, // the first line opens the video: straight into the crowd reaching it, slower
  raceWinner: 2.2, // seconds the picture stands still on the finish line, with who won
  raceBetween: 2.2, // seconds with the pack between two lines
  raceLast: 4, // seconds of the last few before the finish shot
  raceCam: { away: 21, up: 5.5, fov: 58, push: 0.1, lookUp: 2, angles: [18, -18, 32, -32, 48, -48, 0] },
  racePuff: 0.75, // seconds a knocked-out skier's snow puff lasts
  // The winner's run, from right behind them:
  winnerTime: 13, // seconds before the finish it starts
  winnerAfter: 1, // … and goes on after it
};

/** Skiing just past a tree at speed: a whoosh on that side (looks and sound only, it's worth nothing). */
export const CLOSE_CALL = {
  gap: 0.9, // metres of air between you and the trunk, at most
  speed: 16, // m/s, at least (58 km/h)
  again: 0.35, // seconds before the next one
};

/** Going back to the last gate at speed (F, and the pause screen; CRASH.flyHold): on since 1.5. */
export const FLY_ON: boolean = true;

export const VISUAL = {
  watchOpacity: 0.4, // how solid you look on the way back to a gate, until you steer (0 … 1)
  leanFullSpeed: 26, // speed (m/s) at which steering leans the skier fully into the carve pose
  decorSpacing: 7, // metres between chances of edge decoration (saplings, buried pines, scree)
  decorChance: 0.45, // chance per side per step that a decoration is placed
  poleSpacing: 14, // metres between piste-edge marker poles
  poleHeight: 1.9, // metres
  groomSpacing: 1.3, // metres between the groomed lines along the piste (corduroy days only)
  groomStrength: 0.055, // how much darker those lines are (0…1)
  turnSigns: {
    // Arrow boards on the outside of sharp corners (looks only, nothing to hit).
    minTurn: 0.6, // rad: corners that turn less get none
    sharp: 45, // metres: what counts as sharp (radius)
    spacing: 9, // metres between boards
    most: 6, // per corner
    off: 2.2, // metres outside the piste edge
  },
  gateBannerHeight: 4.6, // metres above the snow to the bottom of a gate's banner (keep clear of the camera, ~4+)
  gatePulseSpeed: 1.6, // pulses per second of the next gate's hologram
  holoOpacity: 0.85, // gate hologram strength (0…1): lower = more see-through
  holoPassedOpacity: 0.3, // strength of a gate's hologram after you've passed it
  holoFlashTime: 0.5, // seconds a gate flashes bright as you pass through it
  finishHeight: 9, // height of the finish arch (m)
  startHeight: 10, // height of the start arch (m): high enough to stay out of the starting view
  archChaseSpeed: 0.9, // runs per second of the light chase under the finish banner
  beamHeight: 260, // metres the beams over the next gate's two posts reach up
  postRadius: 0.28, // radius (m) of a gate's posts at the foot
  postBase: 0.4, // how solid the posts look (0…1)
  postArrows: 0.5, // how white the arrows climbing them are (0…1)
  beamRadius: 0.14, // radius (m) of those beams up close
  beamArrows: 9, // metres between the arrows climbing them
  beamArrowWhite: 0.3, // how white those are (0…1)
  beamWiden: 0.004, // how much wider it gets per metre away from the camera (keeps it visible far off)
  beamBase: 0.24, // how solid the beams look (0…1)
  beamFogScale: 3, // the shaft fades into fog this many times further away than the rest of the gate
};

export const SCENERY = {
  // The mountains beyond where you can ski (render-only; the course is never changed).
  reach: 650, // metres from the route the background mountains reach
  cell: 10, // metres per facet of the background mountains (smaller = finer, slower)
  blend: 22, // metres past the fence over which the valley wall turns into mountains
  bendMix: 3, // how much the nearest bend decides the ground out of reach (lower = softer between two bends)
  openFrom: 0.75, // out of reach the mountain only falls away where more than this share of the bends nearby are cliffs (else a wall would end as a thin spike)
  wallEase: 10, // metres over which the steep wall eases into the range's slope
  rangeRise: 0.12, // metres of rise per metre outward, under the peaks
  peakHeight: 170, // metres: height of the tallest ridges and peaks
  peakRamp: 320, // metres outward over which the peaks grow to full height
  peakSize: 260, // metres between the big peaks
  valleyBelowDrop: 110, // the valley floor lies this far below the bottom of a cliff drop's sim profile
  cliffRun: 34, // metres outward the cliff face takes to reach the valley floor
  crags: 14, // metres of crag bumps on the cliff face
  valleyWidth: 230, // metres past a cliff edge before the far range starts rising
  snowSlope: 0.74, // mountain faces flatter than this (normal's y) can hold snow; steeper ones are bare rock
  snowLine: 28, // metres above the piste where snow starts covering the gentle faces (below: mostly rock)
  snowCap: 120, // metres above the piste where the tops are snow-capped
  forestBelow: 60, // metres below the piste where valley-floor forest starts (cliff sides)
  rock: 0x6f7591, // mountain rock
  rockDark: 0x4b4f66, // darker rock bands
  rockLight: 0x8b91aa, // lighter rock bands
  snow: 0xf4f8ff, // mountain snow
  forest: 0x2d6e58, // valley-floor forest seen from above
};

/** The look of the mountain's surface (render/surface.ts), looks only. */
export const SURFACE = {
  rock: [0x737996, 0x565b78, 0x9096ae] as [number, number, number], // layers of rock
  ledge: 0xf2f6ff, // snow lying on the rock's ledges
  ice: 0xb9dcff, // icicles hanging off them
  cell: 9, // m: size of a block of rock near the course …
  farCell: 22, // … and in the mountains behind it
  tilt: 1.5, // how much the blocks lean every way (0 = smooth)
  farTilt: 0.8,
  farHaze: 0.9, // clear days: the most the haze hides of the far mountains (1 = flat shapes)
  ripple: 0xa3baf0, // the shaded side of wind ripples
  bankLit: 0xffffff, // the bank of snow along the piste
  bankShade: 0x93adec,
  hollow: 0xa8c0f5, // hollows in the snow lean this way …
  hollowPerMetre: 2.2, // … by this share per metre they're deep
  hollowMost: 0.4,
  warm: 0xfff0d2, // slopes facing the sun
  warmth: 0.3,
  sparkle: 0.9, // glints of sun in the snow (0 = none)
};

/** Clouds, far ranges, sun, moon and stars (render/sky.ts), looks only. Distances in metres from the camera (it draws up to 1500). */
export const SKY = {
  drift: 0.0022, // radians/s the clouds move
  clouds: { count: 13, rainy: 20, puffs: [3, 6] as [number, number], size: [26, 58] as [number, number], far: [700, 1050] as [number, number], up: [130, 420] as [number, number] },
  ranges: [ // farthest first. peaks: how many all the way round; shade: how much of the sky's blue they take (the rest is haze)
    { far: 1400, up: -160, height: 430, skirt: 900, peaks: 26, shade: 0.3 },
    { far: 1240, up: -220, height: 330, skirt: 900, peaks: 34, shade: 0.55 },
  ],
  plumes: { count: 9, length: 190, height: 34 }, // windy days: snow blowing off the peaks (m)
  // Where the sun is drawn: ahead and low, so you see it on the way down (the light itself comes from behind you, LOOK.sunDir).
  sun: { far: 1330, size: 420, dir: [-0.42, 0.3, 1] as [number, number, number] },
  stars: 420,
  // Clear nights: northern lights. Curtains of light; colours from the foot to the top.
  aurora: { curtains: 3, far: 1180, up: 130, height: 420, colours: [0x3dffa8, 0x22c9ff, 0xa14dff] as [number, number, number], strength: 0.62 },
};

/** Waterfalls, castles, mountain huts and hot air balloons out of reach of the course (render/scenic.ts), looks only. Metres unless it says otherwise. */
export const SCENIC = {
  sites: { // where they can stand: places you look at on the way down
    step: 15, stepOut: 9, eyeStep: 20, // how finely it looks (along the course, outward, along your way down)
    grid: 9, // size of the coarse grid of heights it looks at (smaller = more exact, slower to load)
    reach: 60, // how far past the fence
    near: 45, far: 270, // seen from between these distances
    ahead: 0.84, // how close to straight ahead (1 = dead ahead)
    facing: 0.35, // how much it faces you
    fallSlope: 0.5, hutSlope: 1.05, // waterfalls where it's steeper than this, huts where it's flatter than that
    apart: 170, // between two waterfalls
    highest: 0.6, // radians: the top of a waterfall is at most this far above where the camera looks, or it's out of the picture
    minSeen: 2, // at least this well (1 = from one place 100 m away)
    asked: 500, tries: 140, // the most places it checks for room, and then for a clear view (more = slower to load)
  },
  mix: { second: 0.6 }, // each mountain has one kind of scenery; this share of them has a second
  planned: { '2027-01-02': ['castle', 'huts', 'balloons'] } as Record<string, string[]>, // days with scenery picked by hand (one of falls, frozen and castle at most)
  falls: {
    most: 2, minRise: 14, height: [38, 66] as [number, number], width: [44, 66] as [number, number],
    water0: [9, 12.5] as [number, number], // how wide the water is at the top
    water: [0x4fa9f5, 0xa9dcff, 0xffffff] as [number, number, number], // deep, lighter, foam
    speed: 1.5, // how fast it runs
    ice: [0xa5dcff, 0xe4f5ff, 0x6fbdf2] as [number, number, number], // icicles light and white; deep in a frozen fall
    cell: 5.5, // size of a block of the cliff's rock
    ledgeSnow: 0.75, // how much snow lies on it (0 … 1)
    mist: 9, // puffs at the foot
  },
  castle: { size: 1.35, outline: 0.1, stone: 0xc9cede, trim: 0xa7aec6, snow: 0xf6faff, gate: 0x5b3a2a, slit: 0x2c3658, roofs: [0x2f62d8, 0xc93a4b, 0x1f9a8a] },
  huts: {
    most: 4, apart: 30, size: 1.9, outline: 0.07, smoke: 6, smokeColour: 0xe9eef8,
    lit: 0xffd257, glass: 0x8fd3ff, // windows: in the dark or bad weather, by day
    colours: { stone: 0x8d93a8, wood: 0xa8683a, roof: 0x5b3a2a, snow: 0xf6faff, trim: 0x6b4026 },
  },
  balloons: {
    count: [2, 4] as [number, number], out: [120, 240] as [number, number], up: [55, 105] as [number, number], // to the side of the course, above it
    size: 1.25, bob: 2.2, outline: 0.16, basket: 0x9a6535, rope: 0x4a3526, glow: 0xff7a1f,
    colours: [[0xff4d3d, 0xfff4dc], [0xffc21a, 0xff7a1a], [0x2f8cff, 0xffffff], [0x22b573, 0xfff06a], [0x8a4dff, 0xff8ad1]],
  },
  light: { night: 0x9db4f5, dull: 0xc6d2e2 }, // what the dark and bad weather do to water and mist
};

/** Small things that make the mountain feel alive (render/life.ts and friends). Looks only. Metres and seconds unless it says otherwise. */
export const LIFE = {
  trees: {
    gap: 4, // metres: pass closer than this and the tree rustles, from nothing at the edge to all of it right beside it (user, 2027-01-01: 9 was too far away)
    early: 0.04, // it starts this many seconds before you're level with it (user, 2027-01-01: as you ski past, not before)
    minSpeed: 7, fullSpeed: 42, // m/s: from nothing at all to a full shake
    curve: 1.8, // how late it builds up: 1 = evenly with speed, higher = slow skiing barely moves them (user, 2027-01-01: far too much when slow)
    lean: 0.13, crashLean: 0.28, // radians: passing by, and skiing into it
    brushLean: 0.35, // small trees you ski right over
    swing: 15, settle: 2.1, // how fast it rocks, and how quickly it stops
    shiver: 0.4, shiverSpeed: 31, // the quick rustle on top: share of the lean, and how fast
    snowGap: 2.2, // only this close does its snow come down
    again: 1.1, // the same tree not more often than this
    clumps: 14, crashClumps: 70, // lumps of snow that come down off a snowy one
    idleEvery: [1.6, 4.5] as [number, number], idleClumps: 7, // now and then one near you drops some by itself
  },
  poles: { gap: 0.75, lean: 0.7, swing: 17, settle: 3.2 }, // marker poles you clip
  clumps: { max: 420, size: [0.07, 0.24] as [number, number], gravity: 9, drag: 1.1, life: [0.9, 2] as [number, number], colour: 0xeaf2fd },
  puffs: { max: 70, colour: 0xe2ecfb, night: 0x9fb2d8, opacity: 0.5 }, // soft clouds of fine snow
  gates: { lean: 0.2, swing: 15, settle: 3.4, near: 0.9, rings: 0.55 }, // the posts as you go through: radians, speed, settling; near: extra on the one you're closest to; rings: seconds the light runs up them
  snowOn: { // snow sticking to you
    crash: 1, powder: 0.5, powderRate: 0.55, // all at once after a crash; building up in powder (per second)
    fade: 0.16, fadeFast: 0.14, // gone per second, and more at speed
    land: 0.3, // a landing knocks this much off
    bits: 34, // lumps a second flying off you at most
    colour: 0xf3f8ff,
  },
  breath: { every: 2.8, tired: 1.1, tiredFor: 12, maxSpeed: 5, size: 0.17, colour: 0xf2f7ff }, // steam from your mouth; quicker just after a run
  confetti: { max: 420, count: 170, second: 170, secondAt: 0.9, up: [11, 19] as [number, number], in: [1.5, 11] as [number, number], size: 0.26, gravity: 7, drag: 1.25, life: [3.2, 5.4] as [number, number] }, // from both sides of the finish for a new best, and a second round around you (after the medal, if you won one)
  crowd: {
    most: 84, from: -17, to: 34, // people along this stretch of the finish (0 = the line)
    step: 1.25, rows: 4, rowGap: 1.15, fill: 0.72, // spacing, and the share of places taken
    hear: 150, draw: 300, // from how far you hear the bells and see them
    calm: 0.16, // how wild with nobody near
    dodge: 2.3, // they hop out of your way
    bells: 0.16, // share of them with a cowbell
    afterFinish: 7, // seconds they go wild
  },
  lift: { speed: 3.2, spacing: 11, riders: 0.72, wave: 42, sway: 0.05 }, // m/s, metres between chairs, share of chairs going up with someone on, how near you have to be for a wave
  clouds: { shade: 0.62, size: 78, wind: 2, cover: 0.8 }, // shadows over the slope on clear days: strength, metres from one to the next (a cloud is about half that), m/s; cover: share of the places that have one
  drift: { // loose snow blowing low over the ground: on stormy days, and a bit on calmDays of the others
    calmDays: 0.3, strength: 1, speed: 9, // how thick; m/s
    max: 260, every: [0.05, 0.13] as [number, number], wisps: [2, 5] as [number, number], // at once; seconds between gusts, and wisps in one
    length: [4.5, 10] as [number, number], height: [0.9, 2.1] as [number, number], life: [1.5, 2.8] as [number, number], // metres, seconds
    colour: 0xf4f9ff, night: 0x9fb2d8,
  },
  birds: { flocks: 4, each: [4, 7] as [number, number], scare: 27, speed: 11, away: 6.5, colour: 0x1c2233, beak: 0xffb21a },
  animals: {
    marmots: 4, hares: 3, deer: 2, // places on each mountain
    apart: 70, show: 120, // metres between two places; not drawn from further off
    marmotUp: 52, marmotDown: 8.5, // it pops up when you're this near, and ducks when you're this near
    hareScare: 20, deerScare: 17, hareSpeed: 9, deerSpeed: 12, runFor: 3.2, // it runs at least this long, then stops and looks back (and runs again if you come after it)
    charge: { deer: 3, hare: 2, marmot: 1.4, speed: 6, goal: 10 }, // the Wildlife Menace title: come this close (metres) at this speed (m/s) or more, this many times
    leap: { early: 0.3, deer: [1, 3.2], hare: [0.75, 1.9] }, // about to be run over: this many seconds before you reach it, a deer leaps high and a hare somersaults (seconds, metres up)
    fur: { marmot: 0x9a6a3f, marmotBelly: 0xd9a66b, hare: 0xf1f4fa, hareEar: 0x59617a, deer: 0xa9683a, deerBelly: 0xe6c49a, dark: 0x2b2230, antler: 0xd8c3a0 },
  },
  flight: { time: 6.2, height: 21, back: 30, ahead: 42, settle: 1.7 }, // the look over today's mountain the first time you open it: seconds, height above the slope, then how long it takes to come down to you
  shootingStars: { every: [5, 14] as [number, number], time: 0.9, length: 150 },
};

export const GRAPHICS = {
  // Graphics quality, best first (render/quality.ts). sharpness: most pixels drawn per screen pixel, each way. surface: rock blocks, ripples, glints.
  // life: how much of LIFE there is (crowd, animals, falling snow, cloud shadows …): 1 = all of it, 0 = none. Trees, poles and gates always react: that's free.
  levels: [
    { sharpness: 2, treeShadows: true, treeOutlines: true, surface: true, life: 1 },
    { sharpness: 1.5, treeShadows: false, treeOutlines: true, surface: true, life: 0.7 },
    { sharpness: 1, treeShadows: false, treeOutlines: false, surface: true, life: 0.4 },
    { sharpness: 0.75, treeShadows: false, treeOutlines: false, surface: false, life: 0 }, // last resort: fewer pixels than the screen (a little soft)
  ],
  minFps: 45, // auto goes down a level when the frame rate stays below this
  stretch: 2, // seconds of skiing per measurement
  slowStretches: 2, // slow measurements in a row before it goes down
  worthIt: 1.15, // the lowest level has to be this many times faster, or auto goes back to the best one
  hiccup: 0.5, // a frame longer than this (s) isn't counted (another app was in front)
  remember: 7, // days auto starts at the level it found last time
};

export const SPRAY = {
  maxBits: 1200, // most snow bits alive at once
  color: 0xe8f0fa, // snow colour (a touch bluer than the slope so it reads against it)
  minSpeed: 3, // m/s: no spray below this
  fullSpeed: 30, // m/s where speed-scaled spray is at full strength
  carveRate: 220, // bits per second at full carve and full speed
  skidRate: 200, // bits per second when skidding hard
  turnRate: 110, // bits per second from plain steering at full speed (was 35: user wanted more spray in turns)
  turnMinSpeed: 0.35, // share of the turn spray you still get at low speed (0 = none until full speed)
  turnKick: 3, // extra sideways throw (m/s) of snow from plain steering at full speed
  powderRate: 22, // bits per second while gliding through powder
  inherit: 0.55, // share of the skier's velocity the snow keeps
  gravity: 14, // m/s² on snow bits
  drag: 2.2, // air drag on snow bits (per second)
  life: [0.4, 0.9], // seconds each bit lives [min, max]
  size: [0.07, 0.19], // bit radius (m) [min, max]
  burstBits: 70, // bits in a full-strength landing or crash burst
  iceMul: 0, // spray on ice, as a share of normal (0 = none: ice doesn't throw snow; landing bursts too)
};

/** Speed lines (always, more with speed) and the jump boost, on screen only. The boost scales with the size of the boost (AIR.maxBoost = full). */
export const BOOST_FX = {
  colours: [0xffd21f, 0xff8a14, 0xf2420a] as [number, number, number], // fire: fresh, middle, dying (the speed lines use the first two, and white)
  fireRate: 220, // flames per second off the skis right after a full boost (fades as the boost does)
  fireLife: 0.42, // seconds a flame lives
  fireSize: 0.17, // flame radius (m)
  maxFire: 240, // most flames at once
  fireBlast: 45, // extra flames in one go as you land a full boost
  lines: 110, // places round the screen a speed line can be (more = thinner lines)
  lineSpeed: 3.2, // how often a line shoots outwards at full speed or boost (times per second)
  lineFrom: 13, // m/s (47 km/h) where the everyday speed lines start …
  lineFull: 36, // … and where there are the most of them (130 km/h)
  icy: 0x8fc0f5, // their colour, mixed with white (blue so they show on the snow)
  lineInner: 0.62, // how close to the middle they reach (0 = the middle, 1 = the screen edges)
  fovKick: 17, // degrees the view snaps wider at full boost (follows the camera shake setting)
  fovKickFade: 0.5, // seconds for that to fade
};

export const TRACKS = {
  maxPieces: 6000, // track pieces kept per ski; the oldest are reused after that (6000 × spacing ≈ 2 km)
  spacing: 0.35, // metres travelled between track pieces (lower = smoother curves)
  color: 0xcbd8ea, // multiplied onto the snow: lower/bluer = darker grooves (0xffffff = invisible)
  width: 0.09, // width (m) of each ski groove when just gliding
  skiGap: 0.26, // distance (m) between the two grooves
  smearWidth: 0.9, // total width (m) of the smeared band at full carve or skid
  carveSmear: 0.7, // how far a full carve smears the tracks (0 … 1; skidding smears fully)
  slideFull: 5, // sideways slide (m/s) that gives a full smear
  lift: 0.02, // metres above the snow (stops flicker)
  // On ice the skis only scratch the surface: thin, faint white lines drawn over the ice.
  iceColor: 0xffffff, // scratch colour on ice
  iceOpacity: 0.35, // how visible the ice scratches are (0 … 1)
  iceWidth: 0.04, // width (m) of each scratch
  iceSmearWidth: 0.35, // total width (m) when carving or skidding on ice
};

/** A game that runs in slow motion (a changed clock) is easier: those runs don't count (src/clockGuard.ts). */
export const CLOCK_GUARD = {
  slow: 0.9, // the game's seconds per real one below which a run doesn't count
  markAt: 120, // ticks into a run at which the server is told it started (run_marks in schema.sql)
  after: 4, // real seconds of skiing needed to tell
  gap: 0.3, // frames further apart than this are left out (the tab was in the background, or the computer asleep)
};

export const GHOST = {
  color: 0x2f9dff, // tint of the see-through ghost skier and its line (strong blue: pale tints vanish against snow)
  opacity: 0.55, // how solid the ghost looks (0 … 1)
  skinTint: 0.2, // how far a ghost's outfit colours are pulled towards the ghost blue (0 = its own colours, 1 = all blue)
  fadeNear: 1.5, // metres: closer than this to you, the ghost is at its faintest
  fadeFar: 5, // metres: further than this, the ghost is at full opacity
  closeOpacity: 0.25, // share of its opacity the ghost keeps when right on top of you
  finishFade: 1.2, // seconds the ghost takes to fade out after it crosses the finish
  trailWidth: 0.1, // width (m) of the ghost's line on the snow
  trailOpacity: 0.55, // how visible the ghost's line is (0 … 1)
  rivalColor: 0xff7a1a, // the next skier's ghost: its line (and tint) is orange, so you can tell it from your own
  rivalEvery: 60, // seconds: on a restart, look up who's next again if the last answer is older than this
  gapEvery: 0.1, // seconds between live gap readout updates (steadier to read than every frame)
};

/** Live matches (src/live/). The rules of a match (cuts, prizes) are the server's: live_rule in supabase/live.sql. */
export const LIVE = {
  min: 3, // skiers to start a match (shown only; the server decides: live_rule)
  max: 8, // … and at most
  pairs: 6, // … where two are out per round until this many are left, if there are more than `max`
  maxPrivate: 16, // … in a private match (the menu's text)
  every: 1, // seconds between check-ins during a match: sends your keys so far, gets everyone else's
  behind: 2.3, // seconds the others are shown late, so there's always something to play: two check-ins and the trip
  watchBehind: 2.7, // … and when you only watch: nothing is ever guessed then, so it has to be enough
  // The quick line between the games (src/live/wire.ts): with it the others are shown as of now.
  wireGap: 0.1, // seconds between two messages at least …
  wireQuiet: 2, // … and at most, while you're skiing
  wireBots: 0.5, // seconds a bot is guessed on without its keys (they come 1.5 s ahead)
  wireLost: 3, // seconds without a word after which someone is shown the late way again (`behind`)
  wireTrip: 0.07, // seconds a message is on its way, about
  wireCatch: 0.5, // seconds in which small differences are made up …
  wireJump: 0.6, // … and seconds of difference from which they're put right at once
  wireKeys: 2000, // the most a message may hold: key changes …
  wireTicks: 20000, // … and ticks
  resume: 0.35, // seconds of it needed to go on after running out all the same
  spare: 18, // ticks that should be left when the next ones come (more: they play a little faster, fewer: slower) …
  slower: 0.12, // … by at most this share
  faster: 0.06,
  guess: [1, 0.3], // seconds of guessing what they do when nothing has come: just after the start, and later
  late: 4, // seconds behind at which they catch up at double speed
  drawn: 7, // skiers drawn at most: in a big private match only the nearest ones, so it stays smooth
  opacity: 0.75, // how solid the others look (0 … 1)
  eyeNear: 4, // metres from the camera at which someone has faded to …
  eyeOpacity: 0.08, // … this share of that, so nobody blocks your view
  eyeFar: 10, // … and where they're fully there again
  // The start of a round: everyone from the same spot, off together.
  lineOpacity: 0.1, // how solid the others are while they're still on your spot (you stay easy to see) …
  lineClear: [0.6, 3.5], // … and metres from you where they come up, to fully there
  lineTime: 11, // seconds into a round that count as the start
  launchEvery: 0.35, // seconds between check-ins in the first seconds, so their start is really theirs (then slowly up to `every`)
  sure: 1.3, // seconds after GO without a sign of someone setting off: they're put back on the line
  namesAt: [4, 5.5], // seconds into a round when names come up (all of them on the start line is too much)
  stillGone: 1.2, // seconds without a sign of life (their game is in the background, paused or closed) after which someone fades from the slope …
  stillStood: 3, // … and seconds of standing still on it
  namesNear: 28, // metres from you up to which a name shows fully …
  namesFar: 42, // … and from where it's gone
  again: 2.6, // seconds from the finish line to standing at the start again, with how the run went (R is quicker)
  push: 0.6, // seconds after a round's GO in which you set off by yourself, in a tuck, until you press something
  stageAngle: 0.45, // radians from straight ahead the camera stands, for the winner beside the results …
  stageFill: 0.5, // … and how much of their space they fill
  hurry: 15, // seconds before a cut when the clock turns red
  lobbyOff: 4, // seconds before the start when the lobby card goes
  sweep: 0.3, // seconds until the sweep covers the screen after the last chance (then you're at the start)
  revealOff: 0.25, // seconds before the 3-2-1 when "X is out" goes
  oldTimes: 2.4, // seconds the wiped times stay on the list, struck through
  boardAfter: 0.7, // seconds into the match when the list and the clock show
  newsTime: 3, // seconds a message stays up
  chatTime: 9, // seconds a chat message stays on screen while you ski …
  chatKeep: 40, // … how many you can look back at …
  chatMax: 100, // … and letters in one (the server cuts at 120)
  waitEvery: 2.5, // seconds between check-ins while looking for a match (the server drops you after 10)
  foundWait: 1.5, // seconds "Match found" shows before you're taken there
  joinTries: 6, // times a match's page asks to get in when nothing comes back, before it gives up and shows the menu …
  joinWait: 0.7, // … seconds between them …
  joinSlow: 5, // … and how long one may take
  keepPlace: 60, // seconds the server keeps your place after you drop out ('drop' in live.sql): how long you can reconnect
  lostAfter: 7, // seconds without an answer before you're told the connection is gone
  syncSlow: 6, // … and how long one question may take before it's asked again
  lobbyEvery: 1.5, // seconds between check-ins in a lobby
  listOpen: 20, // seconds the lobby holds still for the list of mountains at most
  palsEvery: 6, // seconds between looks at which friends are online, in a lobby
  invitedEvery: 8, // seconds between looks for an invite, if you have friends …
  invitedIdle: 120, // … and if you don't
  lookEvery: 45, // seconds between looks at how many people are waiting (menu only)
};

/** The skins you only get from public live matches, in the order you get them. The server hands them out
 * (live_items, filled by supabase/shop.sql). on: whether they're in the game. They must be off
 * in a release without live mode: nobody could get them. */
export const LIVE_SET = {
  on: true,
  id: 'grim',
  name: 'Grim',
  items: ['boots.grim', 'mittens.grim', 'pants.grim', 'poles.grim', 'skis.grim', 'trail.grim', 'helmet.grim', 'jacket.grim'] as string[],
};

/** Daily quests (picked by scripts/quests-sql.ts; after changing this: npm run quests:sql). */
export const QUESTS = {
  coins: [10, 20, 30], // for the easy, medium and hard quest; all three also give a free snow globe
};

/** Weekly quests, Monday to Sunday (same script). One from each list, [what, how much]; past mountains count too. */
export const WEEKLY = {
  from: '2026-12-28', // the first week (a Monday)
  coins: [400, 600, 1000], // easy, medium, hard; all three also give a free Epic globe (user, 2027-01-01)
  // (ice, powder: metres; minutes: on the slopes, unfinished runs too; live, livewins: public Live knockout matches played, won; leaving early doesn't count)
  easy: [['days', 4], ['runs', 30], ['mountains', 5], ['airtotal', 300], ['powder', 3000], ['live', 3]],
  medium: [['clean', 25], ['airtotal', 600], ['shortcuts', 10], ['mountains', 7], ['nobrake', 10], ['ice', 3000], ['minutes', 60], ['livewins', 1]],
  hard: [['golds', 5], ['runs', 75], ['days', 7], ['shortcuts', 15], ['nobrake', 25], ['ice', 10000], ['minutes', 180], ['livewins', 5]],
};

/** The bunny hill's coach (the tutorial course itself is in scripts/bunny-hill.ts). */
export const COACH = {
  steerTime: 18, // ticks (60 = 1 s) to hold left, and right, to learn steering
  tuckTime: 75, // ticks of tucking to learn it
  carveTime: 35, // ticks of carving into a bend to learn it
  slowPace: 0.25, // time runs this fast when a lesson wants a new key (1 = normal) …
  stuckSpeed: 4, // m/s: slower than this …
  stuckTime: 100, // … for this many ticks (in the trees, facing uphill) and the coach shows the way back
  slowTime: 5, // … until you press it, or this many seconds
};

/** Name and title floating over a skier (replays, the other skier's ghost). */
export const NAMETAG = {
  height: 2.1, // metres above the snow under the skier
  fullSizeAt: 14, // metres from the camera: full size up to here, then smaller with distance
  minScale: 0.6, // never smaller than this share of full size
  overviewLift: 34, // pixels higher in the mountain view, clear of the marker on the skier
};

export const MEDAL_REVEAL = {
  slamTime: 620, // ms for the medal to spin in and slam down
  holdTime: 1700, // ms it stays at the centre after landing before flying to its slot (any key skips)
  flyTime: 450, // ms to fly into the medal row
  skipGrace: 700, // ms after the finish before Space/Enter/Esc can skip it (racing keys never do)
  sparks: 18, // sparks bursting out on impact
  sparkReach: 230, // px the sparks fly
  timeScale: 1, // slows the whole reveal down (e.g. 10) to check it frame by frame
};

/** Coins flying into the counter when rewards are paid (ms / px). */
export const COIN_FX = {
  chipGap: 500, // between reward chips popping in
  coinGap: 55, // between coins leaving one chip
  flyTime: 1050, // one coin's whole trip (pop out, hang, swoop)
  burst: 46, // how far coins pop out of the chip
  arc: 90, // how high the swoop curves above the straight line
  coinsPer: 10, // one flying coin per this many coins…
  minCoins: 3, // …but at least this many per reward
  maxCoins: 10, // …and at most this many
};

export const COUNTDOWN = {
  step: 0.6, // seconds per number of the 3-2-1 (first run only; restarts just flash GO)
  goTime: 0.6, // seconds the GO! stays on screen
};

type SoundFile = [file: string, volume: number]; // in public/sounds/trail
interface TrailSounds { soften?: number; /* Hz: everything sharper is rolled off, so no hiss or harsh snaps */ loop?: SoundFile; hits: { files: SoundFile[]; every: [number, number]; pitch: number }[]; land: SoundFile[] }
export const AUDIO = {
  master: 0.7, // overall volume at 100% on the settings slider (M mutes)
  defaultVolume: 0.5, // starting position of the ambience and effects sliders (0 … 1) until the player changes them
  fullSpeed: 40, // m/s where wind and hiss are at full volume
  wind: 0.35, // wind volume at full speed
  snowWind: 0.05, // background wind on snowy days (gusting)
  blizzardWind: 0.2, // and in a blizzard
  hiss: 0.22, // ski hiss volume when carving at speed
  land: 0.9, // landing thump volume at landFull
  landSnow: 0.32, // … and the snow crunching under it
  edge: 0.3, // the growl of the edges in a hard carve
  iceScrape: 0.085, // skis scraping over ice
  carveIn: 0.22, // the swish as you dig in a carve
  closeCall: 0.5, // whoosh of a tree you just missed
  life: { snow: 0.3, bell: 0.13, cheer: 0.3, roar: 0.42, whistle: 0.1, flutter: 0.14, deer: 0.3, hare: 0.22, pole: 0.22, confetti: 0.4 }, // trees shedding snow, cowbells and the crowd at the finish, marmots, birds, clipped poles, the confetti cannons
  tap: 0.09, // buttons
  // Opening a snow globe: the rush that builds up, a crack that lights a rarity, the heartbeat, the prize, the blow as it bursts.
  globe: { rise: 0.32, step: 0.24, heart: 0.42, win: 0.36, boom: 0.8 },
  landFull: 12, // landing impact (m/s) for a full thump
  crash: 1.1, // crash volume (the hit, then the flop into the snow)
  // Landing a jump boost. The user picked these sounds and their balance by ear (thud "quiet").
  boost: {
    level: 1.5, // the whole thing (was 2.4: players found it too loud and harsh, 2026-12-16)
    thud: 0.5, // the landing, next to …
    rocket: 0.75, // … the rocket (the harsh part, so it came down more than the thud)
    fastFrom: 28, // m/s (100 km/h): landing at this speed or more gets the bigger thud
    lengthSlow: 0.4, // seconds until it has trailed off, landing at `slow` …
    lengthFast: 0.85, // … and at `fast` (in between: in between)
    slow: 18, // m/s (65 km/h)
    fast: 36, // m/s (130 km/h)
    duck: 0.3, // how far wind and ski hiss drop for a moment so the hit stands out (1 = not at all)
  },
  // Yesterday's podium (files in public/sounds/podium): how loud each one is.
  podium: {
    claps: 1.1, // the crowd clapping (no voices in it), all the way through, at full level once the winner is up
    waiting: 0.4, // share of the clapping before that
    hush: 0.15, // share of the clapping and cheers left during the drum roll
    'cheer-third': 1.3,
    'cheer-second': 1.4,
    roar: 1.1, // the winner
    drumroll: 0.8,
    light: 0.3, // each starting light (made in code)
    slide: 0.35, // the big screen's line sliding over …
    'slide-gold': 0.5, // … and shooting across for the winner
    land: 1.1, // skis on the step
    'land-win': 0.7,
    fanfare: 0.45,
    cannons: 0.4,
    fireworks: 0.3,
  },
  // Special trails (files in public/sounds/trail). They follow your speed and stop in the air and on ice.
  trail: {
    level: 0.5, // all trail sounds together
    fadeIn: 0.08, // seconds
    fadeOut: 0.12,
    full: 32, // m/s at which they are at their loudest (and busiest)
    quiet: 0.3, // share of the volume left when you're slow
    landAfter: 0.35, // seconds off the snow before touching down sets off the landing sound
    preview: 1.6, // seconds you hear when you pick the trail in Customize
    // The user picked Storm's and Crystal's by ear. loop: the steady sound. hits: single sounds at uneven moments,
    // `every` = how many per second [slow, fast], one of the files at random, pitch up or down by up to `pitch` (0.1 = 10%).
    // land: touching down after a jump (one of them). Each file comes with its volume.
    kinds: {
      flame: { loop: ['fire-loop', 1], hits: [], land: [['fire-land', 1]] },
      storm: { // a soft snap now and then (loud here because soften takes most of it), distant thunder when you land. No steady crackle: it was plain static (a player, 2026-12-27)
        soften: 2200,
        hits: [{ files: [['storm-snap', 0.64]], every: [0.12, 0.3], pitch: 0.17 }],
        land: [['storm-land', 0.24]],
      },
      crystal: { // light glass taps over crunching snow; ice cracks when you land. Turned well down 2026-12-27
        soften: 2200,
        hits: [
          { files: [['crystal-tap-1', 0.124], ['crystal-tap-2', 0.136], ['crystal-tap-3', 0.144]], every: [0.4, 0.9], pitch: 0.13 },
          { files: [['crystal-crunch-1', 0.16], ['crystal-crunch-2', 0.1]], every: [0.5, 1.2], pitch: 0.14 },
        ],
        land: [['crystal-land-1', 0.2], ['crystal-land-2', 0.24]],
      },
    } as Record<string, TrailSounds>,
  },
  stormWind: 0.3, // wind while a Sunday gust has you
  rain: 0.05, // steady background on rainy days
  thunder: 0.7, // lightning strikes you
  crackle: 0.12, // … and the air crackling before it does
  gate: 0.12, // gate and split blip volume
  missed: 0.08, // missed gate buzz volume
  beep: 0.16, // countdown and finish beeps
};

/** Optional sign-in with an email (src/account.ts). */
export const ACCOUNT = {
  live: true, // offered on the live site; off = only in npm run dev, or with ?account in the address
  minAge: 13, // younger players can play but not give an email
  codeMinutes: 60, // how long a code works (keep the same as Supabase's "Email OTP expiration")
  // A clearer "save your progress" note on the finish screen for players with a lot to lose (no email saved yet):
  nudgeRuns: 15, // … once they've finished this many runs
  nudgeCoins: 300, // … or have this many coins
  nudgeEvery: 3, // days between notes
  nudgeTimes: 4, // notes at most, then only the small button
};

export const TOUCH = {
  padSize: 84, // size (px) of the on-screen ◀ ▶ / Tuck / Carve buttons with the Button size setting at 50
  padMin: 60, // … at 0
  padMax: 120, // … and at 100 (never bigger than fits the screen, see --p in style.css)
  padFill: 0.5, // how solid they are (0 = see-through, 1 = solid)
};

/** The crash, on screen only (how long you're out of control is CRASH.tumbleTime). Seconds from the hit. */
export const CRASH_LOOK = {
  dropMax: 0.5, // hit in the air: you fall to the snow in at most this long
  fallTime: 0.34, // tripping forward, until you're flat on the snow
  bellyHeight: 0.16, // m the hips are above the snow while lying on your belly (about half the body's thickness)
  bellyBack: 0.45, // m the hips end up behind where you stood (your legs fly out from under you)
  turnAside: 35, // degrees you turn while falling, so your head lands beside the tree and not in it
  legKick: 45, // degrees your legs whip up as you slam down
  fallHop: 0.35, // m you lift on the way down
  bounceTime: 0.22, // one little bounce after landing …
  bounceHop: 0.16, // … this high (m)
  squash: 0.22, // how much you squash when you hit the tree, and again on the snow (0 = none)
  upTime: 0.4, // springing back up, once you have control again
  upHop: 0.35, // m you hop while springing up
  stars: 4, // dizzy stars circling your head while you're down
  getUpSpray: 0.35, // snow shaken off when you get up (0 … 1)
};

export const SKIER_POSE = {
  scale: 1.0, // size of the skier model (1 = 1.74 m to the helmet top)
  slopeTilt: 1, // how much the skier tilts to lie along the slope (1 = skis flat on the snow, 0 = always upright)
  slopeSample: 0.6, // metres ahead/behind and to each side of the feet where the slope is measured
  slopeRate: 14, // how fast the tilt follows the slope (higher = snappier)
  poleShaftColor: 0xb8c4d2, // pole shaft colour (light silver: the dark one hid against the pants, so only the yellow ring showed)
  poleSplayYaw: 9, // degrees the poles swing outward (seen from above) when tucked, so they clear the body
  poleSplayRoll: 4, // degrees the poles tilt outward (seen from behind) when tucked
  poleTurnSplayYaw: 10, // extra outward swing of the pole on the outside of a tucked turn (left pole when turning right)
  poleTurnSplayRoll: 6, // extra outward tilt of that pole
  blendRate: 12, // how fast the body moves between poses (higher = snappier)
  steerLean: 0.8, // how far a plain turn leans towards the carve pose (holding carve = full carve; was 0.35)
  // In the air: untucked, the arms spread out for balance (air steering is wider when tucked, so this shows it);
  // tucked, the skier stays in the compact tuck instead of the open air pose.
  airArmsOut: 28, // degrees the arms swing up and out, untucked in the air
  airArmsForward: 20, // degrees they also swing forward
  airTuckKeep: 0.75, // how much of the tuck shows when tucked in the air (0 = the plain air pose, 1 = the full tuck)
  tuckTurnLean: 1.25, // how far a tucked turn goes into the Tuck_L/R pose (>1 exaggerates past the authored pose)
  turnLowSpeed: 0.5, // share of the turn lean you already get when slow (the rest builds up to VISUAL.leanFullSpeed)
  bankPlain: 10, // degrees the whole skier tilts into a plain turn at full lean
  bankTuck: 15, // degrees the whole skier tilts into a tucked turn
  bankCarve: 4, // degrees of extra tilt in a carve (the carve pose already leans a lot)
};

/** Small movements over the poses, so the skier is never a statue (render/skierView.ts; looks only). */
export const SKIER_LIFE = {
  land: 17, // how hard a long jump presses the knees down on landing
  landFrom: 0.22, // seconds in the air before a landing shows (mogul hops: a little)
  landFull: 1.3, // seconds in the air for the full squat
  landTucked: 0.42, // … and how much of it shows when landing in a tuck (already low)
  takeoff: 4.5, // the stretch as you leave the ground
  stretchMax: 0.2, // never stretches further than this
  spring: 10, // how fast the knees come back (higher = snappier)
  bounce: 0.75, // … and how little they bounce (1 = not at all)
  bankSpring: 12, // tilting into a turn: how fast …
  bankBounce: 0.8, // … and how little it swings past (1 = not at all)
  look: 26, // degrees the head turns into a turn
  glance: 28, // degrees it looks about, standing still
  breath: 0.28, // breaths per second, standing still
  breathArms: 2.5, // degrees the arms move with it
  push: 0.62, // seconds per push with the poles when you set off (one, smooth)
  pushReach: 34, // degrees the arms reach forward …
  pushBack: 40, // … and push through behind
  readyCrouch: 0.72, // the 3-2-1: how far down (1 = a full tuck)
  breathBob: 0.06, // how much the knees give with every breath (1 = a full tuck)
  pushHold: 0.6, // seconds before you fold into the tuck when you push off holding it
  turnArms: 8, // degrees the outside arm lifts and the inside one drops in a turn
  readyArms: 20, // degrees the arms come forward, poles ready to plant
  airCircle: 0.45, // slow sways per second of the arms in a jump
  airArms: 4, // degrees they go up and down
  airSteer: 9, // degrees they tip when you steer in the air
};

export const HUD = {
  dialMax: 300, // km/h at the end of the round speedometer (Settings: Dial)
  speedBarMax: 180, // km/h at the right end of the speedometer bar
  replayStep: 100, // km/h: a replay's speed bar ends at the next multiple of this above the run's top speed …
  replayMin: 200, // … and at least here
  accelSmoothing: 0.25, // seconds of smoothing on the acceleration readout (lower = twitchier)
};

/** The loading screen (its look is in index.html). */
export const LOADING = {
  minTime: 0.8, // seconds from opening the page: never shorter, or it's just a flash
  outTime: 0.85, // seconds the mountains take to slide away (matches #loader.out)
  maxWait: 8, // seconds: show the game anyway if a model or font still hasn't arrived
  challengeWait: 4, // seconds to wait for the friend's run when opened from a shared link
  slideAt: 0.2, // seconds into that when the menu starts sliding in
  coverTime: 0.32, // seconds it takes to cover the game before another page loads (matches #loader.in)
};

/** The game's version, shown in Settings, on the patch notes and sent with feedback. A batch with patch
 * notes bumps the middle number (1.2, 1.3 …); a quiet fix in between the last (1.1.1); 2.0 for something
 * that changes the game. Everything up to 2026-12-21 was 1.0 (user, 2026-12-21). */
export const VERSION = '1.5.5';

/** Emotes: what your skier does after your run and on the podium (render/emotes.ts). */
export const EMOTE = {
  // Coins to buy each one, once (0: everyone has it). After changing: npm run shop:sql, then npm run db.
  prices: { hop: 0, wave: 300, 'fist-pump': 300, bow: 600, hype: 600, flex: 1000, 'air-guitar': 1000, backflip: 1500,
    'six-seven': 1000, robot: 1000, 'giddy-up': 1000 } as Record<string, number>,
  smooth: 30, // seconds an emote on the finish screen is drawn at the full frame rate (then calmFps, to save batteries)
  stand: 0.825, // metres: how high the hips are, standing tall (skiing: 0.79)
  turn: 0.55, // seconds the skier takes to hop round to the camera first …
  turnHop: 0.16, // … this high (metres)
  rest: 2.4, // seconds of standing before it starts over
  finishWait: 0.25, // seconds you've stood still after the finish before it starts
  podiumWait: 0.25, // … and after landing on the podium
  blend: 9, // how fast the skier goes from skiing into it (per second)
  plant: 0.45, // seconds to stick the poles in the snow
  poles: [0.56, 0.92, 0.02] as [number, number, number], // where the hands leave them: to the side, up, ahead (metres)
  poleLean: 0.1, // radians they lean outwards
};

/** The fans at the podium (render/crowd3d.ts). */
export const CROWD = {
  hop: 0.32, // metres they jump at their wildest
  flags: 0.09, // share of them with a flag
  jackets: [0xe5484d, 0xffc21a, 0x18b25e, 0x1e8fff, 0x7b4fe0, 0xff6fb5, 0xff8a1f, 0x14b8c4, 0xf4f7fb, 0x2b3a67],
  hats: [0xe5484d, 0xffc21a, 0xf4f7fb, 0x1f5bff, 0x7b4fe0, 0x18b25e, 0xff6fb5],
  skin: [0xffd9b8, 0xf2be95, 0xd79a6b, 0xa86e45, 0x7a4a2c],
  flagColours: [0xffc21a, 0xffffff, 0xe5484d, 0x3d8bff],
};

/** … and the ones in other players' outfits (render/fans3d.ts). */
export const FANS = {
  cell: [128, 208] as [number, number], // pixels of each picture of a fan
  height: 2.7, // metres it covers, up to a raised hand
  hop: 0.3, // metres they jump at their wildest
  pause: 110, // ms between one outfit and the next being photographed, so the show stays smooth
  portrait: [440, 520] as [number, number], // pixels: the top three's pictures on the big screen
  portraitAt: 1.42, // metres up that they're centred on
};

/** The big screen behind the podium (render/bigScreen.ts). */
export const SCREEN = {
  pixels: 1400, // across
  lean: 0.95, // how slanted the line across it is: 1 = 45°, 0 = upright
  line: 0.011, // how thick the line is, as a share of the width
  slide: [0.95, 0.6] as [number, number], // seconds the line takes to slide over … and to shoot across for the winner
  settle: 1.9, // seconds until everything on it has stopped moving
  fps: [60, 30] as [number, number], // how often it's redrawn while something moves: normally, and on lowered graphics
};

/** The podium ceremony that opens the game once a day (src/podium.ts, render/podium3d.ts). Lists are 1st, 2nd, 3rd. */
export const PODIUM = {
  sky: ['#070b30', '#1b2a78', '#4a5cc4'] as [string, string, string], // night, top to bottom
  light: [1.25, 1.75] as [number, number], // all round, and the stage lights from the front
  stage: 2.4, // metres the stage stands above the crowd
  stageWide: 14.5, // metres
  wall: [11.4, 6] as [number, number], // metres: the big screen behind them, width and height
  snow: 105, // metres round the stage that are level snow; the mountain's own peaks start past that
  trees: [6, 95] as [number, number], // its trees behind the stage: from this far back to this far out (metres)
  pit: [9, 21] as [number, number], // fans in front of the stage: rows, and how many in each
  pitTall: [14, 11] as [number, number], // … on an upright phone, which sees fewer across and more of them deep
  bank: [5, 9] as [number, number], // … and on each side
  bankAt: -1.6, // metres: how far forward the middle of the side banks is
  ground: 0xc4d2ff, // the snow round the stage, by night
  fireworks: 7, // bursts, over and over once the winner is out
  steps: [1.2, 0.82, 0.5], // metres: how tall each step is
  stepWidth: 1.42, // metres
  stepDepth: 1.5,
  colours: [0xffc21a, 0xb9c6d8, 0xd9894f], // gold, silver, bronze
  dark: [0xe09a00, 0x8d9db5, 0xb0642f], // the band round the bottom of each step
  base: 0x1f5bff,
  arrive: [7.2, 3.5, 0.7], // seconds in: 3rd jumps on first, then 2nd, then (after the drum roll) the winner
  jump: [0.85, 0.55, 0.55], // seconds the jump onto the step takes
  jumpHeight: [2.1, 0.9, 0.9], // metres above the step at the top of it
  drum: 5.1, // seconds in: the picture darkens, the spotlights come on and the drum roll starts, until the winner jumps
  camMove: [1.1, 0.9], // seconds the camera takes to swing to the next step … and to pull out to all three at the end
  hold: 1.2, // seconds it stays on the winner before pulling out
  close: [2.9, 4.6], // metres of width and height in the picture in the close-ups
  closeUp: 1.3, // metres above the step the close-ups look at
  drumPush: 0.8, // during the drum roll the camera creeps in to this much of the distance
  shake: 0.16, // metres the camera shakes when the winner lands
  cheerEvery: 1.5, // seconds between the winner's hops
  cheerHeight: 0.24, // metres
  fov: 34, // camera
  room: 5.6, // metres of width always in the picture
  tall: 8.6, // … and of height
  camUp: 2.5, // metres the camera is above the stage
  lookAt: 2.2, // … and the point it looks at
  confetti: 320, // pieces
  waitFor: 4500, // ms the loading screen waits for it at most (too slow: it plays the next time you're back on the menu)
};

export const UI = {
  calmFps: 30, // frame rate on screens where nothing moves fast (menu, finish, boards); skiing and replays get every frame
  livelyFps: 72, // … but on the menu, Customize and profile while you wear something that moves by itself (fire, cloaks, tails): 60 on most screens
  dayOne: '2026-12-07', // the first day: the leaderboard flips back no further than this
  pastFreeDays: 7, // past mountains anyone can ski (runs post as after-hours runs); older ones are for supporters (same as free_past_days() in schema.sql)
  timeDecimals: 3, // decimals on every time shown, the running clock too (user: always 3, never switch). 3 since 2026-12-21: two #1s both showed 25.65
  boardPage: 100, // leaderboard rows loaded at a time; scrolling to the bottom loads the next page (server max 200)
  recordsTop: 25, // places on an all-time record's board (records in supabase/schema.sql)
  // Difficulty badge: one level per pip. Mon–Sat: the day's difficulty (0…1) split into the first 5;
  // Sunday is always the 6th, CHAOS. Colour per level, green (easy) to red (expert), chaos purple.
  slideOutTime: 0.34, // seconds an old screen gets to slide out (matches slide-away in style.css)
  difficultyLabels: ['EASY', 'MEDIUM', 'TRICKY', 'HARD', 'EXPERT', 'CHAOS'],
  difficultyColours: ['#1fae55', '#7cbf2a', '#e2a400', '#f2760a', '#e2332b', '#9b2fd0'],
  splitToastTime: 2.5, // seconds the split pop-up stays
  popupTime: 1.4, // seconds the jump boost / shortcut pop-up stays
};

// Customize screen and cosmetics (looks only: never touch the simulation).
/** Cases: the only way to get skins (coins only, never real money). Every item except the starter
 * outfit is in the pool. Colours are always free. After changing these, run npm run shop:sql and
 * paste supabase/shop.sql into Supabase so the server rolls the same way. */
export const CASES = {
  price: 150, // coins per case
  odds: { common: 60, rare: 30, epic: 9, legendary: 1 }, // relative weights (a rarity with no items yet is skipped)
  refund: { common: 30, rare: 60, epic: 120, legendary: 300 }, // coins back for a duplicate
  finishChance: 0.1, // chance that a globe's item comes in a special finish (Gold, Chrome, Midnight, Frost, Neon; equally likely)
  epicPrice: 1500, // coins for an Epic globe: always epic or legendary (by their odds above), nothing you have already until you own every one of that rarity
  // Opening one: it shakes, cracks three times or more, goes dead still, bursts. Every crack can light it up a rarity
  // (white, blue, purple, gold), and the light only ever shows what you really got.
  shakeTime: 1050, // ms it shakes before it first cracks
  crackWait: [0, 620, 700, 1150], // ms before the 1st … 4th crack (the 4th is only there for a legendary: just when it seemed done)
  finishWait: 800, // ms before the extra crack that lights up a special finish
  settle: 380, // ms from the last crack to the silence
  hush: [320, 480, 760, 1150], // ms of silence before it bursts: common, rare, epic, legendary
  // Skipping: a common bursts at once, anything better keeps a short build-up (a special finish counts as epic).
  skipCrack: 230, // ms between the cracks still to come
  skipSettle: 160, // ms from the last one to the silence
  skipHush: [0, 380, 600, 900], // ms of silence: common, rare, epic, legendary
};

/** The 3D prize out of a snow globe (src/render/prize3d.ts). */
export const PRIZE_VIEW = {
  idleSpin: 0.6, // how fast it turns by itself (radians/s)
  popSpin: 11, // how fast it's spinning as it bursts out, before it settles
  settle: 2.2, // how quickly a spin dies down to the idle turn (higher = sooner)
  dragSpeed: 0.011, // radians it turns per pixel dragged
  maxSpin: 14, // fastest you can fling it (radians/s)
  maxTilt: 1.25, // farthest it tips up or down (radians)
  room: 1.04, // space round it (1 = touches the edge of its area when turned its widest way)
  outline: 0.017, // outline thickness, as a share of the item's size
  trackGap: 0.075, // trails: how far each groove is from the middle
  trackWidth: 0.045, // trails: half the width of a groove
};

export const COSMETICS = {
  previewFill: 0.78, // how much of the preview area's height the skier fills (camera distance follows)
  previewSkierHeight: 1.9, // height (m) framed as "the skier", incl. skis and poles
  previewHeight: 1.6, // camera height above the snow (m)
  previewLookHeight: 0.9, // point on the skier the camera looks at (m above the snow)
  previewFov: 34, // field of view on the Customize screen (degrees)
  previewStartAngle: 0.55, // starting angle round the skier (radians; 0 = looking at the skier's face)
  dragSpeed: 0.012, // radians the preview turns per pixel dragged
  trailTint: 0.8, // strength of coloured trails (0 = plain grooves, 1 = full colour)
  rainbowLength: 9, // metres for one full cycle of the Rainbow trail
  stripeLength: 1.5, // metres per stripe on the Candy trail
  fadeLength: 14, // metres for one colour-to-white-and-back cycle of the Pulse trail
  duotoneLength: 3, // metres per shade on the Duotone trail
  morse: [2.6, 0.8, 0.8, 1], // Morse trail: metres of dash, gap, dot, gap
  wakeLength: 6, // metres the Wake trail takes to build to full colour before it snaps back
  toonLength: 2, // metres per shade on the Toon steps trail (light, full, dark)
  ombreLength: 16, // metres for one light-to-dark-and-back cycle of the Ombre trail
  sunsetLength: 15, // metres for one orange-pink-violet cycle of the Sunset trail
  finishGlint: [4, 0.9], // a trail with a finish (Gold, Chrome …): metres from one glint to the next, length of a glint
  blazeLength: 5, // metres before the Blaze trail's flicker pattern repeats
  frostLength: 12, // metres for one icy-light-to-deep cycle of the Frostbreath trail
};

/** Streak rewards: what finishing a run N days in a row gives (the server pays, scripts/shop-sql.ts sends it
 * this list). Each gift is given once per player; on top, every `globeEvery`th day of any streak is a free
 * globe. Skins here are never in snow globes. */
export interface StreakGift { day: number; item?: string; globes: number }
export const STREAK: { gifts: StreakGift[]; globeEvery: number } = {
  gifts: [
    { day: 3, globes: 1 },
    { day: 7, item: 'helmet.yeti', globes: 0 },
    { day: 10, item: 'jacket.yeti', globes: 0 },
    { day: 14, item: 'trail.aurora', globes: 0 },
  ],
  globeEvery: 7,
};

/** The streak popup, in milliseconds. */
export const STREAK_FX = {
  after: 1300, // after the result (the coins fly first)
  tickAt: 450, // the number goes up
  giftAt: 1150, // the rewards pop in
  grace: 600, // keys and taps don't close it yet (you may still be steering)
};

/** "See yourself in the daily recap": links to our accounts, bottom left of the menu on wide screens.
 * live: show it on the live site (it always shows in npm run dev). Turn on once the daily recap videos are going out. */
export const SOCIALS = {
  live: true,
  tiktok: 'https://www.tiktok.com/@schussle',
  instagram: 'https://www.instagram.com/PlaySchussle/',
  youtube: 'https://www.youtube.com/@PlaySchussle/shorts',
  discord: 'https://discord.gg/vbRJMWN5aD', // never expires (made 2026-12-26); also in Settings and the 1.3 patch notes
};

/** The supporter pack (looks only, never coins, globes or speed). live: show it in the game.
 * Add ?supporter to the address of the local version to see and wear it, or ?supporter=buy to
 * see it as someone who hasn't bought it. Price and items go to the server with npm run shop:sql. */
export const SUPPORTER = {
  live: true,
  price: 499, // in cents
  currency: 'usd',
  items: ['helmet.phoenix', 'jacket.phoenix', 'skis.phoenix', 'trail.blaze'],
};

/**
 * The Phoenix jacket's wings (src/render/flameRig.ts). A pose, in degrees: up / fore = where the upper
 * arm / forearm points (0 = straight out, 90 = up), fan 0 … 1 = feathers spread … closed, dir = where
 * closed feathers point (−90 = down your back), spread = how far apart closed feathers stay,
 * back = swept back, lift = held off your back.
 */
export const WINGS = {
  stand: { up: 56, fore: 6, fan: 0.3, dir: -62, spread: 8, back: 22, lift: 0 },
  ski: { up: 46, fore: -38, fan: 0.72, dir: -74, spread: 6, back: 34, lift: 8 },
  tuck: { up: -58, fore: -86, fan: 1, dir: -91, spread: 1.2, back: 4, lift: 7 }, // slicked back along you
  brake: { up: 58, fore: 24, fan: 0, dir: -70, spread: 8, back: -4, lift: -8 }, // thrown open as air brakes
  air: { up: 30, fore: 14, fan: 0, dir: -70, spread: 8, back: 8, lift: 4 }, // the middle of a stroke
  crash: { up: -8, fore: -24, fan: 0.15, dir: -70, spread: 9, back: 12, lift: 0 },
  flapUp: 40, // how far a stroke goes each way
  flapRate: 2.3, // strokes per second in the air
  landFlare: 0.45, // seconds they stay thrown open after a landing
  turnOpen: 14, // how much the outside wing opens in a turn
  snap: 17, // how quickly they change pose (higher = snappier)
  drag: 0.045, // how much the feathers bend against a stroke
  shiver: 2.6, // how much the feathers shiver in the wind
  maxSparks: 90, // sparks off the wing tips: most at once, and how many a second …
  sparksAir: 55,
  sparksTuck: 34,
  sparksStanding: 3,
};

/**
 * The Kraken set's tentacles (src/render/flameRig.ts). A pose, in degrees: open = how far they reach out from
 * the body (0 = straight back, 90 = straight out), curl = how much further each joint bends, wave = how
 * much they writhe, rate = how fast (radians/s), close 0 … 1 = drawn together.
 */
export const TENTACLES = {
  stand: { open: 48, curl: 15, wave: 20, rate: 1.9, close: 0 },
  ski: { open: 56, curl: 6, wave: 20, rate: 5, close: 0 },
  tuck: { open: 7, curl: 0, wave: 5, rate: 8, close: 0.45 }, // slicked back: straight behind, close together, only the tips stirring
  brake: { open: 74, curl: 15, wave: 12, rate: 8, close: 0 }, // thrown open
  air: { open: 60, curl: 5, wave: 9, rate: 6, close: 0 }, // the middle of a stroke
  crash: { open: 80, curl: 20, wave: 38, rate: 13, close: 0 },
  swim: 42, // how far a stroke in the air goes each way
  swimRate: 1.7, // strokes per second
  landFlare: 0.5, // seconds they stay thrown open after a landing
  turnOpen: 24, // how much the outer ones reach out in a turn
  sway: 15, // how far they're swung aside by a turn
  rise: 3, // how much going up or down in the air bends them
  snap: 15, // how quickly they change pose (higher = snappier)
};

/** The Dragon's tail (src/render/flameRig.ts): it has muscles, on top of its weight. Degrees are per joint (it has 6),
 * and grow towards the tip. wave: side to side; lift: up, away from the body; rate: radians/s. */
export const TAIL = {
  stand: { wave: 13, lift: 3, rate: 2.2 }, // a lazy swish
  ski: { wave: 11, lift: 4, rate: 5 },
  tuck: { wave: 2.5, lift: -11, rate: 5 }, // streaming straight, the tip stirring
  brake: { wave: 10, lift: 8, rate: 7 }, // up and lashing
  air: { wave: 8, lift: 9, rate: 8 },
  crash: { wave: 22, lift: 12, rate: 13 },
  turn: 13, // it swings to the outside of a turn, to balance
  climb: 1.6, // in the air: down as you rise, up as you drop (per m/s)
  slap: 16, // a landing: thrown up, then it settles …
  slapTime: 0.6, // … in this many seconds
  lag: 0.85, // how much later each joint moves than the one before (higher = snakier)
  flickEvery: 4.5, // standing: seconds between flicks of the tip
  flick: 32,
};

/** The Grim set (src/render/flameRig.ts): ghosts that circle you, and smoke off the cloak. */
export const GRIM = {
  souls: 2, // ghosts round you; in a live match one for everyone who's out instead (at most 7)
  radius: 0.68, // metres from your middle
  tuckRadius: 0.5, // … in a tuck
  rate: 1.5, // radians/s they circle …
  rateSpeed: 1.1, // … and this much more at full speed
  bob: 0.13, // metres up and down
  height: 0.12, // metres above your middle
  smoke: 24, // puffs per second off the hem at full speed
  smokeStanding: 7, // … and standing still
  smokeLife: 0.6, // seconds
  smokeSize: 0.16, // metres, at its biggest
  smokeDrag: 0.72, // how much of your speed a puff keeps (0 = hangs where it came off)
  smokeColours: [0x14151d, 0x2a2d3d, 0x6fe02c], // dark, lighter, ember
  smokeOpacity: 0.85,
  emberShare: 0.16, // how many are embers
  maxSmoke: 60,
};

/** Capes, coat tails, hair, plumes and other loose things on the skier (src/render/flameRig.ts). How stiff
 * or heavy each one is is set where it's modelled (art/skins_new/build_skins.py). */
/** The Dynamo set's and the Astronaut's thrusters (render/flameRig.ts): length and width of the flames, 1 = as modelled. */
export const JETS = {
  idle: 0.4, // length standing still
  cruise: 1.2, // … at cruiseSpeed
  cruiseSpeed: 20, // m/s
  top: 2.6, // … at topSpeed
  topSpeed: 38, // m/s
  tuck: 0.25, // … and this much more in a tuck
  tuckDown: 0.75, tuckApart: 0.45, // how far the backpack's turn down and apart in a tuck, so they show from behind
  burst: 2.4, // extra length at the moment a full jump boost lands (a small boost: half of it)
  burstWide: 0.9, // … and extra width
  burstTime: 1.1, // seconds until the burst has died down
  width: 0.27, // … and width, as a share of the modelled length
  colours: [0xfffbe0, 0xffd22e, 0xff8a1c, 0xe8431a], // from the white-hot heart to the edge
  flicker: 0.12, // how much the length flutters
  sparks: 46, // sparks a burst throws out
};
export const CLOTH = {
  gravity: 11, // m/s²
  wind: 0.75, // how hard the wind of your own speed pulls (m/s² per m/s)
  tuckWind: 1.7, // … times this in a tuck: everything streams out straight behind
  topWind: 20, // m/s: faster than this pulls no harder
  ripple: 0.3, // how much it flutters in that wind
  breeze: 4, // m/s of wind when you stand still
  weave: 4, // how strongly a piece of cloth holds together (passes)
  inertia: 0.55, // how much it's thrown about when you take off, land, turn or stop
};

/** The trail effects (looks only): what appears in the air and on the snow right behind you. */
export const TRAIL_FX = {
  maxBits: 280, // most shapes alive at once
  // perMetre: how many appear per metre skied, life: seconds, size: radius or half-width (m; upright ones
  // are three times as tall), length: metres behind the skier where it has faded out
  kinds: {
    glitter: { perMetre: 4, life: 0.8, size: 0.07, length: 11 },
    mist: { perMetre: 2.5, life: 0.8, size: 0.07, length: 11 },
    flame: { perMetre: 7, life: 0.5, size: 0.17, length: 11 },
    crystal: { perMetre: 2.8, life: 0.9, size: 0.105, length: 11 },
    storm: { perMetre: 0, life: 0.17, size: 0.175, length: 10 }, // strikes by time: stormRate
    bloom: { perMetre: 2.6, life: 1.6, size: 0.17, length: 16 },
    bubble: { perMetre: 4.5, life: 1.1, size: 0.13, length: 14 },
    confetti: { perMetre: 8, life: 1.1, size: 0.075, length: 14 },
    aurora: { perMetre: 1.6, life: 1.1, size: 0.06, length: 20 }, // the stars in it
    star: { perMetre: 3.4, life: 1.2, size: 0.11, length: 15 },
    ink: { perMetre: 5, life: 1.0, size: 0.075, length: 14 },
    smoke: { perMetre: 2.2, life: 0.9, size: 0.27, length: 11 },
  },
  smokeColours: [0x14151d, 0x20222f, 0x33364a, 0x6fe02c], // three shades of smoke, and its embers
  smokeEmbers: 0.14, // how many are embers
  smokePuff: 0.5, // how solid a puff is (0 … 1); they overlap
  smokeGlow: 0.3, // how long the fire shows in a puff (share of its life)
  smokeOpacity: 0.34, // the low bank of smoke they roll out of
  smokeWidth: 0.7, // metres
  smokeHeight: 0.13, // metres above the snow
  spread: 0.32, // metres each side of the trail's centre that loose things appear in
  mistColour: 0xcff6ff,
  mistTint: 0.55, // how much of your trail colour is in the mist (0 … 1)
  mistOpacity: 0.8, // at its thickest
  mistWidth: 1.0, // metres
  mistHeight: 0.2, // metres above the snow
  mistPoints: 32, // points along the trail behind you (more = smoother curves)
  auroraHeight: 1.25, // metres the curtains stand above the snow
  auroraLean: 0.75, // metres they fan outwards at the top, so you see them from behind
  auroraOpacity: 1,
  auroraColours: [0x00e08a, 0x0a9dff, 0x9b2bff], // from the snow up
  flameRise: 0.35, // m/s a flame climbs
  emberShare: 0.28, // how many flames are sparks that fly up instead
  emberRise: 1.5, // m/s
  emberLife: 0.75, // seconds
  stormRate: 75, // lightning strikes per second along the trail
  bubbleRise: 0.75, // m/s
  confettiUp: 3.4, // m/s the paper is thrown up
  confettiFall: 6.5, // m/s² it falls back with
};

/** The music (src/music.ts writes a new tune for every mountain; this is how it's played). */
export const MUSIC = {
  defaultVolume: 0.5, // starting position of the Music slider (0 … 1)
  level: 0.62, // all of it at 100%, next to the other sounds
  bpm: [122, 132] as [number, number], // speed of the race music: slowest and fastest day (beats per minute)
  menuBpm: 78, // … and of the menu's
  swing: 0.06, // how late every second 16th comes (0 = straight)
  rate: 32000, // samples per second it's made in (lower = quicker to make, duller)
  fullSpeed: 47.2, // m/s (170 km/h): the speed the shares below are of
  // When each part joins in: [starts at, fully in] as a share of fullSpeed. In km/h: bass 20-40, arp 45-70,
  // kick 75-95, drums 100-120, lead (the melody) 130-155. Half of all skiing is above 117 km/h.
  layers: { pad: [0, 0], bass: [0.12, 0.235], arp: [0.265, 0.41], kick: [0.44, 0.56], drums: [0.59, 0.705], lead: [0.765, 0.91] } as Record<'pad' | 'bass' | 'arp' | 'kick' | 'drums' | 'lead', [number, number]>,
  // How loud each part is.
  mix: { pad: 0.5, bass: 0.62, arp: 0.6, kick: 0.72, drums: 0.62, lead: 0.62, 'm-pad': 1.15, 'm-keys': 1.4 } as Record<string, number>,
  rise: 1.2, // seconds to build up when you get faster …
  fall: 2.5, // … and to calm down when you slow: a turn must not lose the drums
  rest: 1.0, // … and after a restart
  airAfter: 0.4, // seconds in the air before the drums and bass drop out (mogul hops don't)
  open: 16000, // Hz: the filter over it all when nothing's up …
  airFilter: 1500, // … in a big jump …
  shut: 420, // … and lying in the snow
  sceneFade: 0.5, // seconds to fade from the menu's music to the race's
};
