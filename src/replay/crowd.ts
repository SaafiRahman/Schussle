// Dev only (/replay/?crowd=80): a made-up crowd, to see what the video looks like on a busy day.
// The generator's bot with clumsy moments thrown in, at different levels of caution.
import { CASE_POOL, randomLoadout } from '../cosmetics.ts';
import { Bot } from '../gen/bot.ts';
import { encodeRLE } from '../sim/replay.ts';
import { mulberry32 } from '../sim/math.ts';
import { INPUT, createState, raceTime, step } from '../sim/skier.ts';
import type { World } from '../sim/world.ts';
import type { RawRun } from './runs.ts';

const DAFT = [INPUT.LEFT, INPUT.RIGHT, INPUT.TUCK, 0, INPUT.LEFT | INPUT.CARVE, INPUT.RIGHT | INPUT.CARVE];

const ALL = new Set(CASE_POOL.map((p) => p.key));

/** onProgress: made so far; it waits a moment every few players so the page can show it (750 take a while). */
export async function crowd(world: World, n: number, onProgress: (made: number) => void = () => {}): Promise<RawRun[]> {
  const out: RawRun[] = [];
  for (let k = 0; out.length < n && k < n * 4; k++) {
    if (k % 10 === 9) {
      onProgress(out.length);
      await new Promise((r) => setTimeout(r));
    }
    const rnd = mulberry32(1000 + k);
    const clumsy = 0.002 + rnd() * 0.012; // chance per tick of doing something daft
    const bot = new Bot(world.track, -1, 0.68 + rnd() * 0.34);
    const s = createState(world);
    const inputs: number[] = [];
    let oops = 0, what = 0;
    while (!s.finished && !s.voided && inputs.length < 60 * 100) {
      let m = bot.input(s);
      if (oops > 0) {
        oops--;
        m = what;
      } else if (rnd() < clumsy) {
        oops = 6 + Math.floor(rnd() * 22);
        what = DAFT[Math.floor(rnd() * DAFT.length)];
      }
      if (!s.started && m === 0) m = INPUT.TUCK;
      inputs.push(m);
      step(s, m, world);
    }
    if (s.finished && !s.voided) out.push({ name: `Test ${k + 1}`, time: raceTime(s), inputs: encodeRLE(inputs), loadout: k % 3 ? randomLoadout(ALL) : null, title: 'champion' });
  }
  return out.sort((a, b) => a.time - b.time);
}
