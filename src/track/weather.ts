// The day's weather, for any track file (older files only had a single "twist").
import type { Track, Weather } from './types.ts';

export function weatherOf(track: Track): Weather {
  return track.settings.weather ?? { snowfall: 'none', fog: track.settings.twist === 'fog', night: track.settings.twist === 'night' };
}

/** Short label, e.g. "blizzard + night"; '' on a clear day. */
export function weatherLabel(w: Weather): string {
  const parts: string[] = [];
  if (w.snowfall !== 'none') parts.push(w.snowfall);
  if (w.thunder) parts.push('thunderstorm');
  else if (w.rain) parts.push('rain');
  if (w.wind) parts.push('wind');
  if (w.fog) parts.push('fog');
  if (w.night) parts.push('night');
  return parts.join(' + ');
}

export const isClear = (w: Weather): boolean => w.snowfall === 'none' && !w.fog && !w.night && !w.rain;
