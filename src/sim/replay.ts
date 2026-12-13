// Per-tick input recording, stored run-length encoded as [mask, count, mask, count, …].

export function encodeRLE(inputs: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < inputs.length; i++) {
    const m = inputs[i];
    if (out.length > 0 && out[out.length - 2] === m) out[out.length - 1]++;
    else out.push(m, 1);
  }
  return out;
}

const MAX_TICKS = 60 * 900; // the longest run the leaderboard takes: a made-up one can't fill the memory
export function decodeRLE(rle: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < rle.length; i += 2) {
    for (let n = 0; n < rle[i + 1] && out.length < MAX_TICKS; n++) out.push(rle[i]);
  }
  return out;
}

/** Records the input mask fed to every tick since the last reset. */
export class InputRecorder {
  inputs: number[] = [];
  reset(): void {
    this.inputs.length = 0;
  }
  push(mask: number): void {
    this.inputs.push(mask);
  }
}
