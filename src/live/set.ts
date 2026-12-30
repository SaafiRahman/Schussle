// The skins you win in live matches (LIVE_SET in config.ts): the row of pieces with how far you are, and the one you just got.
import { LIVE_SET } from '../config.ts';
import { LIVE_ITEMS } from '../cosmetics.ts';
import type { LiveSet } from '../net/online.ts';
import { trailPic } from '../trailShapes.ts';
import { partThumb } from '../render/thumbs.ts';

const pic = (key: string) => {
  const [cat, item] = key.split('.');
  return cat === 'trail' ? `<div class="ls-trail">${trailPic({ item, colour: null }).replace(/<div class="trail-bar"[^>]*><\/div>/, '').replace('0 0 150 56', '18 4 78 50')}</div>` : `<img alt="" data-piece="${key}" />`;
};
/** Every piece: yours, the next one, and the rest in shadow. gain: points you just got (the bar fills by that much). */
export function setRow(s: LiveSet, gain = 0): string {
  if (!LIVE_ITEMS.length) return '';
  const n = LIVE_ITEMS.length, full = s.had >= n, to = Math.min(1, s.points / s.of) * 100, from = Math.max(0, to - (gain / s.of) * 100);
  return `<div class="live-set"><div class="ls-top"><b>${LIVE_SET.name} set</b><span>${full ? 'Complete!' : `${s.had} of ${n}`}</span></div>
    <ol style="--n:${n}">${LIVE_ITEMS.map((p, i) => `<li class="${i < s.had ? 'got' : i === s.had ? 'next' : ''}" title="${LIVE_SET.name} ${p.cat.name.toLowerCase()}">${pic(p.key)}</li>`).join('')}</ol>
    ${full ? '' : `<div class="ls-bar" style="--from:${from.toFixed(1)}%;--to:${to.toFixed(1)}%"><i></i></div><p>${gain ? `<b>+${gain}</b> · ` : ''}${s.points} of ${s.of} to the ${LIVE_ITEMS[s.had].cat.name.toLowerCase()} · a win gives it at once</p>`}</div>`;
}
/** The piece a match just gave. */
export function pieceCard(key: string): string {
  const p = LIVE_ITEMS.find((x) => x.key === key);
  return p ? `<div class="live-piece">${pic(key)}<div><span>New skin</span><b>${LIVE_SET.name} ${p.cat.name.toLowerCase()}</b></div></div>` : '';
}
/** Draws the pictures in there. */
export function drawPieces(el: HTMLElement): void {
  for (const img of el.querySelectorAll<HTMLImageElement>('img[data-piece]:not([src])')) {
    const p = LIVE_ITEMS.find((x) => x.key === img.dataset.piece);
    if (p) void partThumb(p.cat.id, p.item.id, p.cat.materials, null, null).then((url) => (img.src = url));
  }
}
