// Cosmetics: what the skier wears and how their trail looks. Looks only: nothing here ever reaches
// the simulation. Every item is free to wear for now (coins and unlocks come later); the data keeps
// a rarity per item so the shop can slot in without changing the screen.
import { COSMETICS, TRACKS } from './config.ts';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type CategoryId = 'trail' | 'helmet' | 'goggles' | 'jacket' | 'pants' | 'skis' | 'mittens' | 'boots' | 'head';
export interface Item { id: string; name: string; rarity: Rarity; colours?: boolean }
export interface Category { id: CategoryId; name: string; title: string; items: Item[]; colours: (number | null)[]; materials: string[] }

const GEAR = [null, 0xe0600a, 0xe5484d, 0xffc21a, 0x18b25e, 0x1e8fff, 0x7b4fe0, 0xff6fb5, 0x14213d, 0xf2f4f8];
const LENS = [null, 0xffa31a, 0x1e8fff, 0xe5484d, 0x18b25e, 0xb04fe0, 0x2b2f3d];
const SKIN = [null, 0xf7d7bb, 0xeab48c, 0xc68642, 0x8d5524, 0x5a3825];
const TRAIL = [0xe0600a, 0xe5484d, 0x1e8fff, 0x1fc6e8, 0x7b4fe0, 0xff6fb5, 0x18b25e, 0xffc21a];

/** Categories in screen order. Item ids of gear match the part files (helmet.dome.glb …). `materials`
 * are the model's material names that the colour swatches paint. null colour = as modelled. */
export const CATEGORIES: Category[] = [
  {
    id: 'trail', name: 'Trail', title: 'Ski trail', materials: [], colours: TRAIL,
    items: [
      { id: 'classic', name: 'Classic', rarity: 'common' },
      { id: 'tint', name: 'Colour', rarity: 'common', colours: true },
      { id: 'candy', name: 'Candy', rarity: 'rare', colours: true },
      { id: 'pulse', name: 'Pulse', rarity: 'rare', colours: true },
      { id: 'rainbow', name: 'Rainbow', rarity: 'epic' },
    ],
  },
  {
    id: 'helmet', name: 'Helmet', title: 'Helmet', materials: ['helmet'], colours: GEAR,
    items: [
      { id: 'dome', name: 'Dome', rarity: 'common' },
      { id: 'beanie', name: 'Beanie', rarity: 'common' },
      { id: 'viking', name: 'Viking', rarity: 'epic' },
    ],
  },
  {
    id: 'goggles', name: 'Goggles', title: 'Goggles', materials: ['goggles_lens'], colours: LENS,
    items: [
      { id: 'ski', name: 'Classic', rarity: 'common' },
      { id: 'round', name: 'Round', rarity: 'common' },
      { id: 'visor', name: 'Visor', rarity: 'rare' },
      { id: 'wrap', name: 'Wrap', rarity: 'rare' },
    ],
  },
  {
    id: 'jacket', name: 'Jacket', title: 'Jacket', materials: ['jacket'], colours: GEAR,
    items: [
      { id: 'classic', name: 'Classic', rarity: 'common' },
      { id: 'arrow', name: 'Arrow', rarity: 'rare' },
      { id: 'bell', name: 'Bell', rarity: 'rare' },
    ],
  },
  {
    id: 'pants', name: 'Pants', title: 'Pants', materials: ['pants'], colours: GEAR,
    items: [
      { id: 'slim', name: 'Slim', rarity: 'common' },
      { id: 'baggy', name: 'Baggy', rarity: 'common' },
    ],
  },
  {
    id: 'skis', name: 'Skis', title: 'Skis', materials: ['ski_L', 'ski_R'], colours: GEAR,
    items: [
      { id: 'classic', name: 'Classic', rarity: 'common' },
      { id: 'twin', name: 'Twin tip', rarity: 'common' },
      { id: 'powder', name: 'Powder', rarity: 'rare' },
    ],
  },
  { id: 'mittens', name: 'Mittens', title: 'Mittens', materials: ['mittens'], colours: GEAR, items: [{ id: 'mitts', name: 'Mitts', rarity: 'common' }] },
  { id: 'boots', name: 'Boots', title: 'Boots', materials: ['boot_L', 'boot_R'], colours: GEAR, items: [{ id: 'boots', name: 'Boots', rarity: 'common' }] },
  {
    id: 'head', name: 'Head', title: 'Head', materials: ['skin'], colours: SKIN,
    items: [
      { id: 'male', name: 'Short hair', rarity: 'common' },
      { id: 'female', name: 'Ponytail', rarity: 'common' },
    ],
  },
];
export const GEAR_CATEGORIES = CATEGORIES.filter((c) => c.id !== 'trail');

export interface Slot { item: string; colour: number | null }
export type Loadout = Record<CategoryId, Slot>;

/** What the skier wears out of the box (the parts built into skidle_rig.glb). */
export function defaultLoadout(): Loadout {
  const l = {} as Loadout;
  for (const c of CATEGORIES) l[c.id] = { item: c.items[0].id, colour: c.id === 'trail' ? c.colours[0] : null };
  return l;
}

const KEY = 'skidle.loadout';
export function loadLoadout(): Loadout {
  const l = defaultLoadout();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Loadout>;
    for (const c of CATEGORIES) {
      const s = saved[c.id];
      if (s && c.items.some((i) => i.id === s.item)) l[c.id] = { item: s.item, colour: c.colours.includes(s.colour) ? s.colour : l[c.id].colour };
    }
  } catch {
    /* no storage or bad data: defaults */
  }
  return l;
}
export function saveLoadout(l: Loadout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* storage blocked: lasts this visit only */
  }
}

/** A random outfit and trail (the Randomize button). Render-side, so Math.random is fine. */
export function randomLoadout(): Loadout {
  const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
  const l = {} as Loadout;
  for (const c of CATEGORIES) {
    const colours = c.colours.filter((x) => x !== null);
    l[c.id] = { item: pick(c.items).id, colour: c.id === 'head' && Math.random() < 0.5 ? null : pick(colours) };
  }
  return l;
}

// --- Trails. A paint gives the colour of the groove at a distance along it (metres), as 0…1 rgb.
// Grooves are multiplied onto the snow, so white = invisible and the plain groove is TRACKS.color.
export type Paint = (d: number, out: number[]) => void;
const rgb = (hex: number): number[] => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const mix = (a: number[], b: number[], t: number, out: number[]) => {
  for (let i = 0; i < 3; i++) out[i] = a[i] + (b[i] - a[i]) * t;
};

export function trailPaint(slot: Slot): Paint {
  const plain = rgb(TRACKS.color);
  const white = [1, 1, 1];
  const tinted = [0, 0, 0];
  mix(white, rgb(slot.colour ?? TRAIL[0]), COSMETICS.trailTint, tinted);
  switch (slot.item) {
    case 'tint':
      return (_d, out) => mix(tinted, tinted, 0, out);
    case 'candy':
      return (d, out) => mix(Math.floor(d / COSMETICS.stripeLength) % 2 === 0 ? tinted : plain, plain, 0, out);
    case 'pulse':
      return (d, out) => mix(plain, tinted, 0.5 - 0.5 * Math.cos((d / COSMETICS.fadeLength) * Math.PI * 2), out);
    case 'rainbow':
      return (d, out) => {
        const h = (((d / COSMETICS.rainbowLength) % 1) + 1) % 1;
        hsl(h, out);
        mix(white, out, COSMETICS.trailTint, out);
      };
    default:
      return (_d, out) => mix(plain, plain, 0, out);
  }
}

/** Fully saturated hue (0…1) to rgb. */
function hsl(h: number, out: number[]): void {
  const k = (n: number) => (n + h * 12) % 12;
  for (let i = 0; i < 3; i++) {
    const n = [0, 8, 4][i];
    out[i] = 0.5 - 0.5 * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  }
}

/** CSS gradient that previews a trail on the cards and under the skier. */
export function trailCss(slot: Slot): string {
  const p = trailPaint(slot);
  const out = [0, 0, 0];
  const stops: string[] = [];
  const span = slot.item === 'rainbow' ? COSMETICS.rainbowLength : slot.item === 'pulse' ? COSMETICS.fadeLength : COSMETICS.stripeLength * 6;
  for (let i = 0; i <= 24; i++) {
    p((i / 24) * span, out);
    // Shown over a light card: darken the multiply colour a touch so pale grooves still read.
    stops.push(`rgb(${out.map((v) => Math.round(v * 235)).join(',')}) ${((i / 24) * 100).toFixed(1)}%`);
  }
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
export const hexCss = (h: number | null) => (h === null ? '' : `#${h.toString(16).padStart(6, '0')}`);
