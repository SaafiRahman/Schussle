// Daily quests: three small goals for today's mountain, the same for everyone. The server has the
// list, counts your progress from the runs you send it and pays (daily_quests in schema.sql); this
// asks it after every run, shows the card on the menu and announces what you just finished.
// Under them three weekly ones (weekly_state), Monday to Sunday, on a second tab.
import type { CoinsUI } from './coins.ts';
import { COIN } from './coins.ts';
import * as online from './net/online.ts';
import { questProgress, questText } from './questText.ts';
import type { Shop } from './shop.ts';

export interface Quests {
  /** Ask the server how you're doing (also pays what you finished). */
  refresh(): void;
  /** Draw the card. show: false hides it (past days, first-timers). */
  render(show: boolean): void;
}

export interface QuestHooks {
  coins: CoinsUI;
  shop: Shop;
  globe: string; // a little globe picture
  /** Whether the card was left open last time (null = never touched), and remembering it. */
  opened(): boolean | null;
  setOpened(open: boolean): void;
  /** Where new rewards go right now: the finish screen or the menu, or null while racing. */
  host(): HTMLElement | null;
  /** Say it over the race (you'd already set off again). */
  toast(html: string): void;
  openGlobes(epic: boolean): void;
  changed(): void;
}

export function setupQuests(box: HTMLElement, h: QuestHooks): Quests {
  let last: online.DailyQuests | null = null;
  let lastDay = ''; // the game day `last` is from
  let asking = false;
  let again = false;
  let visible = false;
  // Small screens always start folded: open, the card takes the place of other things there (end of style.css).
  const small = matchMedia('(max-height: 500px), (max-aspect-ratio: 1/1) and (max-height: 700px)').matches;
  let open = !small && (h.opened() ?? !matchMedia('(max-width: 600px), (max-height: 700px)').matches);
  const epicGlobe = h.globe.replace('mini-globe', 'mini-globe epic');
  let weekly = false; // which of the two lists shows

  box.addEventListener('click', (e) => {
    if ((e.target as Element).closest('.q-globe')) return h.openGlobes(weekly);
    const head = (e.target as Element).closest('.q-head');
    if (!head) return;
    const week = (head as HTMLElement).dataset.week === '1';
    if (week === weekly) open = !open; // the one showing folds the card, the other one switches to it
    else {
      weekly = week;
      open = true;
    }
    h.setOpened(open);
    draw();
  });

  // The open card ends above the bar at the bottom and scrolls if it must, whatever the window.
  const column = box.parentElement!, bar = column.parentElement!.querySelector<HTMLElement>('.dock')!;
  const fit = () => {
    if (box.offsetParent) box.style.setProperty('--q-room', `${Math.max(80, bar.offsetTop - column.offsetTop - box.offsetTop - 8)}px`); // (offsets: they ignore the slide-in)
  };
  const sizes = new ResizeObserver(fit);
  for (const el of [column, bar, document.documentElement]) sizes.observe(el);

  type Row = online.DailyQuests['quests'][number];
  const tab = (title: string, mine: boolean) => `<button type="button" class="q-head${mine ? ' on' : ''}" data-week="${title.startsWith('Week') ? 1 : 0}" aria-expanded="${mine && open}"><b>${title}</b></button>`;
  const rows = (list: Row[]) => list.map((q) => {
    const p = q.done ? '' : questProgress(q.stat, q.have, q.goal);
    return `<div class="q-row${q.done ? ' done' : ''}"><i>${q.done ? '✓' : ''}</i><span>${questText(q.stat, q.goal)}</span>${p ? `<small>${p}</small>` : ''}<em>+${q.coins}${COIN}</em></div>`;
  }).join('');

  function draw(): void {
    const list = last?.quests ?? [];
    box.hidden = !visible || list.length === 0;
    if (box.hidden || !last) return;
    const week = last.weekly?.quests ?? [], days = last.weekly?.days ?? 0;
    if (!week.length) weekly = false;
    const now = weekly ? week : list, all = now.every((q) => q.done);
    const text = !last.named ? 'Post a run with your name to start'
      : !weekly ? (all ? 'All done. New quests tomorrow!' : 'Finish all three for a free snow globe')
      : all ? `All done. New quests ${days > 1 ? `in ${days} days` : 'tomorrow'}!` : `All three: a free Epic globe · ${days > 1 ? `${days} days left` : 'last day'}`;
    box.classList.toggle('open', open);
    box.classList.toggle('all', all);
    box.innerHTML = `<div class="q-tabs">${week.length && open ? tab('Daily', !weekly) + tab('Weekly', weekly) : tab(weekly ? 'Weekly quests' : 'Daily quests', true)}<span class="q-pips">${now.map((q) => `<i class="${q.done ? 'done' : ''}"></i>`).join('')}</span></div>` +
      '<div class="q-body">' + rows(now) +
      (all && (weekly ? h.shop.epic : h.shop.free) > 0 ? `<button type="button" class="q-globe">${weekly ? epicGlobe : h.globe}<span>Open your free ${weekly ? 'Epic' : 'snow'} globe</span></button>`
        : `<div class="q-all${all ? ' done' : ''}">${weekly ? epicGlobe : h.globe}<span>${text}</span></div>`) + '</div>';
  }

  async function ask(): Promise<void> {
    if (last?.named && last.quests.length && last.quests.every((q) => q.done) && (last.weekly?.quests ?? []).every((q) => q.done) && lastDay === online.gameDate()) return; // all done today
    if (asking) {
      again = true; // something more happened meanwhile
      return;
    }
    asking = true;
    const day = online.gameDate();
    const r = await online.dailyQuests();
    asking = false;
    if (r) {
      last = r;
      lastDay = day;
      h.shop.free = r.free;
      h.shop.epic = r.epic ?? 0;
      const host = h.host();
      const rewards = [...r.rewards, ...(r.weekly?.rewards ?? [])].map((q) => ({ reason: 'quest', amount: q.amount, label: questText(q.stat, q.goal) }));
      const won = [...(r.globe ? [false] : []), ...(r.weekly?.globe ? [true] : [])]; // globes: snow, Epic
      const globes = won.length;
      const allOf = r.globe ? 'All quests done' : 'All weekly quests done';
      if (host) {
        h.coins.celebrate(rewards, r.coins, host);
        if (globes) setTimeout(() => {
          for (const epic of won) {
            host.insertAdjacentHTML('beforeend', `<button type="button" class="reward q-won">${epic ? epicGlobe : h.globe}<span>All ${epic ? 'weekly quests done: open your Epic globe' : 'quests done: open your free globe'}</span></button>`);
            host.lastElementChild!.addEventListener('click', (e) => {
              (e.currentTarget as Element).remove();
              h.openGlobes(epic);
            });
          }
        }, rewards.length * 300);
      } else {
        h.coins.setBalance(r.coins);
        if (rewards.length) h.toast(`<span class="lab">${globes ? allOf : 'Quest done'}</span><b>${globes ? (globes > 1 ? 'A snow globe and an Epic globe!' : won[0] ? 'Free Epic globe!' : 'Free snow globe!') : rewards[0].label}</b><span class="tc">+${rewards.reduce((n, q) => n + q.amount, 0)}${COIN}</span>`);
      }
      draw();
      h.changed();
    }
    if (again) {
      again = false;
      void ask();
    }
  }

  return {
    refresh: () => void ask(),
    render(show) {
      visible = show;
      draw();
    },
  };
}
