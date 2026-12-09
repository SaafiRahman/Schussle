// All tunable numbers for Skidle. Units: metres, seconds, radians unless noted.
// Tuning history lives in vault/Tuning.md.

export const SIM = {
  tickRate: 60, // simulation ticks per second (fixed; changing it changes every replay)
};

export const TERRAIN = {
  seed: 20261208, // terrain noise seed (Milestone 2 will derive this from the date)
  courseLength: 800, // metres from start line to finish line, downhill
  startZ: 0, // z of the start line (downhill is +z)
  halfWidth: 40, // half-width of the skiable corridor before the side walls rise
  grade: 0.3, // base slope: metres of drop per metre downhill (0.3 ≈ 17°)
  noiseLarge: 4.0, // height (m) of big rolling bumps
  noiseLargeCell: 110, // size (m) of big bumps
  noiseSmall: 1.2, // height (m) of small bumps
  noiseSmallCell: 28, // size (m) of small bumps
  wallSteepness: 0.04, // how fast the side walls rise outside the corridor (height = k × distance²)
  hardLimit: 75, // |x| beyond which the skier is stopped like hitting a fence
};

export const SKI = {
  downhillAccel: 15, // m/s² of push when pointing straight down the base-grade slope
  snowFriction: 0.4, // m/s² constant friction from the snow
  drag: 0.02, // air drag coefficient (decel = drag × speed²); sets normal top speed ≈ 27 m/s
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

export const CAMERA = {
  distMin: 6.5, // distance behind the skier at standstill
  distMax: 9.5, // distance behind at speedForMax
  heightMin: 3.0, // height above the skier at standstill
  heightMax: 3.8, // height above at speedForMax
  fovMin: 62, // vertical field of view (degrees) at standstill
  fovMax: 84, // field of view at speedForMax
  speedForMax: 32, // speed (m/s) where the camera reaches its max pull-back and FOV
  posLag: 0.12, // camera position lag (seconds to close ~63% of the gap)
  dirLag: 0.18, // how slowly the camera swings round behind a turn (seconds)
  fovLag: 0.35, // how slowly the FOV follows speed (seconds)
  lookAhead: 6, // metres ahead of the skier the camera looks at
  lookHeight: 0.8, // height above the skier the camera looks at
};

export const VISUAL = {
  maxLean: 0.55, // radians the skier leans into a full-lock turn at speed
  leanFullSpeed: 26, // speed (m/s) at which the lean reaches maxLean
  treeDensity: 1 / 70, // trees per m² off-piste (render only for now)
  poleSpacing: 20, // metres between course-edge poles
};

export const HUD = {
  speedBarMax: 150, // km/h at the right end of the speedometer bar
  accelSmoothing: 0.25, // seconds of smoothing on the acceleration readout (lower = twitchier)
};
