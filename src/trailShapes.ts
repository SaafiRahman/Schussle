// The flat shapes that trail effects are made of, shared by the race (render/trailFx.ts), the globe
// prize (render/prize3d.ts) and the pictures on the cards (trailPic). Upright things stand on y 0
// and are about 3 tall, the rest are centred with radius 1.
import { TRAIL_FX } from './config.ts';
import { flameHeart, hexCss, inkOf, trailCss, trailEffect, TRAIL, type Slot, type TrailEffect } from './cosmetics.ts';

export type Pt = [number, number];
/** outer: the shape in the trail's colour, inner: the lighter part on top; hole: cut out of the outer. */
export interface TrailShape { outer: Pt[]; inner: Pt[]; hole?: Pt[]; stands?: boolean }

const round = (n: number, r: (a: number) => number): Pt[] => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2 + Math.PI / 2;
  return [Math.cos(a) * r(i), Math.sin(a) * r(i)];
});
const star = (n: number, inner: number): Pt[] => round(n * 2, (i) => (i % 2 ? inner : 1));
const scaled = (p: Pt[], k: number): Pt[] => p.map(([x, y]) => [x * k, y * k]);
const moved = (p: Pt[], dx: number, dy: number): Pt[] => p.map(([x, y]) => [x + dx, y + dy]);

const FLAME: Pt[] = [[0, -0.25], [0.55, -0.1], [0.9, 0.3], [0.88, 0.8], [0.6, 1.35], [0.42, 1.9], [0.35, 2.4], [0.5, 3], [0.1, 2.2], [-0.2, 1.75], [-0.62, 1.2], [-0.9, 0.7], [-0.86, 0.25], [-0.5, -0.12]];
/** A zigzag of this thickness, pointed at the top. */
function bolt(w: number): Pt[] {
  const mid: Pt[] = [[0.1, -0.15], [-0.4, 0.75], [0.25, 1.0], [-0.25, 1.85], [0.35, 2.1], [0.05, 3.1]];
  const side = (k: number): Pt[] => mid.map(([x, y], i) => [x + k * w * [0.3, 1, 0.85, 0.95, 0.7, 0.05][i], y]);
  return [...side(1), ...side(-1).reverse()];
}
const petals = (i: number) => 0.5 + 0.5 * Math.abs(Math.cos((i / 40) * Math.PI * 5));

export const TRAIL_SHAPES: Record<TrailEffect, TrailShape> = {
  glitter: { outer: star(4, 0.3), inner: scaled(star(4, 0.3), 0.55) },
  mist: { outer: star(6, 0.5), inner: scaled(star(6, 0.5), 0.55) },
  flame: { outer: FLAME, inner: scaled(FLAME, 0.55), stands: true },
  crystal: { outer: [[-0.5, -0.3], [-0.68, 1.1], [-0.08, 3], [0.5, 1.5], [0.56, -0.3]], inner: [[-0.08, 2.75], [0.36, 1.5], [0.4, -0.3], [0, -0.3], [0.04, 1.3]], stands: true },
  storm: { outer: bolt(0.36), inner: bolt(0.13), stands: true },
  bloom: { outer: round(40, petals), inner: round(14, () => 0.34) },
  bubble: { outer: round(28, () => 1), hole: round(28, () => 0.8).reverse(), inner: moved(round(12, (i) => (i % 6 < 3 ? 0.2 : 0.26)), -0.36, 0.38) },
  confetti: { outer: [[-0.9, -0.5], [0.9, -0.5], [0.9, 0.5], [-0.9, 0.5]], inner: [[-0.9, 0.05], [0.9, 0.05], [0.9, 0.5], [-0.9, 0.5]] },
  aurora: { outer: star(4, 0.3), inner: scaled(star(4, 0.3), 0.55) },
  star: { outer: star(5, 0.46), inner: scaled(star(5, 0.46), 0.5) },
  smoke: { outer: round(30, (i) => 0.88 + 0.08 * Math.sin((i / 30) * Math.PI * 6) + 0.05 * Math.sin((i / 30) * Math.PI * 10 + 1)), inner: moved(round(20, () => 0.52), -0.2, 0.24) },
  ink: { outer: round(36, (i) => 0.72 + 0.28 * Math.max(0, Math.sin((i / 36) * Math.PI * 10)) ** 2 + 0.12 * Math.sin(i * 1.7)), inner: moved(round(10, () => 0.16), -0.28, 0.3) },
};

/** Colours of the two parts of an effect's shapes, on a trail of this colour. */
export function effectColours(fx: TrailEffect, colour: number): [outer: number, inner: number] {
  if (fx === 'flame') return [colour, flameHeart(colour)];
  if (fx === 'bloom') return [colour, colour === 0xffc21a ? 0xe0600a : 0xffd84a];
  if (fx === 'crystal') return [colour, pale(colour, 0.68)];
  if (fx === 'storm') return [colour, pale(colour, 0.78)];
  if (fx === 'aurora') return [0x5ff0c0, 0xffffff];
  if (fx === 'star') return [colour, pale(colour, 0.7)];
  if (fx === 'smoke') return [TRAIL_FX.smokeColours[0], TRAIL_FX.smokeColours[2]];
  if (fx === 'ink') return [inkOf(colour), pale(inkOf(colour), 0.55)];
  if (fx === 'bubble') return [colour, pale(colour, 0.45)];
  return [colour, 0xffffff];
}
const pale = (c: number, by: number) => [16, 8, 0].reduce((n, s) => n | (Math.round(((c >> s) & 255) + (255 - ((c >> s) & 255)) * by) << s), 0);
export const CONFETTI = [0xe5484d, 0xffc21a, 0x18b25e, 0x1e8fff, 0x7b4fe0, 0xff6fb5];

// Where the shapes sit in a card picture: x, size, turn (degrees).
const SPOTS = [[14, 0.8, -14], [32, 1.15, 8], [49, 0.7, -6], [66, 1.25, 12], [84, 0.85, -10], [102, 1.1, 5], [120, 0.75, -12], [137, 1.0, 10]];
let pics = 0; // each picture needs its own gradient id
/** A trail's picture for a card, as HTML: its colours as a bar, with its effect standing on it. */
export function trailPic(slot: Slot): string {
  const bar = `<div class="trail-bar" style="background:${trailCss(slot)}"></div>`;
  const fx = trailEffect(slot);
  if (!fx || fx === 'glitter' || fx === 'mist') return bar;
  if (fx === 'aurora') {
    // Curtains of light: two waves of the same three colours.
    const [lo, mid, hi] = TRAIL_FX.auroraColours.map(hexCss);
    const id = `aurora${pics++}`;
    const curtain = (shift: number, top: number) =>
      `M${Array.from({ length: 16 }, (_, i) => `${i * 10} ${(top + Math.sin(i * 0.9 + shift) * 5).toFixed(1)}`).join('L')}L150 47L0 47Z`;
    return `<div class="trail-pic">${bar}<svg viewBox="0 0 150 56" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${lo}"/><stop offset=".5" stop-color="${mid}" stop-opacity=".85"/><stop offset="1" stop-color="${hi}" stop-opacity=".25"/></linearGradient></defs>` +
      `<path fill="url(#${id})" opacity=".6" d="${curtain(2.2, 10)}"/><path fill="url(#${id})" d="${curtain(0, 22)}"/></svg></div>`;
  }
  const s = TRAIL_SHAPES[fx];
  const [a, b] = effectColours(fx, slot.colour ?? TRAIL[0]);
  const path = (p: Pt[]) => `M${p.map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join('L')}Z`;
  const shapes = SPOTS.map(([x, k, turn], i) => {
    const size = k * (s.stands ? 11 : fx === 'confetti' ? 5 : 8.5);
    const y = s.stands ? 47 : [34, 22, 38, 25, 33, 18, 36, 27][i];
    const c = fx === 'confetti' ? CONFETTI[i % CONFETTI.length] : a;
    return `<g transform="translate(${x} ${y}) rotate(${fx === 'confetti' ? turn * 5 : turn}) scale(${size.toFixed(1)})"><path fill-rule="evenodd" fill="${hexCss(c)}" d="${path(s.outer)}${s.hole ? path(s.hole) : ''}"/><path fill="${hexCss(b)}"${fx === 'confetti' ? ' opacity=".35"' : ''} d="${path(s.inner)}"/></g>`;
  }).join('');
  return `<div class="trail-pic">${bar}<svg viewBox="0 0 150 56" aria-hidden="true">${shapes}</svg></div>`;
}
