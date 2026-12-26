// What the Discord posts say. No imports and nothing sent from here, so scripts/discord.ts can show a post first.
export interface Daily {
  day: string;
  finishers: number;
  totals: { played: number; fresh: number; attempts: number; crashes: number };
  top: { name: string; time: number }[];
}
export interface Mountain {
  date: string;
  name: string;
  settings?: { weather?: { snowfall?: string; fog?: boolean; night?: boolean } };
  medals?: { gold: number; silver: number; bronze: number };
}

const PLAY = 'https://schussle.com/?ref=discord';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8))}`;
const num = (n: number) => n.toLocaleString('en-US');
const some = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
/** Seconds as 31.442 or 1:02.345. */
export function clock(t: number, digits = 3): string {
  const unit = 10 ** digits, all = Math.round(t * unit), m = Math.floor(all / (60 * unit));
  const s = ((all - m * 60 * unit) / unit).toFixed(digits);
  return m ? `${m}:${s.padStart(digits + 3, '0')}` : s;
}
/** A player's name as plain text: nothing in it may turn into formatting or a link. */
export const plain = (name: string) => name.replace(/[\\*_~`|>#[\]()<:@-]/g, '\\$&');

function weather(m: Mountain): string {
  const w = m.settings?.weather;
  const on = [w?.night && 'night', w?.snowfall === 'blizzard' ? 'blizzard' : w?.snowfall === 'snow' && 'snowfall', w?.fog && 'fog'].filter(Boolean).join(', ');
  return on ? on[0].toUpperCase() + on.slice(1) : 'Clear skies';
}

/** Yesterday's podium and today's new mountain, as a webhook message. */
export function dailyPost(r: Daily, was: Mountain, now: Mountain) {
  const embeds: { title: string; description: string; color: number; url?: string }[] = [];
  if (r.top.length) {
    const rows = r.top.map((p, i) => `${['🥇', '🥈', '🥉'][i]} **${plain(p.name)}** ${clock(p.time)}${i ? ` (+${clock(p.time - r.top[0].time)})` : ''}`);
    const t = r.totals;
    const facts = [some(t.played, 'Schussler', 'Schusslers'), some(t.attempts, 'run', 'runs'), some(t.crashes, 'crash', 'crashes')].join(' · ');
    embeds.push({
      title: `${was.name}, ${short(r.day)}: final results`,
      description: [...rows, '', facts, ...(t.fresh ? [`${num(t.fresh)} skied for the first time. Welcome!`] : [])].join('\n'),
      color: 0xffc83d,
    });
  }
  const m = now.medals;
  embeds.push({
    title: `Today's mountain: ${now.name}`,
    url: PLAY,
    description: [weather(now), ...(m ? [`Gold ${clock(m.gold, 1)} · Silver ${clock(m.silver, 1)} · Bronze ${clock(m.bronze, 1)}`] : []), '', `**[Ski it now](${PLAY})**, until midnight US Eastern.`].join('\n'),
    color: 0x3da5ff,
  });
  return { username: 'Schussle', avatar_url: 'https://schussle.com/icon-192.png', embeds, allowed_mentions: { parse: [] as string[] } };
}

export interface Shared { id: number; name: string; time: number; code: string; rank: number; total: number; medal: 'gold' | 'silver' | 'bronze' | null }
/** A run a player posted from the game. The watch link works for good; the race link only until midnight. */
export function sharePost(r: Shared, day: string, mountain: string) {
  const part = (v: string) => encodeURIComponent(v).replace(/[()'!*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const who = part(r.name), k = part(r.code);
  const medal = r.medal ? ` ${{ gold: '🥇', silver: '🥈', bronze: '🥉' }[r.medal]}` : '';
  return {
    username: 'Schussle', avatar_url: 'https://schussle.com/icon-192.png', allowed_mentions: { parse: [] as string[] },
    embeds: [{
      title: `▶ Watch ${plain(r.name)} ski ${mountain}`,
      url: `https://schussle.com/?date=${day}&watch=${who}&k=${k}&ref=discord`,
      description: [`**${clock(r.time)}**${medal} · #${num(r.rank)} of ${num(r.total)} so far`, `[Race this ghost](https://schussle.com/?race=${who}&k=${k}) before midnight US Eastern`].join('\n'),
      color: 0x3da5ff,
      footer: { text: short(day) },
    }],
  };
}

const message = (embed: { title: string; description: string; color: number; url?: string }) =>
  ({ username: 'Schussle', avatar_url: 'https://schussle.com/icon-192.png', embeds: [embed], allowed_mentions: { parse: [] as string[] } });

export interface Lead { user: string; name: string; time: number; finishers: number; second: string | null; gap: number | null; before: number | null; own: boolean; open: boolean }
/** Someone took #1 (or got faster while holding it). */
export function leadPost(r: Lead, day: string, mountain: string) {
  const ahead = r.second && r.gap !== null ? `${clock(r.gap)} ahead of ${plain(r.second)}` : '';
  const watch = `https://schussle.com/?date=${day}&watch=${encodeURIComponent(r.name).replace(/[()'!*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}&ref=discord`;
  return message({
    title: r.own ? `${plain(r.name)} beat their own #1 time` : `${plain(r.name)} ${r.before === null ? 'leads' : 'just took #1'} on ${mountain}`,
    description: [`🥇 **${clock(r.time)}**${ahead ? ` · ${ahead}` : ''}`, `${r.open ? `[Watch the run](${watch}) · ` : ''}[Try to beat it](${PLAY})`].join('\n'),
    color: 0xffc83d,
  });
}

/** 11 pm Eastern: the top three as they stand. */
export function hourPost(r: Daily, mountain: string) {
  const rows = r.top.map((p, i) => `${['🥇', '🥈', '🥉'][i]} **${plain(p.name)}** ${clock(p.time)}${i ? ` (+${clock(p.time - r.top[0].time)})` : ''}`);
  return message({
    title: `One hour left on ${mountain}`,
    description: [...rows, '', `**[Take one more run](${PLAY})** before midnight US Eastern.`].join('\n'),
    color: 0xff7a1a,
  });
}

export interface Feedback { id: number; kind: string; message: string; name: string | null; contact: boolean }
/** Feedback from the game, for the private channel. */
export const feedbackPost = (f: Feedback) => message({
  title: `#${f.id} ${f.kind} from ${plain(f.name ?? 'someone without a name')}`,
  description: [plain(f.message).slice(0, 3500), '', f.contact ? 'They left a way to reach them: `npm run feedback`' : 'Answer it with `npm run feedback`'].join('\n'),
  color: 0x9b8cff,
});
