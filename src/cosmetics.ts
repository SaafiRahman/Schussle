// Cosmetics: what the skier wears and how their trail looks. Looks only: nothing here ever reaches
// the simulation. Everyone has the starter outfit; every other item only comes from cases (CASES in
// config.ts; the server keeps the same pool and odds, see scripts/shop-sql.ts).
import { COSMETICS, LIVE_SET, STREAK, SUPPORTER, TRACKS } from './config.ts';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type CategoryId = 'trail' | 'helmet' | 'goggles' | 'jacket' | 'pants' | 'skis' | 'poles' | 'mittens' | 'boots' | 'head';
/** supporter: only in the supporter pack; streak: only from a streak of this many days;
 * live: this piece (1 = the first) of the set from live matches. None of them are in snow globes. */
/** covers (helmets): closed all round, so goggles and hair don't show while you wear it. */
export interface Item { id: string; name: string; rarity: Rarity; colours?: boolean; supporter?: boolean; streak?: number; live?: number; covers?: boolean }
/** Special looks that only come from snow globes, for the trim of one item (render/finishes.ts); the
 * main colour stays yours. `trail`: the colours of the glints on a trail, in turn; `css`: its swatch; `glow`: the globe's light. */
export type FinishId = 'gold' | 'chrome' | 'midnight' | 'frost' | 'neon';
export interface Finish { id: FinishId; name: string; trail: number[]; css: string; glow: number }
export const FINISHES: Finish[] = [
  { id: 'gold', name: 'Gold', trail: [0xf0a400], glow: 0xffc629, css: 'linear-gradient(160deg, #fff3a8 0 22%, #ffc629 22% 48%, #a85f08 48% 56%, #e79a12 56% 76%, #ffc629 76%)' },
  { id: 'chrome', name: 'Chrome', trail: [0x4d658a], glow: 0xdcebfa, css: 'linear-gradient(160deg, #fff 0 22%, #b9cfe6 22% 48%, #1d2a4a 48% 56%, #7089ab 56% 76%, #d5e3f2 76%)' },
  { id: 'midnight', name: 'Midnight', trail: [0x1a1466, 0x7a3cff], glow: 0x8a5cff, css: 'radial-gradient(circle at 32% 34%, #fff6cf 0 6%, transparent 7%), radial-gradient(circle at 66% 26%, #fff6cf 0 4%, transparent 5%), radial-gradient(circle at 58% 66%, #fff6cf 0 6%, transparent 7%), linear-gradient(#3a2b9c, #080a2e)' },
  { id: 'frost', name: 'Frost', trail: [0x19b4f0], glow: 0xa5e6fa, css: 'linear-gradient(165deg, #fff 0 34%, #a5e6fa 34% 64%, #5fbfe8 64%)' },
  { id: 'neon', name: 'Neon', trail: [0xff1fa8, 0x12c9ff], glow: 0xff4fc0, css: 'linear-gradient(135deg, #ff1fa8 15%, #12e6ff 85%)' },
];
export const finishOf = (id: FinishId | null | undefined): Finish | null => FINISHES.find((f) => f.id === id) ?? null;
/** The supporter pack's items are only in the game once it's on sale (or with ?supporter while developing). */
const PACK = SUPPORTER.live || (import.meta.env?.DEV === true && typeof location !== 'undefined' && /[?&](supporter|pack)\b/.test(location.search));
/** The pack can be seen (and bought). */
export const packShown = (): boolean => PACK;
const pack = (i: Item): Item[] => (PACK ? [{ ...i, supporter: true }] : []);
/** An item you get for a streak (STREAK in config.ts). */
const streakItem = (cat: CategoryId, i: Item): Item => ({ ...i, streak: STREAK.gifts.find((g) => g.item === `${cat}.${i.id}`)?.day });
/** A piece of the set you win in live matches (LIVE_SET in config.ts). */
const livePiece = (cat: CategoryId): Item[] => (LIVE_SET.on ? [{ id: LIVE_SET.id, name: LIVE_SET.name, rarity: 'legendary', live: LIVE_SET.items.indexOf(`${cat}.${LIVE_SET.id}`) + 1, covers: cat === 'helmet', colours: cat === 'trail' }] : []);
const isLive = (cat: CategoryId, item: string) => LIVE_SET.items.includes(`${cat}.${item}`);
const isPack = (cat: CategoryId, item: string) => CATEGORIES.find((c) => c.id === cat)?.items.find((i) => i.id === item)?.supporter === true;
const isStreak = (cat: CategoryId, item: string) => STREAK.gifts.some((g) => g.item === `${cat}.${item}`);
/** True if an item can have finishes: everything from globes, except trails whose colours are fixed. */
export const takesFinish = (cat: CategoryId, item: string): boolean =>
  !isStarter(cat, item) && !isPack(cat, item) && !isStreak(cat, item) && !isLive(cat, item) && (cat !== 'trail' || CATEGORIES[0].items.find((i) => i.id === item)?.colours === true);
/** What a finish on an item is called in `owned` (e.g. helmet.viking:gold). */
export const finishKey = (cat: CategoryId, item: string, finish: FinishId) => `${itemKey(cat, item)}:${finish}`;
export interface Category { id: CategoryId; name: string; title: string; items: Item[]; colours: (number | null)[]; materials: string[] }

const GEAR = [null, 0xe0600a, 0xe5484d, 0xffc21a, 0x18b25e, 0x1e8fff, 0x7b4fe0, 0xff6fb5, 0x14213d, 0xf2f4f8];
const LENS = [null, 0xffa31a, 0x1e8fff, 0xe5484d, 0x18b25e, 0xb04fe0, 0x2b2f3d];
const SKIN = [null, 0xf7d7bb, 0xeab48c, 0xc68642, 0x8d5524, 0x5a3825];
export const TRAIL = [0xe0600a, 0xe5484d, 0x1e8fff, 0x1fc6e8, 0x7b4fe0, 0xff6fb5, 0x18b25e, 0xffc21a];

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
      { id: 'bubbles', name: 'Bubbles', rarity: 'epic', colours: true },
      { id: 'confetti', name: 'Confetti', rarity: 'epic' },
      { id: 'bloom', name: 'Bloom', rarity: 'epic', colours: true },
      { id: 'starry', name: 'Starry', rarity: 'epic', colours: true },
      { id: 'ink', name: 'Ink brush', rarity: 'epic', colours: true },
      { id: 'frostbreath', name: 'Frostbreath', rarity: 'legendary', colours: true },
      { id: 'crystal', name: 'Crystal', rarity: 'legendary', colours: true },
      { id: 'storm', name: 'Storm', rarity: 'legendary', colours: true },
      streakItem('trail', { id: 'aurora', name: 'Aurora', rarity: 'legendary' }),
      ...livePiece('trail'),
      ...pack({ id: 'blaze', name: 'Blaze', rarity: 'legendary', colours: true }),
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
      { id: 'hockey', name: 'Hockey', rarity: 'rare' },
      { id: 'viking', name: 'Viking', rarity: 'epic' },
      { id: 'teapot', name: 'Teapot', rarity: 'epic' },
      { id: 'astro', name: 'Astronaut', rarity: 'epic', covers: true },
      { id: 'dragon', name: 'Dragon', rarity: 'epic' },
      { id: 'archmage', name: 'Archmage', rarity: 'legendary' },
      { id: 'dynamo', name: 'Dynamo', rarity: 'legendary', covers: true },
      { id: 'kraken', name: 'Kraken', rarity: 'legendary' },
      streakItem('helmet', { id: 'yeti', name: 'Yeti', rarity: 'epic' }),
      ...livePiece('helmet'),
      ...pack({ id: 'phoenix', name: 'Phoenix', rarity: 'legendary' }),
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
      { id: 'hockey', name: 'Hockey', rarity: 'rare' },
      { id: 'captain', name: 'Captain', rarity: 'epic' },
      { id: 'astro', name: 'Astronaut', rarity: 'epic' },
      { id: 'dragon', name: 'Dragon', rarity: 'epic' },
      { id: 'archmage', name: 'Archmage', rarity: 'legendary' },
      { id: 'dynamo', name: 'Dynamo', rarity: 'legendary' },
      { id: 'kraken', name: 'Kraken', rarity: 'legendary' },
      streakItem('jacket', { id: 'yeti', name: 'Yeti', rarity: 'legendary' }),
      ...livePiece('jacket'),
      ...pack({ id: 'phoenix', name: 'Phoenix', rarity: 'legendary' }),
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
      { id: 'astro', name: 'Astronaut', rarity: 'rare' },
      { id: 'greaves', name: 'Greaves', rarity: 'epic' },
      { id: 'dynamo', name: 'Dynamo', rarity: 'legendary' },
      { id: 'kraken', name: 'Kraken', rarity: 'legendary' },
      ...livePiece('pants'),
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
      { id: 'dynamo', name: 'Dynamo', rarity: 'legendary' },
      { id: 'kraken', name: 'Kraken', rarity: 'legendary' },
      ...livePiece('skis'),
      ...pack({ id: 'phoenix', name: 'Phoenix', rarity: 'legendary' }),
    ],
  },
  {
    id: 'poles', name: 'Poles', title: 'Poles', materials: ['poles', 'pole_shaft'], colours: GEAR,
    items: [
      { id: 'classic', name: 'Classic', rarity: 'common' },
      { id: 'bauble', name: 'Bauble', rarity: 'common' },
      { id: 'trident', name: 'Trident', rarity: 'rare' },
      { id: 'hockey', name: 'Hockey sticks', rarity: 'rare' },
      { id: 'broom', name: 'Broom', rarity: 'epic' },
      { id: 'katana', name: 'Katana', rarity: 'epic' },
      ...livePiece('poles'),
    ],
  },
  {
    id: 'mittens', name: 'Mittens', title: 'Mittens', materials: ['mittens'], colours: GEAR,
    items: [
      { id: 'mitts', name: 'Mitts', rarity: 'common' },
      { id: 'boxing', name: 'Boxing', rarity: 'rare' },
      { id: 'dragon', name: 'Dragon claws', rarity: 'rare' },
      { id: 'lobster', name: 'Lobster', rarity: 'epic' },
      { id: 'dynamo', name: 'Dynamo', rarity: 'legendary' },
      { id: 'kraken', name: 'Kraken', rarity: 'legendary' },
      ...livePiece('mittens'),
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
      { id: 'dynamo', name: 'Dynamo', rarity: 'legendary' },
      { id: 'kraken', name: 'Kraken', rarity: 'legendary' },
      ...livePiece('boots'),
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
export const CASE_POOL: PoolItem[] = CATEGORIES.flatMap((c) => c.items.filter((i) => !isStarter(c.id, i.id) && !i.supporter && !i.streak && !i.live).map((i) => ({ cat: c, item: i, key: itemKey(c.id, i.id) })));
/** Everything a streak can give. */
export const STREAK_ITEMS: PoolItem[] = CATEGORIES.flatMap((c) => c.items.filter((i) => i.streak).map((i) => ({ cat: c, item: i, key: itemKey(c.id, i.id) })));
/** The set from live matches, in order (empty while it is off). */
export const LIVE_ITEMS: PoolItem[] = CATEGORIES.flatMap((c) => c.items.filter((i) => i.live).map((i) => ({ cat: c, item: i, key: itemKey(c.id, i.id) }))).sort((a, b) => a.item.live! - b.item.live!);
/** Everything in the supporter pack (empty until it's on sale). */
export const PACK_ITEMS: PoolItem[] = CATEGORIES.flatMap((c) => c.items.filter((i) => i.supporter).map((i) => ({ cat: c, item: i, key: itemKey(c.id, i.id) })));
/** Your loadout with anything you don't own swapped for that category's default. */
export function ownedOnly(l: Loadout, owned: ReadonlySet<string>): Loadout {
  const d = defaultLoadout();
  const out = { ...l };
  for (const c of CATEGORIES) {
    const s = l[c.id];
    if (!isOwned(c.id, s.item, owned)) out[c.id] = { item: d[c.id].item, colour: s.colour };
    else if (s.finish && !owned.has(finishKey(c.id, s.item, s.finish))) out[c.id] = { item: s.item, colour: s.colour };
  }
  return out;
}

/** finish: a special look on the trim, along with the colour. */
export interface Slot { item: string; colour: number | null; finish?: FinishId | null }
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
    l[c.id] = { item: s.item!, colour: colour !== undefined && coloursOf(c, s.item!).includes(colour) ? colour : coloursOf(c, s.item!).includes(null) ? null : l[c.id].colour };
    if (finishOf(s.finish) && takesFinish(c.id, s.item!)) l[c.id].finish = s.finish;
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
    const item = pick(c.items.filter((i) => isOwned(c.id, i.id, owned))).id;
    l[c.id] = { item, colour: c.id === 'head' && Math.random() < 0.5 ? null : pick(colours) };
    const mine = FINISHES.filter((f) => owned.has(finishKey(c.id, item, f.id)));
    if (mine.length && Math.random() < 0.5) l[c.id].finish = pick(mine).id;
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


/** The hot middle of a flame of this colour: yellow for warm fire, a pale version of the colour otherwise. */
export function flameHeart(colour: number): number {
  const [r, g, b] = rgb(colour);
  if (r >= g && b < r * 0.5) return 0xffe04a;
  const [x, y, z] = lighter([r, g, b], 0.72).map((v) => Math.round(v * 255));
  return (x << 16) | (y << 8) | z;
}
/** Everything on a Phoenix piece in the colour you picked: cloth, feathers, flames, their hot core and the sparks. */
export function phoenixColours(colour: number): { cloth: number; plume: number; fire: number[]; core: number[]; sparks: [number, number] } {
  const c = rgb(colour), heart = rgb(flameHeart(colour));
  const hex = (v: number[]) => v.reduce((a, x) => (a << 8) | Math.round(Math.min(1, Math.max(0, x)) * 255), 0);
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
  const dark = (by: number) => hex(c.map((v) => v * by));
  return {
    cloth: dark(0.34), plume: dark(0.62),
    fire: [hex(mix(c, heart, 0.6)), colour, dark(0.76), dark(0.55)], // streak, body, licks, edge (as LOOK.finishes.fire)
    core: [hex(lighter(heart, 0.75)), hex(heart), hex(mix(heart, c, 0.35)), hex(mix(heart, c, 0.65))],
    sparks: [hex(heart), hex(mix(c, heart, 0.2))],
  };
}
/** The Grim set's soulfire in the colour you picked: streak, body, licks, edge (as LOOK.finishes.soul). */
export function soulColours(colour: number): number[] {
  const { fire, core } = phoenixColours(colour);
  return [core[0], ...fire.slice(1)];
}
/** The swatches an item has. The Grim trail also has its own colour (null), to go with the set. */
export const coloursOf = (c: Category, item: string): (number | null)[] => (c.id === 'trail' && item === LIVE_SET.id ? [null, ...c.colours] : c.colours);
const lighter = (c: number[], by: number) => c.map((v) => v + (1 - v) * by);
/** Ink of this colour: nearly black, with a hint of it. */
export const inkOf = (colour: number): number => rgb(colour).reduce((n, v) => (n << 8) | Math.round((0.05 + v * 0.22) * 255), 0);
/** Metres before a trail's pattern repeats. */
const TRAIL_SPAN: Record<string, number> = {
  candy: COSMETICS.stripeLength * 2, pulse: COSMETICS.fadeLength, rainbow: COSMETICS.rainbowLength,
  duotone: COSMETICS.duotoneLength * 2, morse: COSMETICS.morse.reduce((a, b) => a + b, 0), wake: COSMETICS.wakeLength,
  toonstep: COSMETICS.toonLength * 3, ombre: COSMETICS.ombreLength, sunset: COSMETICS.sunsetLength, frostbreath: COSMETICS.frostLength, blaze: COSMETICS.blazeLength, bubbles: 3, confetti: 4.8, starry: 7, ink: 6.5, grim: 5, bloom: 4, crystal: 3.2, storm: 4.4, aurora: 7,
};
/** The floating effect a trail has, if any (src/render/trailFx.ts). */
export const trailEffect = (slot: Slot): TrailEffect | null => EFFECTS[slot.item] ?? null;
export type TrailEffect = 'glitter' | 'mist' | 'flame' | 'crystal' | 'storm' | 'bloom' | 'bubble' | 'confetti' | 'aurora' | 'star' | 'ink' | 'smoke';
const EFFECTS: Record<string, TrailEffect> = { glitter: 'glitter', frostbreath: 'mist', blaze: 'flame', crystal: 'crystal', storm: 'storm', bloom: 'bloom', bubbles: 'bubble', confetti: 'confetti', aurora: 'aurora', starry: 'star', ink: 'ink', grim: 'smoke' };

export function trailPaint(slot: Slot): Paint {
  const fin = finishOf(slot.finish);
  if (fin && takesFinish('trail', slot.item)) {
    // A finish: your trail as it is, with a short glint of the finish every few metres.
    const own = trailPaint({ item: slot.item, colour: slot.colour });
    const glints = fin.trail.map((c) => rgb(c).map((v) => 1 + (v - 1) * COSMETICS.trailTint));
    const [gap, glint] = COSMETICS.finishGlint;
    return (d, out) => {
      const n = Math.floor(d / gap);
      if (d - n * gap < glint) {
        const g = glints[((n % glints.length) + glints.length) % glints.length];
        for (let i = 0; i < 3; i++) out[i] = g[i];
      } else own(d, out);
    };
  }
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
    case 'aurora':
      return loop([rgb(0x12c97f), rgb(0x1fa6e8), rgb(0x8b3dff), rgb(0x1fa6e8)].map(ink));
    case 'frostbreath':
      return loop([ink(lighter(full, 0.6)), tinted, deep, tinted]);
    case 'crystal': { // splinters: hard edges from near white to deep
      const steps = [ink(lighter(full, 0.75)), tinted, ink(lighter(full, 0.4)), deep, ink(lighter(full, 0.6))];
      const cuts = [0.16, 0.38, 0.58, 0.72, 1];
      return (d, out) => flat(steps[cuts.findIndex((c) => at(d) < c)] ?? tinted, out);
    }
    case 'storm': { // dark cloud with short flashes
      const dark = deep.map((v) => v * 0.8), flash = ink(lighter(full, 0.82));
      return (d, out) => {
        const t = at(d);
        flat((t > 0.2 && t < 0.25) || (t > 0.29 && t < 0.32) || (t > 0.74 && t < 0.8) ? flash : t < 0.55 ? dark : tinted, out);
      };
    }
    case 'bloom': { // a green vine with dabs of your colour
      const vine = ink(rgb(0x3fae5a));
      return (d, out) => flat((at(d) * 4) % 1 < 0.42 ? tinted : vine, out);
    }
    case 'bubbles': { // soft water ripples
      const light = ink(lighter(full, 0.6));
      return (d, out) => mix(light, tinted, 0.5 - 0.5 * Math.cos(at(d) * Math.PI * 2), out);
    }
    case 'confetti': { // a paper streamer in every colour
      const all = [0xe5484d, 0xffc21a, 0x18b25e, 0x1e8fff, 0x7b4fe0, 0xff6fb5].map((c) => ink(rgb(c)));
      return (d, out) => flat(all[Math.floor(at(d) * all.length) % all.length], out);
    }
    case 'blaze': {
      // Burning: its hot heart licking into your colour, into deep embers, unevenly.
      const hot = ink(rgb(flameHeart(slot.colour ?? TRAIL[0])).map((v) => v * 0.94));
      return (d, out) => {
        const w = 0.5 + 0.3 * Math.sin(at(d) * Math.PI * 2) + 0.2 * Math.sin(at(d) * Math.PI * 10);
        flat(w > 0.72 ? hot : w > 0.34 ? tinted : deep, out);
      };
    }
    case 'starry': { // a strip of night sky with your stars in it
      const low = ink(rgb(0x1b1a66)), high = ink(rgb(0x5a35c8)), star = ink(lighter(full, 0.25));
      const stars = [0.07, 0.19, 0.24, 0.41, 0.55, 0.68, 0.73, 0.9];
      return (d, out) => {
        const t = at(d);
        if (stars.some((s, i) => Math.abs(t - s) < (i % 3 ? 0.009 : 0.017))) flat(star, out);
        else mix(low, high, 0.5 - 0.5 * Math.cos(t * Math.PI * 2), out);
      };
    }
    case 'grim': { // scorched: ash with soulfire glowing through the cracks
      const ash = ink(rgb(0x23262f)), grey = ink(rgb(0x4a5068)), fire = ink(rgb(slot.colour ?? 0x7ee01a));
      return (d, out) => {
        const w = 0.5 + 0.3 * Math.sin(at(d) * Math.PI * 4) + 0.2 * Math.sin(at(d) * Math.PI * 14);
        flat(w > 0.84 ? fire : w > 0.42 ? ash : grey, out);
      };
    }
    case 'ink': { // one long brush stroke that runs dry, then the next
      const wet = ink(rgb(inkOf(slot.colour ?? TRAIL[0]))), thin = wet.map((v) => v + (1 - v) * 0.45);
      return (d, out) => {
        const t = at(d), dry = Math.max(0, (t - 0.58) / 0.34); // 0 … 1: how dry the brush is
        if (t > 0.92) flat(plain, out);
        else if (dry > 0 && (t * 34) % 1 < dry * 0.75) flat(plain, out);
        else flat(dry > 0.35 ? thin : wet, out);
      };
    }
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

/** Metres of a trail that show it off: one full pattern, or a few of the short ones. */
export function trailSpan(slot: Slot): number {
  const one = TRAIL_SPAN[slot.item] ?? 1;
  return one * Math.max(1, Math.round(9 / one));
}

/** CSS gradient that previews a trail on the cards and under the skier. */
export function trailCss(slot: Slot): string {
  const p = trailPaint(slot);
  const out = [0, 0, 0];
  const stops: string[] = [];
  // Both sides of every stop, so hard edges stay hard.
  const span = trailSpan(slot);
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
