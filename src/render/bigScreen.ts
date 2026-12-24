// The big screen behind the podium, in the style of a race broadcast: split in two by one slanted line, with
// something on each side (a skier's picture and numbers, or the mountain and its course). To show the next thing
// the line slides across and uncovers it. A canvas, redrawn only while something on it moves. Render-only.
import * as THREE from 'three';
import { SCREEN } from '../config.ts';

export interface Stat { label: string; value: number; show: (v: number) => string }
/** picture: 0, 1, 2 = that place's portrait, 'course' = the line down the mountain. place: 1 … 3, on the player cards. */
export interface Card { picture: number | 'course'; place?: number; over: string; title: string; stats: Stat[] }
/** Where a card goes on the screen (its pixels): x, y, width, height. */
export type Box = [number, number, number, number];
/** brief: only the first two numbers. */
export interface Side { card: Card; box: Box; brief?: boolean }
/** A side left out keeps what it had. line: a point the line comes to rest through, or off the screen on that side. */
export interface Split { left?: Side; right?: Side; line: [number, number] | 'left' | 'right'; time: number; lights?: { box: Box; title: string } }
interface Pane extends Side { from: Box; since: number; gone?: number }

const NAVY = '#0a1240', YELLOW = '#ffc21a';
const DEEP = [['#ffc935', '#a85a00'], ['#a9bad6', '#3f5486'], ['#ec9a58', '#7a3a18']]; // the sides' colours, by place
const PLACE = ['#ffc21a', '#c3cfdf', '#e0924f'], ORD = ['1st', '2nd', '3rd'];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const out = (v: number) => 1 - (1 - clamp(v)) ** 4; // quick, then settling
const swing = (v: number) => { const k = clamp(v); return k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; };
let face = '';
const font = (px: number) => `italic 900 ${px}px ${(face ||= getComputedStyle(document.documentElement).getPropertyValue('--display') || 'sans-serif')}`;

export class BigScreen {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private left: Pane | null = null;
  private right: Pane | null = null;
  private lights: { box: Box; title: string; on: number; off: number } | null = null;
  private from = 0; // the line, halfway up the screen: where it set off …
  private to = 0; // … and where it's going
  private since = 0; // when it set off
  private time = 1; // how long it takes
  private fade = 1; // of the card being drawn
  private last = -1; // when it was last drawn
  private lit = 0;
  private readonly still: boolean;
  private readonly smooth: () => boolean; // graphics at their best
  private readonly portraits: HTMLCanvasElement[];
  private readonly course: [number, number][]; // the line, fitted into a 1 × 1 square, start at the top

  constructor(portraits: HTMLCanvasElement[], route: { x: number[]; z: number[] } | null, shape: number, still: boolean, smooth: () => boolean) {
    this.portraits = portraits;
    this.still = still;
    this.smooth = smooth;
    this.canvas.width = SCREEN.pixels;
    this.canvas.height = Math.round(SCREEN.pixels * shape);
    // Drawn by the processor: from the graphics chip it would have to be copied back for every upload, which is slow.
    this.g = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.course = [];
    if (route) {
      const x0 = Math.min(...route.x), z0 = Math.min(...route.z), w = Math.max(...route.x) - x0, h = Math.max(...route.z) - z0;
      const wide = Math.min(1, (w / h) * 2.2); // (stretched sideways: the turns show)
      route.x.forEach((x, i) => this.course.push([0.5 - ((x - x0) / w - 0.5) * wide, (route.z[i] - z0) / h]));
    }
  }

  /** Where the line is, halfway up. */
  private at(t: number): number {
    return this.from + (this.to - this.from) * (this.still ? 1 : swing((t - this.since) / this.time));
  }

  /** Slide on to something else, t seconds in. */
  set(split: Split, t: number): void {
    const W = this.canvas.width, H = this.canvas.height, off = (H * SCREEN.lean) / 2 + W * SCREEN.line, line = split.line;
    const first = !this.left && !this.right;
    const to = line === 'left' ? -off : line === 'right' ? W + off : line[0] - (H / 2 - line[1]) * SCREEN.lean;
    this.from = first ? to : this.at(t);
    this.to = to;
    this.since = t;
    this.time = split.time;
    const pane = (was: Pane | null, side?: Side): Pane | null => {
      if (!side) return was;
      const same = was?.card === side.card;
      return { ...side, from: same ? this.box(was!, t) : side.box, since: same ? was!.since : t };
    };
    this.left = pane(this.left, split.left);
    this.right = pane(this.right, split.right);
    if (split.lights) this.lights = { ...split.lights, on: t, off: Infinity };
    else if (this.lights && this.lights.off === Infinity) this.lights.off = t;
    this.last = -1;
  }

  /** Take the right side's card off; its colour stays. */
  clear(t: number): void {
    if (this.right) this.right.gone = t;
  }

  /** Where a card is now: it drifts along when its place changes with the line. */
  private box(p: Pane, t: number): Box {
    const k = this.still ? 1 : swing((t - this.since) / this.time);
    return p.box.map((v, i) => p.from[i] + (v - p.from[i]) * k) as Box;
  }

  /** lit: how many of the five starting lights are on. */
  update(t: number, lit: number): void {
    if (!this.left && !this.right) return;
    const moving = !this.still && t - this.since < Math.max(this.time, SCREEN.settle) + 0.1;
    if (this.last >= 0 && ((!moving && lit === this.lit) || t - this.last < 1 / SCREEN.fps[this.smooth() ? 0 : 1] - 0.004)) return; // (a little early is fine: waiting for the next frame would halve it)
    this.last = t;
    this.lit = lit;
    const g = this.g, W = this.canvas.width, H = this.canvas.height, x = this.at(t), half = (H * SCREEN.lean) / 2, thick = W * SCREEN.line;
    const band = (a: number, b: number) => { // between two slanted lines
      g.beginPath();
      g.moveTo(a + half, 0);
      g.lineTo(b + half, 0);
      g.lineTo(b - half, H);
      g.lineTo(a - half, H);
      g.closePath();
    };
    for (const [p, a, b] of [[this.left, -W, x], [this.right, x, W * 2]] as const) {
      if (!p || (p === this.left ? x < -half : x > W + half)) continue;
      g.save();
      band(a, b);
      g.clip();
      this.ground(p.card, p === this.left);
      const box = this.box(p, t), age = this.still ? 99 : t - p.since - 0.15;
      g.globalAlpha = this.fade = p.gone === undefined ? 1 : 1 - clamp((t - p.gone) / 0.4);
      if (this.fade > 0) (box[2] > box[3] * 1.15 ? this.across : this.upright).call(this, p.card, box, age, p.brief);
      g.restore();
    }
    // The line itself, with each side's colour along its edge.
    band(x - thick * 0.9, x + thick * 0.9);
    g.fillStyle = NAVY;
    g.fill();
    band(x - thick * 0.42, x + thick * 0.42);
    g.fillStyle = '#ffffff';
    g.fill();
    const L = this.lights;
    if (L && t - L.off < 0.6) this.gantry(L, this.still ? 1 : out((t - L.on) / 0.6) * (1 - out((t - L.off) / 0.6)), lit);
    this.texture.needsUpdate = true;
  }

  /** One side's background: its colour, stripes along the line, and a huge faint place number. */
  private ground(card: Card, left: boolean): void {
    const g = this.g, W = this.canvas.width, H = this.canvas.height, lean = H * SCREEN.lean;
    const fill = g.createLinearGradient(left ? 0 : W, left ? 0 : H, left ? W * 0.75 : W * 0.25, left ? H : 0);
    const [a, b] = card.place ? DEEP[card.place - 1] : ['#2f6bff', '#0f2380'];
    fill.addColorStop(0, a);
    fill.addColorStop(1, b);
    g.fillStyle = fill;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255, 255, 255, 0.055)';
    for (let x = -lean; x < W + lean; x += W * 0.13) {
      g.beginPath();
      g.moveTo(x + lean, 0);
      g.lineTo(x + lean + W * 0.05, 0);
      g.lineTo(x + W * 0.05, H);
      g.lineTo(x, H);
      g.fill();
    }
  }

  // ---- Pieces.
  private slab(x: number, y: number, w: number, h: number, fill: string | CanvasGradient, lean = 0.16): void {
    if (w <= 0 || h <= 0) return;
    const g = this.g, l = h * lean;
    g.beginPath();
    g.moveTo(x + l, y);
    g.lineTo(x + w, y);
    g.lineTo(x + w - l, y + h);
    g.lineTo(x, y + h);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }
  /** Text squeezed to fit; returns how wide it came out. */
  private text(s: string, x: number, y: number, size: number, wide: number, fill: string, align: CanvasTextAlign = 'left'): number {
    const g = this.g;
    g.font = font(size);
    const w = g.measureText(s).width, k = Math.min(1, wide / w);
    g.font = font(size * k);
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = fill;
    g.fillText(s, x, y);
    return w * k;
  }

  /** The portrait (or the course), straight on the side's colour; cut off at the bottom, where the name goes. */
  private picture(card: Card, x: number, y: number, w: number, h: number, age: number): void {
    const g = this.g, k = out(age / 0.7);
    g.save();
    g.beginPath();
    g.rect(x - w, 0, w * 3, y + h);
    g.clip();
    if (card.picture === 'course') {
      const pad = 0.14, n = this.course.length, upTo = swing((age - 0.15) / 1.1) * (n - 1);
      const at = (i: number): [number, number] => [x + w * (pad + this.course[i][0] * (1 - 2 * pad)), y + h * (0.1 + this.course[i][1] * 0.8)];
      if (n > 1 && upTo > 0) {
        for (const [wide, c] of [[0.075, NAVY], [0.035, '#ffffff']] as const) {
          g.beginPath();
          g.moveTo(...at(0));
          for (let i = 1; i <= upTo; i++) g.lineTo(...at(i));
          g.lineWidth = Math.min(w, h) * wide;
          g.lineJoin = g.lineCap = 'round';
          g.strokeStyle = c;
          g.stroke();
        }
        for (const [i, c] of [[0, '#18b25e'], [Math.floor(upTo), '#e5484d']] as const) {
          g.beginPath();
          g.arc(...at(i), Math.min(w, h) * 0.045, 0, 7);
          g.fillStyle = c;
          g.fill();
          g.lineWidth = Math.min(w, h) * 0.016;
          g.strokeStyle = '#ffffff';
          g.stroke();
        }
      }
    } else {
      const p = this.portraits[card.picture];
      if (card.place) {
        g.globalAlpha = 0.3 * this.fade;
        this.text(String(card.place), x + w * 0.16 - (1 - k) * w * 0.4, y + h * 0.45, h * 1.05, w, '#ffffff', 'center');
        g.globalAlpha = this.fade;
      }
      if (p) {
        const s = (h / p.height) * 2.3, drift = 1 + 0.06 * (1 - out(age / 1.6));
        const pw = p.width * s * drift, ph = p.height * s * drift;
        g.drawImage(p, x + w * 0.54 - pw / 2 + (1 - k) * w * 0.7, y + h - ph + (ph - h) * 0.6, pw, ph);
      }
    }
    g.restore();
  }

  private number(s: Stat, age: number, i: number): string {
    return s.show(s.value * out((age - 0.35 - i * 0.12) / 0.9));
  }

  /** The place in its box, then the name. */
  private header(card: Card, x: number, y: number, w: number, h: number, age: number): void {
    const g = this.g, k = out((age - 0.12) / 0.5), badge = card.place ? h * 0.95 : 0;
    g.save();
    g.beginPath();
    g.rect(x, y, w * k, h);
    g.clip();
    this.slab(x, y, w, h, '#ffffff');
    if (card.place) {
      this.slab(x, y, badge + h * 0.16, h, PLACE[card.place - 1]);
      this.text(String(card.place), x + badge * 0.56, y + h * 0.54, h * 0.9, badge * 0.7, NAVY, 'center');
    }
    const tx = x + badge + h * 0.34, room = w - badge - h * 0.62;
    this.text(card.over.toUpperCase(), tx, y + h * 0.21, h * 0.25, room, '#4a5a94');
    this.text(card.title.toUpperCase(), tx - h * 0.04, y + h * 0.63, h * 0.66, room, NAVY);
    g.restore();
  }

  private row(s: Stat, i: number, x: number, y: number, w: number, h: number, age: number): void {
    const g = this.g, k = out((age - 0.25 - i * 0.1) / 0.5);
    g.save();
    g.globalAlpha = k * this.fade;
    const dx = (1 - k) * w * 0.35;
    this.slab(x + dx, y, w, h, i % 2 ? 'rgba(10, 18, 64, 0.8)' : 'rgba(18, 32, 104, 0.88)');
    this.slab(x + dx, y, h * 0.28, h, YELLOW);
    const v = this.text(this.number(s, age, i), x + dx + w - h * 0.28, y + h * 0.54, h * 0.74, w * 0.55, '#ffffff', 'right');
    this.text(s.label.toUpperCase(), x + dx + h * 0.5, y + h * 0.54, h * 0.4, w - v - h * 0.95, '#b9ccff');
    g.restore();
  }

  /** Picture on the left, name and numbers on the right. */
  private across(card: Card, [x, y, w, h]: Box, age: number, brief = false): void {
    const pw = Math.min(w * 0.4, h * 0.95), gap = h * 0.025, tx = x + pw - h * 0.05, tw = w - pw + h * 0.05, flat = w > h * 4, narrow = brief || tw < h * 1.9, head = h * (flat ? 0.54 : 0.4), stats = flat ? card.stats.slice(0, 3) : narrow ? card.stats.slice(0, 2) : card.stats;
    this.picture(card, x, y, pw, h, age);
    this.header(card, tx, y, tw, head, age);
    const cols = flat ? 3 : narrow ? 1 : 2, rows = Math.ceil(stats.length / cols) || 1, rh = (h - head - gap * rows) / rows, cw = tw / cols;
    stats.forEach((s, i) => this.row(s, i, tx + (i % cols) * cw - (i % cols ? 0 : rh * 0.03), y + head + gap + Math.floor(i / cols) * (rh + gap), cw - gap, rh, age));
  }

  /** Picture on top, name, then the numbers under each other. */
  private upright(card: Card, [x, y, w, h]: Box, age: number): void {
    const n = card.stats.length, gap = h * 0.012, rh = Math.min(h * 0.095, w * 0.17), head = Math.min(h * 0.17, w * 0.3), ph = h - head - n * (rh + gap) - gap;
    this.picture(card, x, y, w, ph, age);
    this.header(card, x - w * 0.02, y + ph, w * 1.04, head, age);
    card.stats.forEach((s, i) => this.row(s, i, x, y + ph + head + gap + i * (rh + gap), w, rh, age));
  }

  /** Five starting lights, lowered in (k: how far): on one by one, and when they go out … */
  private gantry({ box: [x, y, w, h], title }: { box: Box; title: string }, k: number, lit: number): void {
    const g = this.g, top = y - (1 - k) * (y + h), n = 5, bar = h * 0.7, r = Math.min(bar * 0.36, w / n / 2.6);
    g.fillStyle = '#050818';
    g.beginPath();
    g.roundRect(x, top, w, bar, bar * 0.2);
    g.fill();
    g.lineWidth = bar * 0.04;
    g.strokeStyle = '#33407e';
    g.stroke();
    for (let i = 0; i < n; i++) {
      const cx = x + (w * (i + 0.5)) / n, cy = top + bar / 2, on = i < lit;
      if (on) {
        const glow = g.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 2);
        glow.addColorStop(0, 'rgba(255, 50, 50, 0.75)');
        glow.addColorStop(1, 'rgba(255, 50, 50, 0)');
        g.fillStyle = glow;
        g.fillRect(cx - r * 2, cy - r * 2, r * 4, r * 4);
      }
      g.beginPath();
      g.arc(cx, cy, r, 0, 7);
      g.fillStyle = on ? '#ff2b3a' : '#1b2146';
      g.fill();
      g.beginPath();
      g.arc(cx - r * 0.25, cy - r * 0.3, r * 0.38, 0, 7);
      g.fillStyle = on ? 'rgba(255, 190, 190, 0.75)' : 'rgba(255, 255, 255, 0.06)';
      g.fill();
    }
    this.text(title.toUpperCase(), x + w / 2, top + bar + h * 0.18, h * 0.26, w, YELLOW, 'center');
  }
}
export { ORD };
