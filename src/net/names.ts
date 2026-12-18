// Display name rules, checked in the browser for instant feedback. The server checks the same
// rules again (supabase/schema.sql: set_name, is_bad_name): keep the word lists in sync.

// Blocked anywhere in the name (after removing spaces/symbols and undoing leetspeak).
const PARTS = [
  'fuck', 'fuk', 'fck', 'shit', 'cunt', 'nigg', 'niga', 'nigr', 'fagg', 'faggot', 'retard', 'whore',
  'slut', 'bitch', 'rapist', 'nazi', 'hitler', 'penis', 'vagina', 'pussy', 'porn', 'dildo', 'jizz',
  'boob', 'tranny', 'kike', 'wetback', 'beaner', 'gook', 'molest', 'pedophil', 'incest', 'blowjob',
  'handjob', 'horny', 'milf', 'twat', 'wanker', 'bollock', 'asshole', 'arsehole', 'motherf', 'kkk',
  'killyourself', 'niger',
  'schussle', 'shussle', // nobody can pass for the game
];
// Innocent words that contain a PARTS entry: removed before checking ("Nigerian" is fine, "niger" isn't).
const ALLOWED = ['nigeria', 'nigerien'];
// Blocked only as a whole word (they appear inside innocent names otherwise).
const WORDS = [
  'ass', 'arse', 'cock', 'dick', 'sex', 'spic', 'chink', 'tit', 'tits', 'fag', 'nig', 'hoe', 'cuck',
  'cum', 'coon', 'paki', 'rape', 'pedo', 'anal', 'anus', 'wank', 'heil', 'isis', 'kys',
  'admin', 'administrator', 'moderator', 'mod', 'official', 'support', 'staff', 'developer', 'dev',
];

// Accents removed for comparing (é → e, ø → o, æ → ae). Keep in sync with fold_name in the SQL.
const FOLD_FROM = 'àáâãäåāăąçćĉċčďđðèéêëēĕėęěĝğġģĥħìíîïĩīĭįıĵķĸĺļľŀłñńņňŉŋòóôõöøōŏőŕŗřśŝşšſţťŧùúûüũūŭůűųŵýÿŷźżž';
const FOLD_TO = 'aaaaaaaaacccccdddeeeeeeeeegggghhiiiiiiiiijkklllllnnnnnnooooooooorrrssssstttuuuuuuuuuuwyyyzzz';
const FOLD_MULTI: Record<string, string> = { 'æ': 'ae', 'œ': 'oe', 'ß': 'ss', 'þ': 'th' };
export function foldName(name: string): string {
  return [...name.toLowerCase()].map((c) => FOLD_MULTI[c] ?? (FOLD_FROM.includes(c) ? FOLD_TO[FOLD_FROM.indexOf(c)] : c)).join('');
}

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '|': 'i' };
const collapse = (s: string) => s.replace(/(.)\1+/g, '$1');

export function isBadName(name: string): boolean {
  const t = [...foldName(name)].map((c) => LEET[c] ?? c).join('');
  const squashed = ALLOWED.reduce((s, w) => s.replaceAll(w, '-'), t.replace(/[^a-z]/g, ''));
  const collapsed = collapse(squashed);
  for (const w of PARTS) {
    if (squashed.includes(w)) return true;
    if (collapse(w) === w && collapsed.includes(w)) return true;
  }
  return WORDS.some((w) => new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(t));
}

/** Tidy a typed name: one form for accents (e + ◌́ → é), trim and squeeze spaces. */
export const tidyName = (name: string): string => name.normalize('NFC').replace(/\s+/g, ' ').trim();

/** Why a name can't be used (a short message), or null if it's fine. */
export function nameProblem(raw: string): string | null {
  const n = tidyName(raw);
  if (n.length < 3 || n.length > 16) return 'Use 3 to 16 characters';
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ0-9 _.-]+$/.test(n)) return 'Letters, numbers, spaces and _ . - only';
  if (n.replace(/[ _.-]/g, '').length < 2) return 'Use at least 2 letters or numbers';
  if (isBadName(n)) return 'Please pick a different name';
  return null;
}

/** Server answers from set_name, as messages. */
export const NAME_ERRORS: Record<string, string> = {
  length: 'Use 3 to 16 characters',
  chars: 'Letters, numbers, spaces and _ . - only',
  bad: 'Please pick a different name',
  few_letters: 'Use at least 2 letters or numbers',
  taken: 'That name is taken',
  signed_out: "Couldn't reach the leaderboard",
  offline: "Couldn't reach the leaderboard",
};
