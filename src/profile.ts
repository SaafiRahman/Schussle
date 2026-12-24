// The profile screen: a skier's name and title, their outfit on the skier in the middle, medal
// counts, run stats and the titles they've earned. Yours (from the name pill / P) or anyone's
// (tap a name on the leaderboard). Made to look good in a screenshot.
import * as online from './net/online.ts';
import { CATEGORIES, cleanLoadout, defaultLoadout, trailCss, type Loadout } from './cosmetics.ts';
import { supporterMark, titleTag } from './titleTag.ts';
import { TITLES, listedTitles } from './titles.ts';
import { shortDate } from './track/names.ts';

export interface ProfileHooks {
  /** Your outfit right now (your own profile shows it). */
  myLoadout(): Loadout;
  /** Show this outfit on the preview skier (null = back to yours). */
  wear(l: Loadout | null): void;
  /** Ask to be friends, or accept (src/friends.ts). */
  addFriend(name: string): Promise<{ state: online.FriendState; say: string }>;
}

export interface ProfileUI {
  /** Fill the screen for a skier (null = you). */
  open(name: string | null): void;
  /** Whose profile is showing: true if yours. */
  readonly mine: boolean;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number | undefined) => Math.round(n ?? 0).toLocaleString('en-US');
/** 45s, 12m, 3h 05m */
export function playTime(sec: number | undefined): string {
  const s = Math.floor(sec ?? 0), m = Math.floor(s / 60);
  return s < 60 ? `${s}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60).toLocaleString('en-US')}h ${String(m % 60).padStart(2, '0')}m`;
}
function airtime(sec: number | undefined): string {
  const s = Math.floor(sec ?? 0);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

export function setupProfile(hooks: ProfileHooks): ProfileUI {
  const $ = (id: string) => document.getElementById(id)!;
  let mine = true;
  let token = 0;

  function head(name: string, title: string | null, since: string | null, supporter = false): void {
    $('profile-eyebrow').textContent = since ? `SCHUSSLER · SINCE ${shortDate(since).toUpperCase()}` : 'SCHUSSLER';
    const n = $('profile-name');
    n.innerHTML = esc(name) + supporterMark(supporter);
    n.classList.toggle('long', [...name].length > 9);
    $('profile-title').innerHTML = titleTag(title, false, true);
  }

  function trail(l: Loadout): void {
    const cat = CATEGORIES.find((c) => c.id === 'trail')!;
    $('profile-trail').setAttribute('style', `background:${trailCss(l.trail)}`);
    $('profile-trail-label').textContent = `${cat.items.find((i) => i.id === l.trail.item)?.name ?? 'Classic'} trail`;
  }

  function render(p: online.Profile): void {
    const st = p.stats ?? {};
    const m = p.medals ?? { gold: 0, silver: 0, bronze: 0 };
    const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

    // Medal shelf: three medals, the count under each (dimmed when none).
    const medal = (k: 'gold' | 'silver' | 'bronze', label: string) =>
      `<div class="pf-medal ${k}${m[k] ? ' won' : ''}"><i></i><b>${num(m[k])}</b><span>${label}</span></div>`;

    // Headline numbers: days, streak, and the best leaderboard result there is.
    const days = st.days ?? 0, streak = st.streak ?? 0;
    const third = (st.wins ?? 0) > 0 ? [num(st.wins), plural(st.wins!, 'Daily win', 'Daily wins')]
      : (st.podiums ?? 0) > 0 ? [num(st.podiums), plural(st.podiums!, 'Podium', 'Podiums')]
      : (st.top10 ?? 0) > 0 ? [num(st.top10), 'Top 10%']
      : [num(p.earned.length), plural(p.earned.length, 'Title', 'Titles')];
    const big = (v: string, label: string) => `<div class="pf-big"><b>${v}</b><span>${label}</span></div>`;

    const list = (rows: [string, string][]) => `<ul class="pf-records">${rows.map(([l, v]) => `<li><span>${l}</span><b>${v}</b></li>`).join('')}</ul>`;

    // Records: only the ones that have been set.
    const recs: [string, string][] = [];
    if (st.speed) recs.push(['Top speed', `${num(st.speed)} <small>km/h</small>`]);
    if (st.air) recs.push(['Longest jump', `${((st.air ?? 0) / 10).toFixed(1)} <small>s</small>`]);
    if (st.airtotal) recs.push(['Time in the air', airtime(st.airtotal)]);
    if (st.shortcuts) recs.push(['Shortcuts found', num(st.shortcuts)]);
    if (st.clean) recs.push(['Clean runs', num(st.clean)]);
    if (st.runs) recs.push(['Runs finished', num(st.runs)]);
    const records = recs.length
      ? list(recs)
      : `<p class="pf-empty">${mine ? 'Finish a run on today\'s mountain to start setting records.' : 'No records yet.'}</p>`;

    // Attempts (restarts too) and time on the slope: ever, and on today's mountain.
    const effort: [string, string][] = st.attempts
      ? [['Attempts', num(st.attempts)], ['Time skiing', playTime(st.playtime)], ['Attempts today', num(st.attemptsToday)], ['Time today', playTime(st.playtimeToday)]] : [];

    // Titles: the earned ones, and the closest one still to get.
    const earned = TITLES.filter((t) => p.earned.includes(t.id));
    const chips = earned.map((t) => titleTag(t, false, true)).join('');
    const next = TITLES.filter((t) => !t.secret && !p.earned.includes(t.id))
      .map((t) => ({ t, k: Math.min(1, (st[t.stat] ?? 0) / t.goal) }))
      .sort((a, b) => b.k - a.k || a.t.goal - b.t.goal)[0];
    const nextHtml = mine && next
      ? `<div class="pf-next"><div><span>Next</span><b>${esc(next.t.name)}</b><em>${esc(next.t.how)}</em></div><div class="bar"><i style="width:${Math.round(next.k * 100)}%"></i></div></div>`
      : '';

    $('profile-card').innerHTML =
      `<div class="pf-medals">${medal('gold', 'Gold')}${medal('silver', 'Silver')}${medal('bronze', 'Bronze')}</div>` +
      `<div class="pf-bigs">${big(num(days), plural(days, 'Day skied', 'Days skied'))}${big(num(streak), 'Best streak')}${big(third[0], third[1])}</div>` +
      (effort.length ? `<section><h3>Time on the mountain</h3>${list(effort)}</section>` : '') +
      `<section><h3>Records</h3>${records}</section>` +
      `<section><h3>Titles <span>${earned.length} / ${listedTitles(new Set(p.earned)).length}</span></h3>` +
      `<div class="pf-chips">${chips || '<span class="pf-empty">None yet</span>'}</div>${nextHtml}</section>`;
  }

  // Someone else's: a button to add them as a friend.
  let shown = '';
  const friendBtn = $('profile-friend') as HTMLButtonElement;
  function friend(state: online.FriendState | undefined): void {
    friendBtn.hidden = mine || state === undefined;
    friendBtn.disabled = state === 'friends' || state === 'sent';
    friendBtn.textContent = state === 'friends' ? 'FRIENDS ✓' : state === 'sent' ? 'REQUEST SENT' : state === 'asked' ? 'ACCEPT FRIEND' : 'ADD FRIEND';
  }
  friendBtn.addEventListener('click', async () => {
    const t = token;
    friendBtn.disabled = true;
    const r = await hooks.addFriend(shown);
    if (t !== token) return;
    if (r.state) return friend(r.state);
    friendBtn.disabled = false;
    friendBtn.textContent = r.say;
  });

  function message(text: string): void {
    $('profile-card').innerHTML = `<div class="pf-msg">${esc(text)}</div>`;
  }

  return {
    get mine() {
      return mine;
    },
    open(name) {
      const t = ++token;
      mine = name === null;
      const l = mine ? hooks.myLoadout() : defaultLoadout();
      hooks.wear(mine ? null : l);
      trail(l);
      head(name ?? 'You', null, null);
      $('profile-cta').hidden = !mine;
      friend(undefined);
      message('Loading…');
      void online.profile(name).then((p) => {
        if (t !== token) return;
        if (typeof p === 'string') {
          message(p === 'outdated' ? 'Profiles need the latest database update: run supabase/schema.sql in Supabase.'
            : p === 'offline' ? "Can't reach the server right now."
            : mine ? 'Pick a name on the leaderboard to get a profile: your medals, stats and titles show up here.' : 'No Schussler by that name.');
          return;
        }
        mine = p.me;
        $('profile-cta').hidden = !mine;
        head(p.name, p.title, p.since, p.supporter);
        shown = p.name;
        friend('friend' in p ? p.friend : undefined);
        if (!mine) {
          const theirs = cleanLoadout(p.loadout) ?? defaultLoadout();
          hooks.wear(theirs);
          trail(theirs);
        }
        render(p);
      });
    },
  };
}
