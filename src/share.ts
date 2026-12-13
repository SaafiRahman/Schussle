// Share a run: the phone's share sheet, or a copied link on a computer. The link (/?race=Name)
// opens today's mountain with that skier's ghost to race (see main.ts).
import { MEDAL_NAME, type Medal } from './medals.ts';

const SITE = 'https://schussle.com/';

export interface ShareRun {
  mountain: string;
  time: number;
  medal: Medal | null;
  standing: { rank: number; total: number } | null;
  name: string; // '' = not on the board, so there's no ghost to race
}

export const raceLink = (name: string) => (name ? `${SITE}?race=${encodeURIComponent(name)}` : SITE);

export function shareText(r: ShareRun): string {
  const extras = [r.medal ? `${MEDAL_NAME[r.medal].toLowerCase()} medal` : '', r.standing ? `#${r.standing.rank} of ${r.standing.total}` : ''].filter(Boolean).join(', ');
  return `I skied ${r.mountain} in ${r.time.toFixed(2)}${extras ? ` (${extras})` : ''}. ${r.name ? 'Race my ghost:' : 'Beat my time:'}`;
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
  const text = shareText(r), url = raceLink(r.name);
  if (typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text, url });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  return (await copy(`${text} ${url}`)) ? 'copied' : 'failed';
}
