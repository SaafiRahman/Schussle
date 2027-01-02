// How a title is drawn everywhere (leaderboard, profile, Customize, name tag over a skier): a
// slanted plate with a little emblem. Common and rare share a look per rarity; every epic and
// legendary title has its own (titleTag.css), the legendary ones alive.
import './titleTag.css';
import { TITLES, type Title, type TitleStat } from './titles.ts';
import { watchTips } from './titleTip.ts';

/** Emblems, 24×24, by what the title is for … */
const STAT_ICON: Record<TitleStat, string> = {
  bunny: 'M8 1c2 0 3 4 3.2 7.5h1.6C13 5 14 1 16 1c2.4 0 2.6 5.5 1 9a6.8 6.8 0 1 1-10 0C5.4 6.5 5.6 1 8 1zM9.5 13.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM14.5 13.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z',
  days: 'M1 20 9 6l4 7 2.5-4L23 20z',
  streak: 'M12 1c1 4 7 7 7 13a7 7 0 0 1-14 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 3-5 2-10z',
  golds: 'M6 1h4l2 4 2-4h4l-3.6 7.6a7 7 0 1 1-4.8 0z',
  top10: 'M12 2l9 9h-5v11H8V11H3z',
  podiums: 'M9 4h6v17H9zM2 11h6v10H2zM16 14h6v7h-6z',
  wins: 'M2 6l5.5 4.5L12 3l4.5 7.5L22 6l-2 14H4z',
  epics: 'M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z',
  skins: 'M6 3h12l5 6-11 13L1 9z',
  runs: 'M4 2h3v20H4zM8 3h13l-3.5 5 3.5 5H8z',
  clean: 'M12 1l9 3v7c0 6-4 10-9 12-5-2-9-6-9-12V4zM10.8 17l7-7.5-2-1.8-5 5.3-2.6-2.6L6.3 12.3z',
  nobrake: 'M1 4h5l7 8-7 8H1l7-8zM11 4h5l7 8-7 8h-5l7-8z',
  air: 'M1 18 12 4l11 14-11-5z',
  airtotal: 'M22 2 2 11l6.5 3L12 21l2.5-5 5 2.5z',
  speed: 'M14 1 3 14h7l-2 9 12-14h-8z',
  crashes: 'M12 1l2.5 6 6-3-2.7 6L23 12l-5.2 2.5 2.7 6-6-3L12 23l-2.5-5.5-6 3 2.7-6L1 12l5.2-2-2.7-6 6 3z',
  falls: 'M12 22l9-9h-5V2H8v11H3z',
  shortcuts: 'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zM17 7l-3 7-7 3 3-7z',
  top50: 'M12 3l8 8h-4.5v10h-7V11H4z',
  top25: 'M12 2l9 9h-5v11H8V11H3z',
  seconds: 'M8 3h8v18H8zM1 12h6v9H1zM17 15h6v6h-6z',
  photo: 'M4 6h3.5L9 3.5h6L16.5 6H20a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM12 9a4.2 4.2 0 1 0 0 8.4A4.2 4.2 0 0 0 12 9z',
  runaway: 'M2 6h9v3H2zM0 11h8v3H0zM3 16h8v3H3zM14 1l-2 9h5l-5 13 11-15h-6l3-7z',
  backtoback: 'M1 8l3.5 3L7.5 5l3 6L14 8l-1.4 10H2.4zM10 8l3.5 3 3-6 3 6L23 8l-1.4 10h-6',
  phonepodium: 'M7 1h10a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zM7 4v15h10V4zM10.5 20h3v1.5h-3z',
  buzzer: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM11 6h2.4v6.2l4.2 2.5-1.2 2-5.4-3.2z',
  chaosgold: 'M13 1 4 13h6l-2 10 11-13h-7l3-9z',
  expertgold: 'M12 1l3 7h-2l4 6h-2.5L20 21H4l5.5-7H7l4-6H9z',
  goldenweek: 'M3 4h18v17H3zM5 9v10h14V9zM7 1h2.5v5H7zM14.5 1H17v5h-2.5zM7 11h3v3H7zM10.5 11h3v3h-3zM14 11h3v3h-3zM7 15h3v3H7zM10.5 15h3v3h-3z',
  early: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM11 0h2v4h-2zM11 20h2v4h-2zM0 11h4v2H0zM20 11h4v2h-4zM3.5 2.1l2.8 2.8-1.4 1.4-2.8-2.8zM19.1 17.7l2.8 2.8-1.4 1.4-2.8-2.8zM20.5 2.1l1.4 1.4-2.8 2.8-1.4-1.4zM4.9 17.7l1.4 1.4-2.8 2.8-1.4-1.4z',
  firsttry: 'M10 2h4v16h3v4H7v-4h3V7.5L7 9V5z',
  snowangel: 'M12 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM1 9c4 1 7 1 11 1s7 0 11-1c-2 4-5 5-8 5l2 8h-3l-2-5-2 5H7l2-8c-3 0-6-1-8-5z',
  restarts: 'M12 3a9 9 0 1 1-8.5 6h3.2A6 6 0 1 0 12 6v3L6.5 4.5 12 0z',
  ice: 'M11 0h2v24h-2zM1.6 5.5l1-1.7 19.8 11.4-1 1.7zM21.4 3.8l1 1.7L2.6 16.9l-1-1.7zM8.5 1.5 12 5l3.5-3.5 1.4 1.4L12 7.8 7.1 2.9zM8.5 22.5 12 19l3.5 3.5 1.4-1.4L12 16.2l-4.9 4.9z',
  powder: 'M7 18a5 5 0 0 1-.6-10A6.5 6.5 0 0 1 19 9.5a4.3 4.3 0 0 1-.5 8.5zM6 20.5h2v2H6zM11 20.5h2v2h-2zM16 20.5h2v2h-2z',
  pastrecord: 'M12 2a10 10 0 1 1-9.4 6.6l2.8 1A7 7 0 1 0 12 5v3L7 4l5-4zM11 7h2v5.2l3.6 2.1-1 1.7L11 13.4z', // a clock turning back
  backwards: 'M11 3v5h10v8H11v5L1 12z',
  backgold: 'M2 2l20 20-1.6 1.6-4-4A11 11 0 0 1 12 20C6 20 2 15 1 12a14 14 0 0 1 4-5.4L.4 3.600zM12 4c6 0 10 5 11 8a14 14 0 0 1-3 4.400L8.500 4.800A11 11 0 0 1 12 4z', // an eye, crossed out
  crashgold: 'M2.600 13 13 2.600a5.940 5.940 0 0 1 8.400 8.400L11 21.400A5.940 5.940 0 0 1 2.600 13zM12 7.500 7.500 12l4.500 4.500 4.500-4.500zM12 9.700a.9.9 0 1 1 0 1.800.9.9 0 0 1 0-1.800zM12 12.600a.9.9 0 1 1 0 1.800.9.9 0 0 1 0-1.800z',
  mostcrashes: 'M12 1a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2 7l7 4h6l7-4 1 3-7 5 3 8h-4l-3-6-3 6H5l3-8-7-5z',
  soclose: 'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zM12 4.500a7.500 7.500 0 1 1 0 15 7.500 7.500 0 0 1 0-15zM15 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',
  dayruns: 'M7 5h8V1l7 6.500L15 14v-4H7a2 2 0 0 0-2 2H1a7 7 0 0 1 6-7zM17 19H9v4l-7-6.500L9 11v4h8a2 2 0 0 0 2-2h4a6 6 0 0 1-6 6z',
  hours: 'M5 1h14v3l-5 8 5 8v3H5v-3l5-8-5-8zM8 4l4 6 4-6zM12 14l-4 6h8z',
  tourist: 'M8 4l1.500-2.500h5L16 4h5a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 18h16l-5-8-4 5-2-2z',
  live: 'M2 1l4 1 6 6 6-6 4-1-1 4-6 6 4 4 2-1 1 2-3 2-2 3-2-1 1-2-4-4-4 4 1 2-2 1-2-3-3-2 1-2 2 1 4-4-6-6z', // crossed swords
  livewins: 'M12 22C4 16 1 12 1 7.500a5.700 5.700 0 0 1 11-2 5.700 5.700 0 0 1 11 2C23 12 20 16 12 22z', // a life left
  liveseconds: 'M5 8a7 7 0 1 1 12.700 4.100L13 18h6v4H5v-3.500l9-9A3 3 0 1 0 9 8z',
  livefirstout: 'M2 2h12v5h-3V5H5v14h6v-2h3v5H2zM15 6l8 6-8 6v-4H8v-4h7z', // the way out
  livepartywins: 'M1 23 7 8l9 9zM12 1h2.500v5H12zM18 9.500h5V12h-5zM15.300 6.900l4.200-4.200 1.800 1.800-4.200 4.200zM6 2h2.500v2.500H6zM19.500 15.500H22V18h-2.500z',
  livestreak: 'M12 0l10 7v4.500l-10-7-10 7V7zM12 8l10 7v4.500l-10-7-10 7V15zM12 16l8 5.600V24h-3.500L12 20.800 7.500 24H4v-2.400z', // three in a row
  liveset: 'M18.500 4.500l2.200 1L11 23.500l-2.200-1zM21.500 4.500C15-.5 5 .5 1 10c5.500-4 12-4 18.500-1.500z', // a scythe
  last: 'M9 1a3 3 0 0 1 3 3c0 2-3 5-3 5S6 6 6 4a3 3 0 0 1 3-3zM9 3a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM11 8h6a4 4 0 0 1 0 8H7a1.500 1.500 0 0 0 0 3h14v3H7a4.500 4.500 0 0 1 0-9h10a1 1 0 0 0 0-2h-6z', // a pin and a winding road
  middle: 'M11 1h2v3h8v2h-.6l3.600 8a4.500 4.500 0 0 1-9 0l3.600-8H13v13h5v3H6v-3h5V6H5.400l3.600 8a4.500 4.500 0 0 1-9 0l3.600-8H3V4h8zM4.500 8.500 2 14h5zM19.500 8.500 17 14h5z', // scales, level
  sametime: 'M8 3a7 7 0 0 1 4 1.300A7 7 0 1 1 12 15.700 7 7 0 1 1 8 3zM8 5.500a4.500 4.500 0 1 0 2.200 8.400 7 7 0 0 1 0-7.800A4.500 4.500 0 0 0 8 5.500zM16 5.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM5 19h14v2.500H5z', // the same clock twice
  sevens: 'M0 7h7v2.500L4 18H1l3-8H0zM8.500 4h7v2.700L12.300 18h-3.300l3.200-11H8.500zM17 7h7v2.500L21 18h-3l3-8h-4z', // 777
  sameskin: 'M12 1a8.500 8.500 0 0 1 5.500 15h-11A8.500 8.500 0 0 1 12 1zM9 6.400a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM15 6.400a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM7.800 13.600l1.700.9a2.900 2.900 0 0 1 5 0l1.700-.9a4.800 4.800 0 0 0-8.400 0zM5.500 17.500h13l2 5.500h-17z', // a snow globe with a sad face
  wildlife_menace: 'M8 10 6 7 1 5V2l2 1.500L4 0h2l.5 4.500L9 8h6l2.500-3.500L18 0h2l1 3.500L23 2v3l-5 2-2 3 4-1v2l-3 2-2 7-1.500 3h-3L9 20l-2-7-3-2V9zM9.500 13v2h1.500v-2zM13 13v2h1.500v-2z', // a deer's head
  dead_heat: 'M1 8l2.7 2.3L6 6.5l2.3 3.8L11 8l-1 9H2zM13 8l2.7 2.3L18 6.5l2.3 3.8L23 8l-1 9h-8z', // two crowns: a shared win
  silver_lining: 'M7 22a5 5 0 0 1-.6-9.960A6.500 6.500 0 0 1 18.900 13 4.550 4.550 0 0 1 18.500 22zM11 0h2v4h-2zM3.200 4.600l1.400-1.400 2.900 2.900-1.400 1.400zM19.400 3.200l1.400 1.400-2.900 2.900-1.400-1.400z', // light from behind a cloud
  contributor: 'M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2zM8.5 18.5h7V20h-7zM10 21h4v1.5h-4z', // a light bulb: their idea is in the game
};
/** … and a few of their own. */
const ICON: Record<string, string> = {
  moon_landing: 'M21 14.5A9.5 9.5 0 1 1 9.5 3a7.5 7.5 0 0 0 11.5 11.5z',
  astronaut: 'M12 0c4 3 5 7 5 11l4 4v5l-6-2H9l-6 2v-5l4-4c0-4 1-8 5-11zM12 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  flawless: STAT_ICON.skins,
  gladiator: 'M12 1c6 0 9 4 9 9v11l-6 2v-9l3-3H6l3 3v9l-6-2V10c0-5 3-9 9-9zM11 13h2v9h-2z', // a helmet
  knockout_king: 'M2 4l5.500 5L12 1l4.500 8L22 4l-2 12H4zM4 18h16v4H4z',
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A title's emblem (an SVG path, 24×24, even-odd). */
export const titleIcon = (t: Title): string => ICON[t.id] ?? STAT_ICON[t.stat];

/** The title's badge as HTML ('' for no title). locked: greyed out, not earned yet. hint: hovering says how it's earned. */
export function titleTag(title: Title | string | null | undefined, locked = false, hint = false): string {
  const t = typeof title === 'object' ? title : TITLES.find((x) => x.id === title);
  if (!t) return '';
  if (hint) watchTips();
  return `<mark class="tt ${t.rarity} t-${t.id}${locked ? ' locked' : ''}"${hint ? ` data-tip="${t.id}"` : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${titleIcon(t)}"/></svg>${esc(t.name)}</mark>`;
}

/** The flame next to a supporter's name ('' for everyone else). */
export const supporterMark = (on: boolean | undefined): string =>
  on ? '<i class="sup" role="img" aria-label="Supporter" title="Supporter"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="a" d="M12.6 1c.9 4.3 7.4 7 7.4 13.6A7.9 7.9 0 0 1 12 22.8a7.9 7.9 0 0 1-8-8.2c0-3.4 2-5.6 3-8.6 1.6.9 2.5 2.2 2.8 3.9C11.500 7.700 12.800 5 12.600 1z"/><path class="b" d="M12.300 11c.5 2.300 3.500 3.500 3.500 6.500a3.800 3.800 0 0 1-7.600 0c0-1.800 1-2.700 1.500-4.200.9.5 1.300 1.100 1.500 1.900.7-1 1.300-2.300 1.100-4.200z"/></svg></i>' : '';
