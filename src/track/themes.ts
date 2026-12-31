// The day's character (generator 16+), as shown in the menu.
import type { ThemeId } from './types.ts';

export const THEME_LABELS: Record<ThemeId, string> = {
  classic: 'Classic',
  speed: 'Downhill',
  switchbacks: 'Switchbacks',
  giantslalom: 'Giant Slalom',
  technical: 'Technical',
  freeride: 'Freeride',
  forest: 'Forest Trail',
  bobsled: 'Bobsled',
  redwood: 'Redwood Forest',
  halfpipe: 'Halfpipe',
  terraces: 'Terraces',
  chaos: 'Chaos',
};
