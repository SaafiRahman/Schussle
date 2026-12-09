// Heightmap as a pure function of (x, z). Downhill is +z, up is +y.
// The renderer builds its mesh from this same function, so physics and visuals match.
import { TERRAIN } from '../config.ts';
import { valueNoise } from './math.ts';

export function height(x: number, z: number): number {
  let h = -TERRAIN.grade * z;
  h += TERRAIN.noiseLarge * valueNoise(x, z, TERRAIN.noiseLargeCell, TERRAIN.seed);
  h += TERRAIN.noiseSmall * valueNoise(x, z, TERRAIN.noiseSmallCell, TERRAIN.seed + 1);
  const out = Math.abs(x) - TERRAIN.halfWidth;
  if (out > 0) h += TERRAIN.wallSteepness * out * out;
  return h;
}

const EPS = 0.25;

/** Terrain gradient (dh/dx, dh/dz) by central differences. Writes into `out`. */
export function gradient(x: number, z: number, out: { x: number; z: number }): void {
  out.x = (height(x + EPS, z) - height(x - EPS, z)) / (2 * EPS);
  out.z = (height(x, z + EPS) - height(x, z - EPS)) / (2 * EPS);
}
