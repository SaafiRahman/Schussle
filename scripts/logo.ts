// Draws the Schussle logo and writes it everywhere it is kept: public/logo.svg, public/favicon.svg and the <symbol id="logo"> in
// index.html. Run: node --experimental-strip-types scripts/logo.ts
// The letters are our own (stroke centre lines, no font); the peak is the game's yellow with snow on top.
import fs from 'node:fs';

const YELLOW = '#ffc21a';
const BLUE = '#2374f7';
const LETTER = { width: 62, height: 80, stroke: 31, gap: 7, slant: 0.2 };
const PEAK = { share: 0.4, lift: 12 }; // width as a share of the word's, space under it

// One letter per entry: its width (times LETTER.width) and its line in a 1 x 1 box. ^ and _ are the stem ends, > the bar ends.
const SHAPES: Record<string, [number, string]> = {
  S: [1, 'M.95 .2C.88 .06 .72 0 .5 0C.2 0 .03 .1 .03 .26C.03 .41 .22 .46 .5 .5C.79 .54 .97 .6 .97 .75C.97 .9 .78 1 .5 1C.25 1 .07 .93 0 .78'],
  C: [1, 'M.98 .25C.9 .08 .74 0 .53 0C.2 0 .02 .19 .02 .5C.02 .81 .2 1 .53 1C.74 1 .9 .92 .98 .75'],
  H: [0.94, 'M.02 ^V_M.98 ^V_M.02 .5H.98'],
  U: [0.94, 'M.02 ^V.64C.02 .88 .2 1 .5 1C.8 1 .98 .88 .98 .64V^'],
  L: [0.72, 'M.02 ^V1H>'],
  E: [0.8, 'M> 0H.02V1H>M.02 .5H.92'],
};
// 200 wide, 84 tall, standing on y = 0
const BODY = [[-100, 0], [-52, -44], [-34, -31], [0, -84], [38, -36], [52, -47], [100, 0]];
const SNOW = [[0, -84], [38, -36], [52, -47], [68, -31], [56, -24], [45, -34], [30, -20], [14, -38], [-3, -17], [-19, -38], [-33, -19], [-46, -32], [-60, -22], [-67, -30], [-52, -44], [-34, -31]];

const n = (v: number) => String(+v.toFixed(1));
const area = (p: number[][], fill: string) => `<path fill="${fill}" d="M${p.map((q) => q.map(n).join(' ')).join('L')}Z"/>`;
const peak = (x: number, y: number, kx: number, ky = kx) => {
  const at = (p: number[][]) => p.map(([a, b]) => [x + a * kx, y + b * ky]);
  return area(at(BODY), YELLOW) + area(at(SNOW), '#fff');
};

const { width, height, stroke, gap, slant } = LETTER;
const half = stroke / 2;
let x = half;
let letters = '';
for (const c of 'SCHUSSLE') {
  const [share, line] = SHAPES[c];
  const w = width * share;
  const px = (v: string) => (v === '>' ? w + stroke * 0.12 : +v * w);
  const py = (v: string) => (v === '^' ? -half : v === '_' ? height + half : +v * height);
  const d = line.replace(/([MCHV])([^MCHV]*)/g, (_, op: string, rest: string) => {
    const v = rest.trim().split(/\s+/);
    return op + v.map((a, i) => n(op === 'H' ? px(a) : op === 'V' ? py(a) : i % 2 ? py(a) : px(a))).join(' ');
  });
  letters += `<path transform="translate(${n(x)})" d="${d}"/>`;
  x += w + stroke + gap;
}
const word = x - gap - half;
const tall = height + stroke;
const k = (word * PEAK.share) / 200;
const top = -half - PEAK.lift;
const box = [0, top - 84 * k, word + slant * tall, 84 * k + PEAK.lift + tall].map(n).join(' ');
const art =
  peak(word / 2 + slant * tall * 0.9, top, k) +
  `<g transform="matrix(1 0 ${-slant} 1 ${n(slant * (height + half))} 0)" fill="none" stroke="#fff" stroke-width="${stroke}">${letters}</g>`;

const icon = (r: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${r}" fill="${BLUE}"/>${peak(32, 50, 0.27, 0.44)}</svg>\n`;
fs.writeFileSync('public/logo.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${art}</svg>\n`);
fs.writeFileSync('public/favicon.svg', icon(14));
const page = fs.readFileSync('index.html', 'utf8');
const symbol = /<symbol id="logo"[\s\S]*?<\/symbol>/;
if (!symbol.test(page)) throw new Error('index.html has no <symbol id="logo">');
fs.writeFileSync('index.html', page.replace(symbol, `<symbol id="logo" viewBox="${box}">${art}</symbol>`));
console.log(`logo ${box}`);
