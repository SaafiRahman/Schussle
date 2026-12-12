// Cosmetics: what the skier wears and how their trail looks. Looks only: nothing here ever reaches
// the simulation. Everyone has the starter outfit; every other item only comes from cases (CASES in
// config.ts; the server keeps the same pool and odds, see scripts/shop-sql.ts).
import { COSMETICS, TRACKS } from './config.ts';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type CategoryId = 'trail' | 'helmet' | 'goggles' | 'jacket' | 'pants' | 'skis' | 'poles' | 'mittens' | 'boots' | 'head';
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
      { id: 'duotone', name: 'Duotone', rarity: 'common', colours: true },
      { id: 'morse', name: 'Morse', rarity: 'common', colours: true },
      { id: 'ombre', name: 'Ombre', rarity: 'common', colours: true },
      { id: 'candy', name: 'Candy', rarity: 'rare', colours: true },
      { id: 'pulse', name: 'Pulse', rarity: 'rare', colours: true },
      { id: 'wake', name: 'Wake', rarity: 'rare', colours: true },
      { id: 'toonstep', name: 'Toon steps', rarity: 'rare', colours: true },
      { id: 'rainbow', name: 'Rainbow', rarity: 'epic' },
      { id: 'sunset', name: 'Sunset', rarity: 'epic' },
      { id: 'glitter', name: 'Glitter', rarity: 'epic', colours: true },
      { id: 'frostbreath', name: 'Frostbreath', rarity: 'legendary', colours: true },
    ],
  },
  {
    id: 'helmet', name: 'Helmet', title: 'Helmet', materials: ['helmet'], colours: GEAR,
    items: [
      { id: 'dome', name: 'Dome', rarity: 'common' },
      { id: 'beanie', name: 'Beanie', rarity: 'common' },
      { id: 'bandana', name: 'Bandana', rarity: 'common' },
      { id: 'bucket', name: 'Bucket', rarity: 'common' },
      { id: 'mohawk', name: 'Mohawk', rarity: 'common' },
      { id: 'tricorn', name: 'Tricorn', rarity: 'rare' },
      { id: 'chef', name: 'Chef', rarity: 'rare' },
      { id: 'unicorn', name: 'Unicorn', rarity: 'rare' },
      { id: 'viking', name: 'Viking', rarity: 'epic' },
      { id: 'teapot', name: 'Teapot', rarity: 'epic' },
      { id: 'archmage', name: 'Archmage', rarity: 'legendary' },
    ],
  },
  {
    id: 'goggles', name: 'Goggles', title: 'Goggles', materials: ['goggles_lens'], colours: LENS,
    items: [
      { id: 'ski', name: 'Classic', rarity: 'common' },
      { id: 'round', name: 'Round', rarity: 'common' },
      { id: 'cateye', name: 'Cat-Eye', rarity: 'common' },
      { id: 'bugeye', name: 'Bug-Eye', rarity: 'common' },
      { id: 'visor', name: 'Visor', rarity: 'rare' },
      { id: 'wrap', name: 'Wrap', rarity: 'rare' },
      { id: 'hearts', name: 'Hearts', rarity: 'rare' },
      { id: 'snorkel', name: 'Snorkel', rarity: 'epic' },
    ],
  },
  {
    id: 'jacket', name: 'Jacket', title: 'Jacket', materials: ['jacket'], colours: GEAR,
    items: [
      { id: 'classic', name: 'Classic', rarity: 'common' },
      { id: 'quilt', name: 'Puffer', rarity: 'common' },
      { id: 'hoodie', name: 'Hoodie', rarity: 'common' },
      { id: 'arrow', name: 'Arrow', rarity: 'rare' },
      { id: 'bell', name: 'Bell', rarity: 'rare' },
      { id: 'tuxedo', name: 'Tuxedo', rarity: 'rare' },
      { id: 'hero', name: 'Hero', rarity: 'rare' },
      { id: 'captain', name: 'Captain', rarity: 'epic' },
      { id: 'archmage', name: 'Archmage', rarity: 'legendary' },
    ],
  },
  {
    id: 'pants', name: 'Pants', title: 'Pants', materials: ['pants'], colours: GEAR,
    items: [
      { id: 'slim', name: 'Slim', rarity: 'common' },
      { id: 'baggy', name: 'Baggy', rarity: 'common' },
      { id: 'bells', name: 'Bell-bottoms', rarity: 'common' },
      { id: 'knickers', name: 'Knickers', rarity: 'rare' },
      { id: 'genie', name: 'Genie', rarity: 'rare' },
      { id: 'greaves', name: 'Greaves', rarity: 'epic' },
    ],
  },
  {
    id: 'skis', name: 'Skis', title: 'Skis', materials: ['ski_L', 'ski_R'], colours: GEAR,
    items: [
      { id: 'classic', name: 'Classic', rarity: 'common' },
      { id: 'twin', name: 'Twin tip', rarity: 'common' },
      { id: 'stubby', name: 'Stubby', rarity: 'common' },
      { id: 'swallow', name: 'Swallowtail', rarity: 'common' },
      { id: 'powder', name: 'Powder', rarity: 'rare' },
      { id: 'banana', name: 'Banana', rarity: 'rare' },
      { id: 'sword', name: 'Sword', rarity: 'rare' },
      { id: 'galleon', name: 'Galleon', rarity: 'epic' },
      { id: 'starglide', name: 'Starglide', rarity: 'legendary' },
    ],
  },
  {
    id: 'poles', name: 'Poles', title: 'Poles', materials: ['poles', 'pole_shaft'], colours: GEAR,
    items: [
      { id: 'classic', name: 'Classic', rarity: 'common' },
      { id: 'bauble', name: 'Bauble', rarity: 'common' },
      { id: 'trident', name: 'Trident', rarity: 'rare' },
      { id: 'broom', name: 'Broom', rarity: 'epic' },
    ],
  },
  {
    id: 'mittens', name: 'Mittens', title: 'Mittens', materials: ['mittens'], colours: GEAR,
    items: [
      { id: 'mitts', name: 'Mitts', rarity: 'common' },
      { id: 'boxing', name: 'Boxing', rarity: 'rare' },
      { id: 'lobster', name: 'Lobster', rarity: 'epic' },
    ],
  },
  {
    id: 'boots', name: 'Boots', title: 'Boots', materials: ['boot_L', 'boot_R'], colours: GEAR,
    items: [
      {
    id: 'boots', name: 'Boots', rarity: 'common' },
      { id: 'moonboot', name: 'Moon boots', rarity: 'common' },
      { id: 'sneaker', name: 'Sneakers', rarity: 'common' },
      { id: 'pixie', name: 'Pixie', rarity: 'rare' },
      { id: 'clown', name: 'Clown', rarity: 'epic' },
    ],
  },
  {
    id: 'head', name: 'Head', title: 'Head', materials: ['skin'], colours: SKIN,
    items: [
      { id: 'male', name: 'Short hair', rarity: 'common' },
      { id: 'female', name: 'Ponytail', rarity: 'common' },
      { id: 'bun', name: 'Bun', rarity: 'common' },
      { id: 'braid', name: 'Braid', rarity: 'common' },
      { id: 'puffs', name: 'Puffs', rarity: 'common' },
      { id: 'mullet', name: 'Mullet', rarity: 'common' },
    ],
  },
];
export const GEAR_CATEGORIES = CATEGORIES.filter((c) => c.id !== 'trail');

/** The shop's name for an item: category.item (e.g. helmet.viking). */
export const itemKey = (cat: CategoryId, item: string) => `${cat}.${item}`;
/** Starter items everyone has: the first style in each category, and every head (it's you, not a skin). */
export function isStarter(cat: CategoryId, item: string): boolean {
  return cat === 'head' || CATEGORIES.find((c) => c.id === cat)?.items[0].id === item;
}
/** True if you have this item (a starter, or one of `owned`, item keys). */
export function isOwned(cat: CategoryId, item: string, owned: ReadonlySet<string>): boolean {
  return isStarter(cat, item) || owned.has(itemKey(cat, item));
}
export interface PoolItem { cat: Category; item: Item; key: string }
/** Everything a case can give. */
export const CASE_POOL: PoolItem[] = CATEGORIES.flatMap((c) => c.items.filter((i) => !isStarter(c.id, i.id)).map((i) => ({ cat: c, item: i, key: itemKey(c.id, i.id) })));
/** Your loadout with anything you don't own swapped for that category's default. */
export function ownedOnly(l: Loadout, owned: ReadonlySet<string>): Loadout {
  const d = defaultLoadout();
  const out = { ...l };
  for (const c of CATEGORIES) if (!isOwned(c.id, l[c.id].item, owned)) out[c.id] = { item: d[c.id].item, colour: l[c.id].colour };
  return out;
}

export interface Slot { item: string; colour: number | null }
export type Loadout = Record<CategoryId, Slot>;

/** What the skier wears out of the box (the parts built into skidle_rig.glb). */
export function defaultLoadout(): Loadout {
  const l = {} as Loadout;
  for (const c of CATEGORIES) l[c.id] = { item: c.items[0].id, colour: c.id === 'trail' ? c.colours[0] : null };
  return l;
}

/** A loadout from untrusted data (storage, another player's run): unknown items and colours
 * fall back to the defaults. Null if it isn't a loadout at all. */
export function cleanLoadout(data: unknown): Loadout | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const saved = data as Partial<Record<string, Partial<Slot>>>;
  const l = defaultLoadout();
  for (const c of CATEGORIES) {
    const s = saved[c.id];
    if (!s || typeof s !== 'object' || !c.items.some((i) => i.id === s.item)) continue;
    const colour = s.colour === null || typeof s.colour === 'number' ? s.colour : undefined;
    l[c.id] = { item: s.item!, colour: colour !== undefined && c.colours.includes(colour) ? colour : l[c.id].colour };
  }
  return l;
}

const KEY = 'skidle.loadout';
export function loadLoadout(): Loadout {
  try {
    return cleanLoadout(JSON.parse(localStorage.getItem(KEY) ?? '{}')) ?? defaultLoadout();
  } catch {
    return defaultLoadout(); /* no storage or bad data */
  }
}
export function saveLoadout(l: Loadout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* storage blocked: lasts this visit only */
  }
}

/** A random outfit and trail from what you own (the Randomize button). Render-side, so Math.random is fine. */
export function randomLoadout(owned: ReadonlySet<string>): Loadout {
  const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
  const l = {} as Loadout;
  for (const c of CATEGORIES) {
    const colours = c.colours.filter((x) => x !== null);
    l[c.id] = { item: pick(c.items.filter((i) => isOwned(c.id, i.id, owned))).id, colour: c.id === 'head' && Math.random() < 0.5 ? null : pick(colours) };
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

const lighter = (c: number[], by: number) => c.map((v) => v + (1 - v) * by);
/** Metres before a trail's pattern repeats. */
const TRAIL_SPAN: Record<string, number> = {
  candy: COSMETICS.stripeLength * 2, pulse: COSMETICS.fadeLength, rainbow: COSMETICS.rainbowLength,
  duotone: COSMETICS.duotoneLength * 2, morse: COSMETICS.morse.reduce((a, b) => a + b, 0), wake: COSMETICS.wakeLength,
  toonstep: COSMETICS.toonLength * 3, ombre: COSMETICS.ombreLength, sunset: COSMETICS.sunsetLength, frostbreath: COSMETICS.frostLength,
};
/** The floating effect a trail has, if any (src/render/trailFx.ts). */
export const trailEffect = (slot: Slot): 'glitter' | 'mist' | null => (slot.item === 'glitter' ? 'glitter' : slot.item === 'frostbreath' ? 'mist' : null);

export function trailPaint(slot: Slot): Paint {
  const plain = rgb(TRACKS.color);
  const white = [1, 1, 1];
  const full = rgb(slot.colour ?? TRAIL[0]);
  const ink = (c: number[]) => {
    const t = [0, 0, 0];
    mix(white, c, COSMETICS.trailTint, t);
    return t;
  };
  const tinted = ink(full);
  const deep = tinted.map((v) => v * v); // pressed twice: darker and richer, never muddy
  const flat = (c: number[], out: number[]) => mix(c, c, 0, out);
  const span = TRAIL_SPAN[slot.item] ?? 1;
  const at = (d: number) => (((d / span) % 1) + 1) % 1; // 0 … 1 through the pattern
  /** Blend through inks `s` and back round to the first. */
  const loop = (s: number[][]): Paint => {
    return (d, out) => {
      const t = at(d) * s.length;
      const i = Math.floor(t);
      mix(s[i], s[(i + 1) % s.length], t - i, out);
    };
  };
  switch (slot.item) {
    case 'tint':
    case 'glitter':
      return (_d, out) => flat(tinted, out);
    case 'candy':
      return (d, out) => flat(at(d) < 0.5 ? tinted : plain, out);
    case 'duotone':
      return (d, out) => flat(at(d) < 0.5 ? tinted : deep, out);
    case 'morse': {
      const [dash, gap, dot] = COSMETICS.morse;
      return (d, out) => {
        const m = at(d) * span;
        flat(m < dash || (m >= dash + gap && m < dash + gap + dot) ? tinted : plain, out);
      };
    }
    case 'wake':
      return (d, out) => mix(plain, tinted, at(d), out);
    case 'toonstep': {
      const steps = [ink(lighter(full, 0.5)), tinted, deep];
      return (d, out) => flat(steps[Math.floor(at(d) * 3)], out);
    }
    case 'ombre': {
      const light = ink(lighter(full, 0.65));
      return (d, out) => {
        const t = at(d);
        mix(light, deep, t < 0.5 ? t * 2 : 2 - t * 2, out);
      };
    }
    case 'sunset':
      return loop([rgb(0xff8a1f), rgb(0xff4f7b), rgb(0x8a4fe0)].map(ink));
    case 'frostbreath':
      return loop([ink(lighter(full, 0.6)), tinted, deep, tinted]);
    case 'pulse':
      return (d, out) => mix(plain, tinted, 0.5 - 0.5 * Math.cos(at(d) * Math.PI * 2), out);
    case 'rainbow':
      return (d, out) => {
        hsl(at(d), out);
        mix(white, out, COSMETICS.trailTint, out);
      };
    default:
      return (_d, out) => flat(plain, out);
  }
}

/**
 * A trail on a ghost's line. Ghost lines are drawn as see-through colour over the snow, not
 * multiplied into it, so the pale multiply colours are pushed back to full strength. Classic
 * (no trail cosmetic) gives null: the ghost's own blue.
 */
export function ghostTrailPaint(slot: Slot): Paint | null {
  if (slot.item === 'classic') return null;
  const p = trailPaint(slot);
  const k = 1 / COSMETICS.trailTint;
  return (d, out) => {
    p(d, out);
    for (let i = 0; i < 3; i++) out[i] = Math.max(0, Math.min(1, 1 - (1 - out[i]) * k));
  };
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
  // One full pattern, or a few of the short ones. Both sides of every stop, so hard edges stay hard.
  const one = TRAIL_SPAN[slot.item] ?? 1;
  const span = one * Math.max(1, Math.round(9 / one));
  const N = 72;
  for (let i = 0; i < N; i++) {
    p(((i + 0.5) / N) * span, out);
    // Shown over a light card: darken the multiply colour a touch so pale grooves still read.
    stops.push(`rgb(${out.map((v) => Math.round(v * 235)).join(',')}) ${((i / N) * 100).toFixed(1)}% ${(((i + 1) / N) * 100).toFixed(1)}%`);
  }
  // The floating effects, hinted at: sparkles for Glitter, a pale haze for Frostbreath.
  const fx = trailEffect(slot);
  const over = fx === 'glitter'
    ? [6, 17, 25, 38, 46, 59, 68, 80, 92].map((x, i) => `radial-gradient(circle at ${x}% ${[30, 70, 45][i % 3]}%, #fff 0 ${[2, 1.2, 1.6][i % 3]}px, transparent ${[3, 2, 2.5][i % 3]}px)`)
    : fx === 'mist' ? ['linear-gradient(180deg, rgba(235,252,255,0.85), rgba(207,246,255,0) 70%)'] : [];
  return [...over, `linear-gradient(90deg, ${stops.join(', ')})`].join(', ');
}
export const hexCss = (h: number | null) => (h === null ? '' : `#${h.toString(16).padStart(6, '0')}`);
