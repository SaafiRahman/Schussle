// Share a run: the phone's share sheet, or a copied link on a computer. The link (/?race=Name)
// opens today's mountain with that skier's ghost to race (see main.ts).
import { UI } from './config.ts';
import type { Medal } from './medals.ts';

const SITE = 'https://schussle.com/';

export interface ShareRun {
  date: string; // the mountain's day, YYYY-MM-DD
  mountain: string;
  time: number;
  medal: Medal | null;
  standing: { rank: number; total: number } | null;
  name: string; // '' = not on the board, so there's no ghost to race
  code: string | null; // goes in the link: lets whoever gets it race this ghost (share_code in schema.sql)
}

export const raceLink = (name: string, code: string | null = null) => (name ? `${SITE}?race=${encodeURIComponent(name)}${code ? `&k=${code}` : ''}` : `${SITE}?ref=share`);

const MEDAL_EMOJI: Record<Medal, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };

/** A few short lines, like other daily games' results, so it reads well in a chat or a post. */
export function shareText(r: ShareRun): string {
  const day = new Date(`${r.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return [
    `Schussle · ${day}`,
    `⛷️ ${r.mountain} in ${r.time.toFixed(UI.timeDecimals)} s${r.medal ? ` ${MEDAL_EMOJI[r.medal]}` : ''}`,
    ...(r.standing ? [`🏁 #${r.standing.rank} of ${r.standing.total} today`] : []),
    r.name ? 'Race my ghost:' : 'Beat my time:',
  ].join('\n');
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // In-app browsers often block the clipboard: the old way.
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;opacity:0;user-select:text;-webkit-user-select:text';
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

/** 'shared' also covers closing the share sheet (nothing more to say then). */
export async function shareRun(r: ShareRun): Promise<'shared' | 'copied' | 'failed'> {
  const text = shareText(r), url = raceLink(r.name, r.code);
  if (typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text, url });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  return (await copy(`${text}\n${url}`)) ? 'copied' : 'failed';
}
