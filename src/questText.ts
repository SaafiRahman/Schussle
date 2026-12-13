// What a daily quest says. Separate from quests.ts so the script that picks them can use it too.
/** What a quest counts, over all of today's runs (see day_stats in schema.sql). */
export type QuestStat = 'runs' | 'clean' | 'nobrake' | 'air' | 'airtotal' | 'speed' | 'shortcuts' | 'medal';

export function questText(stat: QuestStat, goal: number): string {
  switch (stat) {
    case 'runs': return `Finish ${goal} runs`;
    case 'clean': return goal === 1 ? 'Finish with no crash or reset' : `Finish ${goal} runs with no crash or reset`;
    case 'nobrake': return 'Finish without ever braking';
    case 'air': return `Jump for ${(goal / 10).toFixed(1)} seconds`;
    case 'airtotal': return `Spend ${goal} seconds in the air`;
    case 'speed': return `Reach ${goal} km/h`;
    case 'shortcuts': return goal === 1 ? 'Take a shortcut' : `Take ${goal} different shortcuts`;
    case 'medal': return `Win a ${['bronze', 'silver', 'gold'][goal - 1] ?? 'bronze'} medal`;
    default: return '';
  }
}

/** How far along you are, e.g. "2 / 3" ('' where a number says nothing). */
export function questProgress(stat: QuestStat, have: number, goal: number): string {
  if (stat === 'medal' || goal === 1) return '';
  const n = Math.min(have, goal);
  return stat === 'air' ? `${(n / 10).toFixed(1)} / ${(goal / 10).toFixed(1)}` : `${n} / ${goal}`;
}
