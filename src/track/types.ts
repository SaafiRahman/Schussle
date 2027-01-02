// The daily track file (public/tracks/YYYY-MM-DD.json). Written by the generator,
// read by the game, the sim and (later) the replay renderer. Coordinates: x across,
// z downhill (metres), y up.
//
// Format 2 (generatorVersion ≥ 7): the route is a 2D polyline sampled by arc length, so it
// can wind across the slope (hairpins, S-curves). Gates, splits, start and finish are
// oriented lines judged by crossing them in the direction of travel.
// Directions: (dx, dz) is a unit vector along the direction of travel. The "across" unit
// vector is (dz, -dx); a positive across offset is the +x side when heading straight down.

export type SnowKind = 'groomed' | 'corduroy' | 'powder' | 'ice';
export type Twist = 'none' | 'fog' | 'night'; // old single twist (generator ≤ 11); see Weather

// The day's weather (generator 12+). Snowfall and fog change what you can see; snowy days also
// get powder patches on the piste (`Track.powder`). They never change handling. The Sunday storms
// (generator 18) do, but only where the track file says so: `Track.wind` and `Track.lightning`.
export type Snowfall = 'none' | 'snow' | 'blizzard';
export interface Weather {
  snowfall: Snowfall;
  fog: boolean;
  night: boolean;
  rain?: boolean; // generator 18+ (Sunday storms), looks only
  thunder?: boolean; // lightning strikes whoever stays in the air too long (Track.lightning)
  wind?: boolean; // gusts across the piste (Track.wind)
  sky?: SkyId; // the light on a clear day (generator 18+); missing = the usual blue
}
/** Light on clear days (LOOK.skies). */
export type SkyId = 'blue' | 'dawn' | 'golden' | 'dusk';

/** Wind between arc positions s0 and s1, across the piste or along it: always the same way and strength, so it can be learnt. */
export interface WindZone {
  s0: number;
  s1: number;
  dir: 1 | -1 | 0; // which side it blows you towards (sign of the across offset); 0 = along the course
  speed: number; // m/s it carries you sideways on the snow (more in the air, less in a tuck: STORM in config.ts)
  along?: number; // wind along the course (dir 0): m/s² it speeds you up (+, from behind) or slows you down (−, in your face)
}

export interface PowderPatch {
  s0: number;
  s1: number;
  side: 1 | -1; // which side of the piste (sign of the across offset)
  from: number; // e.g. 0.3 = powder from 30% of the half width out; -0.2 = just past the centre
}
export type ShortcutKind = 'trees' | 'gully' | 'cliff' | 'fork'; // fork (generator 16): a second real way round a rock outcrop
export type CornerKind = 'straight' | 'sweeper' | 'scurve' | 'hairpin' | 'switchbacks' | 'tightener' | 'wiggle' | 'berm' | 'fork';
/** The day's character (generator 16+): sets the corner mix, steepness, width, zones and features. */
export type ThemeId = 'classic' | 'speed' | 'switchbacks' | 'giantslalom' | 'technical' | 'freeride' | 'forest' | 'bobsled' | 'redwood' | 'halfpipe' | 'terraces' | 'chaos'; // from halfpipe on: generator 18

/**
 * Steepness along the mountain (generator 16+): the grade (drop per metre) at knots every `step`
 * metres of z, from z0. Heights are the integral of the grade (linear between knots), so there
 * are no kinks. Before z0 / after the last knot the end grades carry on. Missing: `terrain.grade` everywhere.
 */
export interface GradeProfile {
  z0: number;
  step: number;
  grade: number[];
}

/** Shapes laid on the piste along the route (generator 16+). */
export type Feature =
  | { kind: 'rollers'; s0: number; s1: number; height: number; wave: number } // a row of humps straight down the piste
  | { kind: 'berm'; s0: number; s1: number; outside: 1 | -1; tilt: number }; // a banked corner: the outside (sign of the across offset) is raised by tilt × offset

/** Things to look at (no gameplay, except what the generator also put in `obstacles`). */
export type SetPiece =
  | { kind: 'lift'; towers: { x: number; z: number }[] } // a chairlift: towers in order down the hill
  | { kind: 'forkSign'; x: number; z: number; dx: number; dz: number }; // a signpost where the course splits
/** Terrain types for stretches of the course (everything else is the normal groomed piste). */
export type ZoneKind = 'forest' | 'moguls' | 'bowl' | 'chute' | 'ridge' | 'grove' | 'pipe'; // grove: generator 17, pipe: 18

/** A path sampled every `step` metres of arc length: point i is (x[i], z[i]) at s = i × step. */
export interface Polyline {
  step: number;
  x: number[];
  z: number[];
}

/** A line across the course, crossed in the direction of travel (dx, dz). */
export interface Line {
  x: number; // centre
  z: number;
  dx: number; // direction of travel (unit)
  dz: number;
  half: number; // half-length of the line (m): crossing further out doesn't count
}

export interface TerrainParams {
  seed: number;
  grade: number; // base drop per metre downhill
  pisteHalfWidth: number; // groomed corridor half-width around the route
  bank: number; // metres beyond the piste over which the benched corridor blends into the mountain
  pisteNoise: number; // bump height along the corridor
  offPisteNoise: number; // bump height off-piste
  noiseCell: number; // bump size (m)
  detailNoise: number; // small bump height everywhere
  detailCell: number;
  valleyCurve: number; // off-piste rises by k × distance² beyond the piste edge
  valleyHalfWidth: number; // distance from the route where steep valley walls start
  wallSteepness: number;
  shoulder: number; // off-piste width before a cliff edge (m)
  dropDepth: number; // how far the ground falls past the edge (m)
  mogulHeight: number; // bump height in mogul fields (m)
  mogulSpacing: number; // distance between moguls (m)
  mogulShape?: 'bumps'; // 'bumps' (generator 10+): separate bumps with flat lanes between. Missing = old egg-crate (bumps and dips everywhere)
  ridgeShoulder: number; // off-piste width before the edge on a ridge (m)
  chuteWall: number; // extra wall rise per metre beyond the piste in a chute
  pipeHeight?: number; // how high a halfpipe's walls are at the edge of the piste (m, generator 18+)
  // Past the lip the snow falls away again, over these metres (from, to): a hidden line can lie behind the wall
  // (scripts/secret.ts). Missing = it stays as high as the lip.
  pipeBack?: [number, number];
}

/** A stretch of the route with its own terrain type and piste half-width. */
export interface TerrainZone {
  s0: number;
  s1: number;
  kind: ZoneKind;
  halfWidth: number;
}

/** Which kind of mountainside is on each side of the course between arc positions s0 and s1. */
export interface EdgeSection {
  s0: number;
  s1: number;
  left: 'wall' | 'drop'; // left = negative across side
  right: 'wall' | 'drop';
}

/** One piece of the route, for reference and later terrain types. */
export interface Section {
  s0: number;
  s1: number;
  kind: CornerKind;
}

export interface Gate {
  x: number; // centre between the two poles
  z: number;
  dx: number; // direction of travel through the gate (unit)
  dz: number;
  s: number; // arc position on the route
  width: number; // distance between the poles
  color: 'red' | 'blue';
  shortcut?: number; // index of the shortcut that lets you skip this gate without penalty
}

export interface Obstacle {
  x: number;
  z: number;
  r: number; // collision radius
  kind: 'tree' | 'rock' | 'pylon'; // pylon: a chairlift tower (generator 16)
  h: number; // height: you can jump over it if you're higher than this above the snow
  // How tall it's drawn, never more than h (scripts/hitboxes.ts): in the air the hitbox follows the drawing.
  // Missing on mountains up to the change (Dec 2026): they keep the old hitboxes, so every run on them still replays.
  top?: number;
}

export interface Jump {
  x: number; // centre of the lip (kicker) or edge (drop)
  z: number;
  dx: number; // direction of travel (unit)
  dz: number;
  width: number;
  // kicker: a ramp of `length` rising `height` up to the lip.
  // drop: the ground falls `height` at the edge, then recovers over `length` after it.
  length: number;
  height: number;
  kind: 'kicker' | 'drop' | 'gap';
  // gap (generator 16): a kicker with a trench right after the lip, `gap` metres long and `depth` deep.
  // Clear it and land on the far side; come up short and you land in the pit (a hard landing).
  gap?: number;
  depth?: number;
}

export interface Shortcut {
  kind: ShortcutKind;
  path: Polyline; // leaves the route at s0, rejoins it at s1
  s0: number;
  s1: number;
  halfWidth: number;
  depth: number; // how deep the channel is cut (gully), 0 otherwise
  decide: Line; // crossing this line (inside the shortcut) counts as taking it
  secret?: true; // hidden on purpose (scripts/secret.ts): not counted on the menu, nothing marks the way in
}

export interface IceZone {
  s0: number; // arc positions on the route
  s1: number;
}

export interface Track {
  format: 2;
  generatorVersion: number;
  date: string; // YYYY-MM-DD
  name?: string; // the mountain's name, from the date (track/names.ts); older files: derived on load
  seed: number;
  reroll: number; // which attempt produced this file (bot validation / manual rerolls)
  settings: {
    weekday: number; // 0 = Sunday … 6 = Saturday
    difficulty: number; // 0 (easy) … 1 (hard)
    targetSeconds: number;
    twist: Twist; // kept for old readers: 'fog' / 'night' / 'none'
    weather?: Weather; // generator 12+; older files: derived from twist (track/weather.ts)
  };
  terrain: TerrainParams;
  route: Polyline; // runs from above the start to past the finish
  sections: Section[];
  startS: number; // arc positions of the start and finish lines
  finishS: number;
  start: Line;
  finish: Line;
  gates: Gate[];
  jumps: Jump[];
  shortcuts: Shortcut[];
  corduroy?: boolean; // the piste is lined snow today: faster, a little less grip
  obstacles: Obstacle[];
  ice: IceZone[];
  powder?: PowderPatch[]; // fresh snow on the piste (snowy days, generator 12+)
  checkpoints: Line[]; // split lines, in order
  edges: EdgeSection[]; // cliffside sections, contiguous, covering the whole route
  zones: TerrainZone[]; // terrain types, sorted, not overlapping
  theme?: ThemeId; // the day's character (generator 16+)
  profile?: GradeProfile; // steepness along the mountain (generator 16+); missing = terrain.grade everywhere
  features?: Feature[]; // rollers and banked corners (generator 16+)
  wind?: WindZone[]; // generator 18+ (Sunday storms)
  lightning?: { air: number }; // generator 18+ (Sunday storms): stay in the air this many ticks and it strikes you
  setPieces?: SetPiece[]; // ice arches, chairlift, fork signpost (generator 16+)
  finishStyle?: 'plain' | 'jump' | 'lake'; // generator 16+: a kicker into the finish, or a frozen lake run-out
  bot: { time: number; gates: number }; // validation result, for reference
  lessons?: { s: number; id: string }[]; // the bunny hill only: where each lesson starts (src/coach.ts)
  medals?: Medals; // medal times (s); missing in old files: the game works them out from bot.time
}

/** Medal times (s): finish at or under one to earn it. Set from the bot's times (gen/medals.ts). */
export interface Medals {
  gold: number;
  silver: number;
  bronze: number;
}
