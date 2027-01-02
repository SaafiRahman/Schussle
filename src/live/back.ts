// The way back into a match you dropped out of (the tab closed, the game crashed, or it never loaded). The server keeps
// your place for LIVE.keepPlace seconds after it last heard from you; the menu offers a button that long (menu.ts).
import { LIVE } from '../config.ts';

const KEPT = 'skidle.match'; // (for every tab: you may come back in a new one)
interface Kept { room: string; at: number; /* when the server last heard from you */ closed?: boolean /* that page is gone */ }

function read(): Kept | null {
  try {
    const k = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Kept | null;
    return k && /^[A-Z0-9]{5}$/.test(k.room) && Number.isFinite(k.at) ? k : null;
  } catch {
    return null;
  }
}
function write(k: Kept | null): void {
  try {
    if (k) localStorage.setItem(KEPT, JSON.stringify(k));
    else localStorage.removeItem(KEPT);
  } catch {
    /* storage blocked: no button, that's all */
  }
}
/** You're in this match, and the server just heard from you. */
export const keepMatch = (room: string): void => write({ room, at: Date.now() });
/** Let in, but not playing yet: the page may still fail to load. (Coming back doesn't start the time again: only skiing does.) */
export const joinedMatch = (room: string): void => {
  if (read()?.room !== room) write({ room, at: Date.now(), closed: true });
};
/** You left it yourself, you're out, or it's over: nothing to go back to. */
export const dropMatch = (room: string): void => {
  if (read()?.room === room) write(null);
};
/** The page is closing in the middle of it. */
export const closeMatch = (room: string): void => {
  const k = read();
  if (k?.room === room) write({ ...k, closed: true });
};
/** The match you can still get back into, and for how many seconds. Not one that's being played in another tab. */
export function lostMatch(): { room: string; left: number } | null {
  const k = read();
  if (!k) return null;
  const ago = (Date.now() - k.at) / 1000, left = LIVE.keepPlace - ago;
  if (left <= 0 || ago < -5) return write(null), null;
  return k.closed || ago > LIVE.lostAfter ? { room: k.room, left } : null;
}
