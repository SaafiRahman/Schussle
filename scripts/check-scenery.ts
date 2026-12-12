// Checks that the drawn scenery matches the simulation's ground everywhere a skier can stand
// (not past the fence, not committed to falling off a cliff). A mismatch means you could ski on
// thin air, or through rock. Usage: node --experimental-strip-types scripts/check-scenery.ts [dates…]
import { readdirSync, readFileSync } from 'node:fs';
import { CRASH } from '../src/config.ts';
import { createWorld, newHit } from '../src/sim/world.ts';
import { scenery } from '../src/render/mountains.ts';
import type { Track } from '../src/track/types.ts';

const dates = process.argv.slice(2);
const files = readdirSync('public/tracks').filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && (dates.length === 0 || dates.includes(f.slice(0, 10))));
let bad = 0;
for (const f of files) {
  const track = JSON.parse(readFileSync(`public/tracks/${f}`, 'utf8')) as Track;
  const world = createWorld(track);
  const sc = scenery(world);
  const fence = track.terrain.valleyHalfWidth + CRASH.fenceMargin;
  const hit = newHit();
  let worst = 0;
  let where = '';
  let count = 0;
  let fallThrough = 0;
  let fallWhere = '';
  const xs = track.route.x;
  const minX = Math.min(...xs) - fence;
  const maxX = Math.max(...xs) + fence;
  const z0 = track.route.z[0];
  const z1 = track.route.z[track.route.z.length - 1];
  for (let z = z0; z <= z1; z += 2) {
    for (let x = minX; x <= maxX; x += 2) {
      if (world.nearRoute(x, z, hit).d > fence) continue;
      const past = world.beyondEdge(x, z);
      if (past > CRASH.fallMargin) {
        // Just past the point of no return (before the scenery's cliff face takes over), the drawn
        // ground must not hold you up: no snow you'd fall through. Crags on the face itself are fine.
        if (past < CRASH.fallMargin + 3 && sc.height(x, z) - world.heightBase(x, z) > 0.5) {
          fallThrough++;
          if (!fallWhere) fallWhere = `x ${x.toFixed(0)} z ${z.toFixed(0)}`;
        }
        continue;
      }
      const diff = Math.abs(sc.height(x, z) - world.heightBase(x, z));
      if (diff > 0.5) count++;
      if (diff > worst) {
        worst = diff;
        where = `x ${x.toFixed(0)} z ${z.toFixed(0)} (route s ${hit.s.toFixed(0)})`;
      }
    }
  }
  const ok = worst <= 0.5 && fallThrough === 0;
  if (!ok) bad++;
  console.log(`${f.slice(0, 10)}  ${ok ? 'ok  ' : 'BAD '} worst ${worst.toFixed(2)} m${worst > 0.5 ? ` at ${where}, ${count} points over 0.5 m` : ''}${fallThrough ? `; ${fallThrough} points of drawn snow you'd fall through (first at ${fallWhere})` : ''}`);
}
if (bad) {
  console.log(`${bad} track(s) where the drawn ground and the sim's ground disagree`);
  process.exitCode = 1;
}
