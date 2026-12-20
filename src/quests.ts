// Daily quests: three small goals for today's mountain, the same for everyone. The server has the
// list, counts your progress from the runs you send it and pays (daily_quests in schema.sql); this
// asks it after every run, shows the card on the menu and announces what you just finished.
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
  openGlobes(): void;
  changed(): void;
}

export function setupQuests(box: HTMLElement, h: QuestHooks): Quests {
  let last: online.DailyQuests | null = null;
  let lastDay = ''; // the game day `last` is from
  let asking = false;
  let again = false;
  let visible = false;
  let open = h.opened() ?? !matchMedia('(max-width: 600px), (max-height: 700px)').matches; // starts folded on small screens

  box.addEventListener('click', (e) => {
    if ((e.target as Element).closest('.q-globe')) return h.openGlobes();
    if (!(e.target as Element).closest('.q-head')) return;
    open = !open;
    h.setOpened(open);
    draw();
  });

  function draw(): void {
    const list = last?.quests ?? [];
    box.hidden = !visible || list.length === 0;
    if (box.hidden || !last) return;
    const n = list.filter((q) => q.done).length;
    const all = n === list.length;
    box.classList.toggle('open', open);
    box.classList.toggle('all', all);
    box.innerHTML = `<button type="button" class="q-head" aria-expanded="${open}"><b>Daily quests</b><span class="q-pips">${list.map((q) => `<i class="${q.done ? 'done' : ''}"></i>`).join('')}</span></button>` +
      '<div class="q-body">' + list.map((q) => {
        const p = q.done ? '' : questProgress(q.stat, q.have, q.goal);
        return `<div class="q-row${q.done ? ' done' : ''}"><i>${q.done ? '✓' : ''}</i><span>${questText(q.stat, q.goal)}</span>${p ? `<small>${p}</small>` : ''}<em>+${q.coins}${COIN}</em></div>`;
      }).join('') +
      (all && h.shop.free > 0 ? `<button type="button" class="q-globe">${h.globe}<span>Open your free snow globe</span></button>`
        : `<div class="q-all${all ? ' done' : ''}">${h.globe}<span>${!last.named ? 'Post a run with your name to start' : all ? 'All done. New quests tomorrow!' : 'Finish all three for a free snow globe'}</span></div>`) + '</div>';
  }

  async function ask(): Promise<void> {
    if (last?.named && last.quests.length && last.quests.every((q) => q.done) && lastDay === online.gameDate()) return; // all done today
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
      const host = h.host();
      const rewards = r.rewards.map((q) => ({ reason: 'quest', amount: q.amount, label: questText(q.stat, q.goal) }));
      if (host) {
        h.coins.celebrate(rewards, r.coins, host);
        if (r.globe) setTimeout(() => {
          host.insertAdjacentHTML('beforeend', `<button type="button" class="reward q-won">${h.globe}<span>All quests done: open your free globe</span></button>`);
          host.lastElementChild!.addEventListener('click', (e) => {
            (e.currentTarget as Element).remove();
            h.openGlobes();
          });
        }, rewards.length * 300);
      } else {
        h.coins.setBalance(r.coins);
        if (rewards.length) h.toast(`<span class="lab">${r.globe ? 'All quests done' : 'Quest done'}</span><b>${r.globe ? 'Free snow globe!' : rewards[0].label}</b><span class="tc">+${rewards.reduce((n, q) => n + q.amount, 0)}${COIN}</span>`);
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
