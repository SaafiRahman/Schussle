// Country flags: players may pick one to show by their name on the leaderboard (blank by default,
// never worked out from where they are). Little pictures, not emoji: Windows shows flag emoji as two
// letters. All of them are in one image, public/flags.webp, made by scripts/flags.py in the order below.

/** ISO country codes, plus Kosovo and the UK's four nations. Adding one: run scripts/flags.py again. */
export const FLAGS = (
  'ad ae af ag ai al am ao ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br bs bt bw by bz ' +
  'ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz de dj dk dm do dz ec ee eg eh er es et fi fj fk fm fo fr ' +
  'ga gb gb-eng gb-nir gb-sct gb-wls gd ge gf gg gh gi gl gm gn gp gq gr gt gu gw gy hk hn hr ht hu id ie il im in iq ir is it ' +
  'je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz ' +
  'na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw ' +
  'sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st sv sx sy sz tc td tg th tj tk tl tm tn to tr tt tv tw tz ' +
  'ua ug us uy uz va vc ve vg vi vn vu wf ws xk ye yt za zm zw'
).split(' ');
const COLUMNS = 16; // flags in a row of the picture (scripts/flags.py has the same)
const ROWS = Math.ceil(FLAGS.length / COLUMNS);

// Names the browser doesn't know, or says at length.
const NAMES: Record<string, string> = {
  'gb-eng': 'England', 'gb-nir': 'Northern Ireland', 'gb-sct': 'Scotland', 'gb-wls': 'Wales',
  hk: 'Hong Kong', mo: 'Macao', ps: 'Palestine', mm: 'Myanmar', xk: 'Kosovo',
};
let regions: Intl.DisplayNames | null | undefined;
export function countryName(code: string): string {
  if (regions === undefined) regions = 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
  return NAMES[code] ?? regions?.of(code.toUpperCase()) ?? code.toUpperCase();
}

/** A flag as HTML ('' for none, or a code we don't have a picture of). */
export function flagTag(code: string | null | undefined): string {
  const i = code ? FLAGS.indexOf(code) : -1;
  if (i < 0) return '';
  const name = countryName(code!);
  return `<i class="flag" role="img" aria-label="${name}" title="${name}" style="background-position:${((i % COLUMNS) / (COLUMNS - 1)) * 100}% ${(Math.floor(i / COLUMNS) / (ROWS - 1)) * 100}%"></i>`;
}

/** Fill a drop-down with every country by name, "No flag" first; preview shows the one picked. */
export function setupFlagPick(select: HTMLSelectElement, preview: HTMLElement): void {
  const list = FLAGS.map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1], 'en'));
  select.replaceChildren(new Option('No flag', ''), ...list.map(([c, n]) => new Option(n, c)));
  select.addEventListener('change', () => (preview.innerHTML = flagTag(select.value)));
}
