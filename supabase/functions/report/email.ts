// The daily analytics email: turns daily_report() (supabase/report.sql) into HTML. No Deno or Node
// APIs, so the Edge Function sends it and scripts/report.ts can preview it. Email clients only keep
// tables and inline styles, so the bars are table cells. Player names and feedback are untrusted:
// everything from the database goes through esc().

/* eslint-disable @typescript-eslint/no-explicit-any */
type R = any;

const INK = '#14213d', SUB = '#5c6680', LINE = '#e3e7ef', BAR = '#257de0', BAR_DIM = '#b6d5f8', UP = '#1a7f37', DOWN = '#c0392b';
const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v: unknown) => Math.round(Number(v) || 0).toLocaleString('en-US');
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((100 * a) / b)}%` : '–');
const t3 = (v: number) => (Number(v) || 0).toFixed(3);
const day = (iso: string, long = false) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: long ? 'long' : 'short', month: long ? 'long' : 'short', day: 'numeric' });
const titleName = (id: string) => id.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** "▲ 12%" against an earlier value, green up / red down. */
function change(now: number, then: number | undefined, label: string): string {
  if (!then) return '';
  const d = Math.round((100 * (now - then)) / then);
  const color = d > 0 ? UP : d < 0 ? DOWN : SUB;
  return `<div style="font-size:12px;color:${color}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)}% <span style="color:${SUB}">${label}</span></div>`;
}

function tile(label: string, value: string, sub = ''): string {
  return `<td style="padding:10px 12px;border:1px solid ${LINE};border-radius:8px;vertical-align:top;width:33%">
    <div style="font-size:12px;color:${SUB};text-transform:uppercase;letter-spacing:.04em">${label}</div>
    <div style="font-size:24px;font-weight:700;color:${INK};margin:2px 0">${value}</div>${sub}</td>`;
}
const tiles = (cells: string[]) =>
  `<table role="presentation" width="100%" cellspacing="6" cellpadding="0" style="border-collapse:separate">${[0, 3]
    .filter((i) => cells[i])
    .map((i) => `<tr>${cells.slice(i, i + 3).join('')}</tr>`)
    .join('')}</table>`;

const h2 = (s: string) => `<h2 style="font-size:16px;color:${INK};margin:26px 0 8px;padding-top:14px;border-top:2px solid ${LINE}">${s}</h2>`;
const p = (s: string) => `<p style="margin:4px 0;color:${INK};font-size:14px;line-height:1.45">${s}</p>`;
const note = (s: string) => `<p style="margin:4px 0 0;color:${SUB};font-size:12px">${s}</p>`;

/** Rows of label · bar · value, the bar's length against the biggest value. */
function bars(rows: { label: string; value: number; text?: string; dim?: boolean }[]): string {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;color:${INK}">${rows
    .map((r) => {
      const w = Math.max(1, Math.round((100 * r.value) / max));
      return `<tr><td style="padding:3px 8px 3px 0;white-space:nowrap;width:1%">${r.label}</td>
        <td style="padding:3px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
          <td width="${w}%" style="background:${r.dim ? BAR_DIM : BAR};height:14px;border-radius:0 4px 4px 0;font-size:0">&nbsp;</td><td style="font-size:0">&nbsp;</td></tr></table></td>
        <td style="padding:3px 0 3px 8px;white-space:nowrap;text-align:right;width:1%">${r.text ?? n(r.value)}</td></tr>`;
    })
    .join('')}</table>`;
}

/** The top 10, checked for slow motion (seconds the server's clock counted beyond the skiing) and for keys faster than hands.
 * Limits: the top 15s of Dec 26 to 31, 2026 had at most 4.7 changes a second and 12% taps of 1 or 2 ticks; slow motion at half speed doubles the changes. */
export function fairPlay(rows: R[]): string[] {
  if (!rows.length) return [];
  const seen = rows.map((x) => {
    const i = x.inputs as number[], from: Record<number, number> = {}, holds: number[] = [];
    let t = 0;
    for (let k = 0; k < i.length; k += 2) {
      for (const b of [1, 2, 4, 8]) {
        if (i[k] & b) from[b] ??= t;
        else if (from[b] !== undefined) { holds.push(t - from[b]); delete from[b]; }
      }
      t += i[k + 1];
    }
    const perSec = i.length / 2 / Math.max(1, t / 60), taps = holds.length ? holds.filter((h) => h <= 2).length / holds.length : 0;
    const why = [x.extra > 2.5 ? `took ${Number(x.extra).toFixed(1)} s longer than the run (paused, or slowed down)` : '', perSec > 6.5 ? `${perSec.toFixed(1)} key changes a second` : '', taps > 0.3 ? `${Math.round(taps * 100)}% of the presses under 0.04 s` : ''].filter(Boolean);
    return { x, why };
  });
  const odd = seen.filter((s) => s.why.length), timed = rows.filter((x) => x.extra !== null && x.extra !== undefined).length;
  return [h2('Fair play: the top 10'),
    odd.length ? table(['#', 'Player', 'Time', 'Look at'], odd.map(({ x, why }) => [String(x.rank), esc(x.name), t3(x.time), why.join(', ')])) : p('Nothing odd.'),
    note(`${timed} of ${rows.length} timed by the server's clock. A pause looks the same as slow motion, so watch the replay before doing anything.`)];
}

function table(head: string[], rows: string[][], right: number[] = []): string {
  const cell = (s: string, i: number, th = false) =>
    `<${th ? 'th' : 'td'} style="padding:4px 8px 4px 0;text-align:${right.includes(i) ? 'right' : 'left'};${th ? `color:${SUB};font-weight:600;font-size:12px;` : ''}border-bottom:1px solid ${LINE}">${s}</${th ? 'th' : 'td'}>`;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;color:${INK};border-collapse:collapse">
    <tr>${head.map((h, i) => cell(h, i, true)).join('')}</tr>${rows.map((r) => `<tr>${r.map((c, i) => cell(c, i)).join('')}</tr>`).join('')}</table>`;
}

export function subject(r: R): string {
  const pl = r.players ?? {};
  return `Schussle ${day(r.day)}: ${n(pl.total)} players (${n(pl.returning)} back, ${n(pl.new)} new), ${n(r.runs?.runs)} runs`;
}

export function email(r: R): string {
  const pl = r.players ?? {}, runs = r.runs ?? {}, play = r.play ?? {}, med = r.medals, money = r.money ?? {}, coins = r.coins ?? {};
  const trend: { day: string; players: number; new: number; runs: number }[] = r.trend ?? [];
  const at = (offset: number) => trend.find((t) => t.day === new Date(Date.parse(`${r.day}T12:00:00Z`) - offset * 864e5).toISOString().slice(0, 10));
  const prev = at(1), week = at(7);
  const cur = (cents: number) => `$${(cents / 100).toFixed(2)}`;
  const f = r.funnel ?? {};
  const out: string[] = [];

  out.push(`<div style="font-size:12px;color:${SUB};text-transform:uppercase;letter-spacing:.06em">Schussle daily report</div>
    <h1 style="font-size:22px;color:${INK};margin:2px 0 4px">${day(r.day, true)}</h1>
    ${note('Game day, midnight to midnight US Eastern. Runs on past mountains count on the day they were skied.')}`);

  // The headline numbers.
  out.push(tiles([
    tile('Players', n(pl.total), change(pl.total, prev?.players, 'vs day before') + change(pl.total, week?.players, 'vs a week ago')),
    tile('Returning', n(pl.returning), `<div style="font-size:12px;color:${SUB}">${pct(pl.returning, pl.total)} of players</div>`),
    tile('New', n(pl.new), change(pl.new, prev?.new, 'vs day before')),
    tile('Runs', n(runs.runs), change(runs.runs, prev?.runs, 'vs day before')),
    tile('Hours skied', String(runs.hours ?? 0), `<div style="font-size:12px;color:${SUB}">median ${runs.median_minutes ?? 0} min a player</div>`),
    tile('Revenue', cur(money.revenue ?? 0), `<div style="font-size:12px;color:${SUB}">${n(money.sales)} sale${money.sales === 1 ? '' : 's'} · ${cur(money.revenue_all ?? 0)} all time</div>`),
  ]));

  // Things to read first.
  const fb: R[] = r.feedback ?? [], rep: R[] = r.reports ?? [];
  if (fb.length || rep.length) {
    out.push(h2(`To read (${fb.length} feedback, ${rep.length} reported name${rep.length === 1 ? '' : 's'})`));
    for (const m of fb)
      out.push(`<div style="border-left:3px solid ${BAR};padding:4px 10px;margin:8px 0;font-size:14px;color:${INK}">
        <b>${esc(m.kind)}</b> <span style="color:${SUB}">#${esc(m.id)}${m.contact ? ` · reply to ${esc(m.contact)}` : ''}</span><br>${esc(m.message).replace(/\n/g, '<br>')}</div>`);
    if (rep.length) out.push(p(`Reported: ${rep.map((x) => `<b>${esc(x.name)}</b> (${n(x.n)})`).join(', ')}. Check with <code>npm run reports</code>.`));
  }
  if (r.feedback_open) out.push(note(`${n(r.feedback_open)} feedback message${r.feedback_open === 1 ? '' : 's'} not marked done (<code>npm run feedback</code>).`));

  // Coming back.
  out.push(h2('Coming back'));
  out.push(bars([
    { label: "Yesterday's players back", value: pl.back_from_yesterday, text: `${n(pl.back_from_yesterday)} of ${n(pl.yesterday)} · ${pct(pl.back_from_yesterday, pl.yesterday)}` },
    { label: "Yesterday's new players back", value: pl.new_yesterday_back, text: `${n(pl.new_yesterday_back)} of ${n(pl.new_yesterday)} · ${pct(pl.new_yesterday_back, pl.new_yesterday)}` },
    { label: 'New a week ago, back today', value: pl.new_week_ago_back, text: `${n(pl.new_week_ago_back)} of ${n(pl.new_week_ago)} · ${pct(pl.new_week_ago_back, pl.new_week_ago)}` },
  ].map((x, i) => ({ ...x, value: Math.round((100 * x.value) / Math.max(1, [pl.yesterday, pl.new_yesterday, pl.new_week_ago][i])) })))); // bars show the share
  out.push(p(`Played in the last 7 days: <b>${n(pl.weekly)}</b> · last 30 days: <b>${n(pl.monthly)}</b> · ever: <b>${n(pl.all_time)}</b> · saved accounts: <b>${n(r.accounts?.saved)}</b>`));

  // The last two weeks.
  out.push(h2('Last 14 days'));
  out.push(table(['Day', 'Players', 'New', 'Back', 'Runs'], trend.slice().reverse().map((t) => [
    t.day === r.day ? `<b>${day(t.day)}</b>` : day(t.day), n(t.players), n(t.new), n(t.players - t.new), n(t.runs),
  ]), [1, 2, 3, 4]));
  out.push(`<div style="height:8px"></div>` + bars(trend.map((t) => ({ label: day(t.day), value: t.players, dim: t.day !== r.day }))));

  // From opening the game to playing a lot.
  out.push(h2('From opening to hooked'));
  const open = f.open ?? 0;
  out.push(bars([
    ['Opened the game', 'open'], ['Started a race', 'race_start'], ['Finished a race', 'race_finish'], ['5+ runs', 'race_5'], ['10+ runs', 'race_10'],
  ].map(([label, k]) => ({ label, value: f[k] ?? 0, text: `${n(f[k])} · ${pct(f[k] ?? 0, open)}` }))));
  if (f.bunny_start) out.push(note(`Bunny hill: ${n(f.bunny_start)} started, ${n(f.bunny_done)} finished (${pct(f.bunny_done, f.bunny_start)}).`));

  const un = r.unnamed ?? {};
  if (un.players) out.push(p(`Without a name: <b>${n(un.players)}</b> players skied <b>${n(un.runs)}</b> runs (${n(un.finishes)} finished, ${un.hours} hours). They aren't in the numbers above.`));

  // Where they came from.
  const dev = r.devices ?? {}, devTotal = Object.values(dev).reduce((a: number, b) => a + Number(b), 0);
  out.push(h2('Where they came from'));
  out.push(bars((r.sources ?? []).map((s: R) => ({ label: esc(s.src), value: s.n, text: `${n(s.n)} · ${pct(s.n, open)}` }))));
  out.push(p(`Devices: ${Object.entries(dev).map(([k, v]) => `${k === 'pc' ? 'computer' : esc(k)} <b>${pct(Number(v), devTotal)}</b>`).join(' · ')}`));

  // The race itself.
  out.push(h2('The race'));
  out.push(table(['#', 'Player', 'Time'], (r.board ?? []).map((b: R, i: number) => [String(i + 1), esc(b.name), t3(b.time)]), [2]));
  if (med)
    out.push(p(`Medals (${n(med.on_board)} on the board): gold ${Number(med.gold).toFixed(2)} s <b>${n(med.got_gold)}</b> (${pct(med.got_gold, med.on_board)}) · silver ${Number(med.silver).toFixed(2)} s <b>${n(med.got_silver)}</b> · bronze ${Number(med.bronze).toFixed(2)} s <b>${n(med.got_bronze)}</b>`));
  out.push(p(`Runs finished: <b>${play.finish_rate ?? 0}%</b> (the rest restarted or crashed out) · average finish ${play.avg_time ?? '–'} s · crashes a run ${play.crashes_per_run ?? 0} · finishes with a shortcut ${play.shortcut_rate ?? 0}% · top speed ${play.top_speed ?? 0} km/h · longest jump ${play.longest_air ?? 0} s`));
  out.push(p(`Median player: <b>${runs.median_runs ?? 0}</b> runs · ${n(runs.played_10)} played 10+ runs · ${n(runs.played_100)} played 100+`));
  out.push(table(['Most runs', 'Runs', 'Minutes'], (r.grinders ?? []).map((g: R) => [esc(g.name), n(g.runs), n(g.minutes)]), [1, 2]));
  const past = r.past ?? {};
  out.push(...fairPlay(r.checks ?? []));
  out.push(h2('Past mountains'));
  if (past.runs)
    out.push(p(`<b>${n(past.players)}</b> players (${pct(past.players, pl.total)}) · <b>${n(past.runs)}</b> runs · <b>${past.hours ?? 0}</b> hours · median ${past.median_minutes ?? 0} min a player`),
      table(['Mountain', 'Players', 'Runs', 'Finished', 'Minutes'], (past.days ?? []).map((d: R) => [day(d.day), n(d.players), n(d.runs), n(d.finishes), n(d.minutes)]), [1, 2, 3, 4]));
  else out.push(note('No runs on past mountains.'));
  const cal = r.calendar ?? {};
  if (cal.opened || cal.locked)
    out.push(p(`Calendar: <b>${n(cal.opened)}</b> opened it, <b>${n(cal.skied)}</b> of them skied a past mountain · <b>${n(cal.locked)}</b> picked a locked one, <b>${n(cal.pack)}</b> went on to the supporter pack`));

  // Live knockout.
  const lv = r.live ?? {};
  if (lv.matches || lv.waits) {
    out.push(h2('Live knockout'));
    out.push(p(`<b>${n(lv.matches)}</b> matches (${n(lv.private)} private, ${n(lv.with_bots)} with bots) · <b>${lv.people ?? 0}</b> real people in each on average, at most ${n(lv.most)} · median ${lv.minutes ?? 0} min`));
    out.push(p(`<b>${n(lv.players)}</b> players (${pct(lv.players, pl.total)} of everyone) · ${n(lv.first)} for the first time · <b>${n(lv.again)}</b> played more than once (${pct(lv.again, lv.players)})${
      lv.yesterday ? ` · <b>${n(lv.back)}</b> of yesterday's ${n(lv.yesterday)} came back (${pct(lv.back, lv.yesterday)})` : ''} · ${n(lv.all_time)} ever`));
    out.push(p(`Queue: <b>${n(lv.waits)}</b> times · median wait ${n(lv.wait)} s · <b>${n(lv.gave_up)}</b> gave up (${pct(lv.gave_up, lv.waits)})${lv.gave_up ? `, after ${n(lv.gave_up_after)} s` : ''}`));
    const fl = lv.fills ?? {};
    out.push(p(`Started with only 2 people: <b>${n(lv.two)}</b> · Joined a running match: <b>${n(fl.n)}</b> times${fl.n ? ` (${n(fl.people)} players, ${n(fl.matches)} matches), in ${(fl.joined ?? []).map((x: R) => `round ${x.round}: ${n(x.n)}`).join(', ')}` : ''}`));
    if (fl.n) out.push(p(`Of those: <b>${n(fl.won)}</b> won · <b>${n(fl.out_at_once)}</b> out in their first round (${pct(fl.out_at_once, fl.n)}) · ${n(fl.gone)} left or lost connection · ${n(fl.no_finish)} never finished a run · ${fl.rounds ?? 0} rounds each on average · median wait ${n(lv.wait_fill)} s${lv.wait_new != null ? `, against ${n(lv.wait_new)} s for a new match` : ''}`));
    out.push(p(`Trouble, of ${n(lv.seats)} seats: <b>${n(lv.lost)}</b> lost connection or closed the game (${pct(lv.lost, lv.seats)}) · ${n(lv.left)} pressed Leave (${pct(lv.left, lv.seats)}) · <b>${n(lv.no_finish)}</b> never finished a run (${pct(lv.no_finish, lv.seats)}) · median ${n(lv.tries)} tries`));
    out.push(p(`${n(lv.messages)} chat messages · ${n(lv.friends)} friend requests from a match · ${n(lv.party)} seats with friends · ${n(lv.pieces)} Grim pieces and ${n(lv.coins)} coins won`));
    if ((lv.top ?? []).length) out.push(table(['Most matches', 'Matches', 'Won'], lv.top.map((x: R) => [esc(x.name), n(x.n), n(x.won)]), [1, 2]));
    if ((lv.hours ?? []).length) out.push(note('Matches by hour (US Eastern)'), bars(lv.hours.map((x: R) => ({ label: `${x.h % 12 || 12} ${x.h < 12 ? 'am' : 'pm'}`, value: x.n }))));
    if ((lv.days ?? []).length > 1) out.push(table(['Day', 'Matches', 'Players'], lv.days.map((x: R) => [day(x.day), n(x.matches), n(x.players)]), [1, 2]));
  }

  // Patch notes: who saw them, for how long.
  const notes: R[] = r.notes ?? [];
  if (notes.length) {
    out.push(h2('Patch notes'));
    out.push(table(['Note', 'New today', 'Seen by', 'Median time', 'Reached the end', 'Got it'], notes.map((x) => [
      day(x.note.slice(0, 10)), n(x.today), `${n(x.seen)}${x.due ? ` of ${n(x.due)}` : ''}`, `${x.median_seconds} s`, x.scrollable ? pct(x.reached, x.scrollable) : '–', pct(x.ok, x.seen)]), [1, 2, 3, 4, 5]));
    out.push(note('Seen by: of the players who were around before the note and have opened the game since. Reached the end: only counts players who had to scroll. Counting began Dec 23, after most players had seen that day\'s note.'));
  }

  // The economy.
  out.push(h2('Coins and cases'));
  out.push(bars(Object.entries(coins.by_kind ?? {}).sort((a, b) => Number(b[1]) - Number(a[1])).map(([k, v]) => ({ label: esc(k), value: Number(v) }))));
  out.push(p(`Earned <b>${n(coins.earned)}</b> · spent <b>${n(coins.spent)}</b> · held by everyone ${n(coins.held)} · quests done ${n(coins.quests_done)}`));
  const cases = r.cases ?? {}, rar = cases.by_rarity ?? {};
  out.push(p(`Cases opened: <b>${n(cases.opened)}</b> (${['common', 'rare', 'epic', 'legendary'].filter((k) => rar[k]).map((k) => `${n(rar[k])} ${k}`).join(', ') || 'none'})`));
  out.push(p(`Streak rewards given: ${n(r.streaks?.given)}${r.streaks?.longest ? ` · longest streak ${n(r.streaks.longest)} days` : ''}`));
  if ((r.titles ?? []).length) out.push(p(`Titles worn most: ${r.titles.map((t: R) => `${esc(titleName(t.title))} (${n(t.n)})`).join(', ')}`));

  out.push(`<p style="margin:28px 0 0;color:${SUB};font-size:12px">Sent every night at 12:30 am ET by the report function (supabase/functions/report). Players counts devices and accounts that skied at least one run.</p>`);

  return `<!DOCTYPE html><html><body style="margin:0;background:#f4f6fa"><div style="max-width:620px;margin:0 auto;padding:20px 16px;background:#ffffff;font-family:${FONT}">${out.join('\n')}</div></body></html>`;
}
