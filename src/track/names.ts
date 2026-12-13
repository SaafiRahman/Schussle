// Mountain names ("Brezelhorn") and short dates, both from the date alone, so they never change
// when a track is rerolled. Names walk through every first-part × peak combination before any
// repeats (FIRST.length × PEAK.length days), and neighbouring days share neither part.
// Not simulation code: any math is fine here.

const FIRST = [
  'Brezel', 'Strudel', 'Knödel', 'Edel', 'Wolken', 'Schnee', 'Gams', 'Murmel', 'Kaiser', 'Hasen',
  'Adler', 'Bären', 'Fuchs', 'Glocken', 'Zucker', 'Rosen', 'Sonnen', 'Wind', 'Eis', 'Stern',
  'Butter', 'Käse', 'Kuckuck', 'Tannen', 'Firn', 'Nebel', 'Donner', 'Silber', 'Gold', 'Kronen',
  'Zirbel', 'Enzian', 'Hirsch', 'Dohlen', 'Wurzel', 'Lärchen', 'Honig', 'Apfel', 'Mond', 'Kristall',
];
const PEAK = ['horn', 'spitze', 'kogel', 'joch', 'kopf', 'berg', 'stock', 'fluh', 'grat', 'wand', 'eck'];

const COMBOS = FIRST.length * PEAK.length; // 440
const STEP = 167; // coprime with COMBOS, so every combination comes up once per cycle
const EPOCH = Date.UTC(2026, 0, 1);

const dayIndex = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000);
};

/** The day's mountain name, e.g. "Brezelhorn". */
export function mountainName(date: string): string {
  const i = (((dayIndex(date) * STEP + 89) % COMBOS) + COMBOS) % COMBOS;
  return FIRST[i % FIRST.length] + PEAK[Math.floor(i / FIRST.length)];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A day as "Dec 12". */
export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}
