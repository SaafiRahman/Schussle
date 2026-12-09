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
  tuckSteerMul: 0.3, // tuck multiplies turn rate by this
  turnRateSlow: 4.0, // turn rate (rad/s) at standstill: sharp turns when slow
  turnRateFast: 2.75, // turn rate (rad/s) at turnSpeedRef and above: wider turns when fast
  turnSpeedRef: 26, // speed (m/s) at which turn rate reaches turnRateFast
  steerRise: 9, // how fast steering ramps up to full lock (per second; 9 ≈ 0.11 s)
  steerReturn: 14, // how fast steering recentres when released (per second)
  gripAccel: 60, // m/s² of sideways grip; turns needing more than this skid
  gripEfficiency: 0.985, // fraction of speed kept when grip redirects sideways motion forward
  skidBrake: 18, // m/s² at which sliding sideways bleeds off (lost, not redirected)
  skidDrag: 0.5, // extra forward decel per m/s of sideways slide while skidding
  skidThreshold: 1.0, // sideways slide (m/s) above which we count it as a skid (HUD, spray later)
  carveTurnMul: 1.7, // carve/brake multiplies turn rate by this (tight turn → skid)
  carveBrake: 6, // m/s² of extra braking while carving
  carveGripMul: 0.8, // carve multiplies grip by this, so carving slides more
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
  treeDensity: 1 / 70, // trees per m² off-piste (render only for now)
  poleSpacing: 20, // metres between course-edge poles
};
