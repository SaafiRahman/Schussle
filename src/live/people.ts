// A player's line in the lists of a live match.
import type { LivePlayer } from '../net/online.ts';
import { titleTag } from '../titleTag.ts';
import { colourOf } from './skiers.ts';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** After a bot's name, everywhere (user, 2026-12-30: they're never passed off as people). */
export const botMark = (p: LivePlayer): string => (p.bot ? '<mark class="bot">Bot</mark>' : '');
/** Adding someone, at the end of their line (their game says when: LivePlayer.friend). */
const FRIEND = { none: 'Add friend', asked: 'Accept', sent: 'Asked', friends: 'Friends' };
export const friendBtn = (p: LivePlayer): string => (!p.friend ? '' : p.friend === 'none' || p.friend === 'asked'
  ? `<button class="live-add" data-a="friend" data-name="${esc(p.name)}" type="button" aria-label="${FRIEND[p.friend]}: ${esc(p.name)}">${FRIEND[p.friend]}</button>` : `<span class="live-add">${FRIEND[p.friend]}</span>`);
export const who = (p: LivePlayer) => `<i style="background:${p.me ? 'var(--yellow)' : css(colourOf(p.i))}"></i><b>${esc(p.name)}</b>${botMark(p)}${titleTag(p.title)}`;
