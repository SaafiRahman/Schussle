// The time that skiers and shimmering finishes animate by. Real time, except while the overlay page
// makes a video file (src/replay/video.ts): frames are then drawn faster or slower than they'll play.
let video: number | null = null;

/** Milliseconds. */
export const animNow = (): number => video ?? performance.now();

/** One frame of a video file, `step` seconds after the last one (null = back to real time). */
export function videoStep(step: number | null): void {
  video = step === null ? null : animNow() + step * 1000;
}
