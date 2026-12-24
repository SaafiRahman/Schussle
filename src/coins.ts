// Coins on screen: the balance pill on the menu and the reward chips after a run (or, on the
// menu, for a closed day's podium). The server decides and pays every reward (schema.sql); this
// only shows them. Coins need a name on the leaderboard (they live on that account).
import { titleName } from './titles.ts';
import type { Reward } from './net/online.ts';
import type { Sound } from './audio.ts';
import { COIN_FX } from './config.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const shortDay = (d?: string) => {
  if (!d) return '';
  const [, m, day] = d.split('-').map(Number);
  return `${MONTHS[m - 1]} ${day}`;
};

/** What a reward was for, in a few words. */
export function rewardLabel(r: Reward): string {
  if (r.label) return r.label;
  switch (r.reason) {
    case 'first': return r.past ? 'First finish · half' : 'First run today'; // past: a past mountain's (half coins)
    case 'streak': return `${r.days ?? 2}-day streak`;
    case 'bronze': return `Bronze medal${r.past ? ' · half' : ''}`;
    case 'silver': return `Silver medal${r.past ? ' · half' : ''}`;
    case 'gold': return `Gold medal${r.past ? ' · half' : ''}`;
    case 'podium1': case 'podium2': case 'podium3': return `${ord(r.rank ?? Number(r.reason.slice(-1)))} of ${r.of ?? '?'} · ${shortDay(r.day)}`;
    case 'top10': return `Top 10% · ${shortDay(r.day)}`;
    case 'earlier': return 'Earlier runs';
    case 'title': return `New title · ${titleName(r.title) ?? r.title ?? ''}`;
    default: return r.reason;
  }
}

export const COIN = '<i class="coin" aria-hidden="true"></i>';

/** Free snow globes on top of a reward's coins (a podium). */
const globes = (r: Reward) => (r.globes ? `<b>+${r.globes}</b>${document.querySelector('.mini-globe')?.outerHTML ?? ''}` : '');

/** Reward chips: "+50 ● First run today" … */
export function rewardChips(rewards: Reward[]): string {
  return rewards.map((r, i) => `<span class="reward" style="animation-delay:${i * 0.12}s"><b>+${r.amount}</b>${COIN}${globes(r)}<span>${rewardLabel(r)}</span></span>`).join('');
}

/** For the menu: rewards for today's runs as they are, closed days' podiums with their day, and
 * everything else from earlier days (a catch-up after coins were added) as one chip. */
export function summarize(rewards: Reward[], today: string): Reward[] {
  const out: Reward[] = [];
  let earlier = 0;
  for (const r of rewards) {
    if (!r.day || r.day === today || r.reason.startsWith('podium') || r.reason === 'top10') out.push(r);
    else earlier += r.amount;
  }
  if (earlier > 0) out.push({ reason: 'earlier', amount: earlier });
  return out;
}

export interface CoinsUI {
  /** Show the balance without fanfare (null/undefined = unknown: keeps what's shown). */
  setBalance(c: number | null | undefined): void;
  /** Rewards just paid: chips pop into `host` one by one, each bursts coins that fly into the
   * counter, which ticks up to `balance`. Waits while `busy()` (the medal reveal). */
  celebrate(rewards: Reward[], balance: number | null | undefined, host: HTMLElement): void;
  readonly balance: number | null;
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const ease = (k: number) => k * k * (3 - 2 * k);

/** onChange: the real balance changed. */
export function setupCoins(sound: Sound, busy: () => boolean = () => false, onChange: () => void = () => {}): CoinsUI {
  // Every reward chip (finish, menu, quests) pops in once, then stays put when its screen shows again.
  document.addEventListener('animationend', (e) => {
    if (e.animationName === 'reward-in' && e.target instanceof HTMLElement) e.target.classList.add('shown');
  });
  const pill = document.getElementById('coins')!;
  const num = document.getElementById('coins-n')!;
  const icon = pill.querySelector<HTMLElement>('.coin')!;
  let shown: number | null = null; // what the counter says
  let target: number | null = null; // the real balance
  let plinks = 0; // coin sounds in this burst (each a bit higher)
  let lastPlink = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const show = (n: number) => {
    shown = n;
    num.textContent = fmt(n);
    pill.hidden = false;
  };
  const bump = () => {
    pill.classList.remove('bump');
    void pill.offsetWidth; // restart the animation
    pill.classList.add('bump');
  };

  function arrive(value: number): void {
    // Never past the real balance (coins from an earlier burst can land late).
    show(Math.min((shown ?? 0) + value, target ?? Infinity));
    bump();
    const now = performance.now();
    if (now - lastPlink > 1000) plinks = 0;
    lastPlink = now;
    sound.coin(plinks++);
  }

  /** One coin: pops out of (x, y), hangs for a beat, then swoops into the counter. */
  function fly(x: number, y: number, delay: number, value: number): void {
    const el = document.createElement('i');
    el.className = 'coin fly-coin';
    document.body.appendChild(el);
    const end = icon.getBoundingClientRect();
    const ex = end.left + end.width / 2, ey = end.top + end.height / 2;
    const a = Math.random() * Math.PI * 2, r = COIN_FX.burst * (0.5 + Math.random() * 0.5);
    const bx = x + Math.cos(a) * r, by = y + Math.sin(a) * r * 0.7 - COIN_FX.burst * 0.3;
    // Curve: from the burst point up and over into the counter.
    const cx = (bx + ex) / 2 + (Math.random() - 0.5) * 120, cy = Math.min(by, ey) - COIN_FX.arc;
    const frames: Keyframe[] = [
      { transform: `translate(${x}px, ${y}px) scale(0.2) rotateY(0deg)`, opacity: 0, offset: 0 },
      { transform: `translate(${bx}px, ${by}px) scale(1.25) rotateY(360deg)`, opacity: 1, offset: 0.28 },
      { transform: `translate(${bx}px, ${by + 6}px) scale(1.15) rotateY(540deg)`, opacity: 1, offset: 0.4 },
    ];
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const t = ease(i / steps), u = 1 - t;
      const px = u * u * bx + 2 * u * t * cx + t * t * ex;
      const py = u * u * by + 2 * u * t * cy + t * t * ey;
      frames.push({ transform: `translate(${px}px, ${py}px) scale(${1.15 - 0.35 * t}) rotateY(${540 + 540 * t}deg)`, opacity: 1, offset: 0.4 + (0.6 * i) / steps });
    }
    const anim = el.animate(frames, { duration: COIN_FX.flyTime * (0.85 + Math.random() * 0.3), delay, easing: 'linear', fill: 'both' });
    anim.onfinish = () => {
      el.remove();
      arrive(value);
    };
  }

  function play(rewards: Reward[], balance: number | null | undefined, host: HTMLElement): void {
    const total = rewards.reduce((n, r) => n + r.amount, 0);
    target = balance ?? (shown ?? 0) + total;
    onChange();
    // Count up from what was there before these rewards.
    show(Math.max(0, shown === null || shown >= target ? target - total : shown));
    host.insertAdjacentHTML('beforeend', rewardChips(rewards));
    const chips = [...host.querySelectorAll<HTMLElement>('.reward')].slice(-rewards.length);
    if (reduced) {
      show(target);
      return;
    }
    rewards.forEach((r, i) => {
      const chip = chips[i];
      chip.style.animationDelay = `${(i * COIN_FX.chipGap) / 1000}s`;
      setTimeout(() => chip.classList.add('shown'), i * COIN_FX.chipGap + 600); // (in case the screen hid it mid-pop)
      setTimeout(() => {
        sound.rewardPop(i);
        const c = (chip.querySelector('.coin') ?? chip).getBoundingClientRect();
        const n = Math.max(COIN_FX.minCoins, Math.min(COIN_FX.maxCoins, Math.round(r.amount / COIN_FX.coinsPer)));
        for (let k = 0; k < n; k++) {
          const value = k < n - 1 ? Math.floor(r.amount / n) : r.amount - Math.floor(r.amount / n) * (n - 1);
          fly(c.left + c.width / 2, c.top + c.height / 2, k * COIN_FX.coinGap, value);
        }
      }, i * COIN_FX.chipGap + 180);
    });
    // Safety: end exactly on the server's number.
    setTimeout(() => {
      if (target !== null) show(target);
      pill.classList.add('glow');
      setTimeout(() => pill.classList.remove('glow'), 900);
    }, rewards.length * COIN_FX.chipGap + COIN_FX.maxCoins * COIN_FX.coinGap + COIN_FX.flyTime * 1.2 + 400);
  }

  return {
    get balance() {
      return target ?? shown;
    },
    setBalance(c) {
      if (c === null || c === undefined) return;
      target = c;
      show(c);
      onChange();
    },
    celebrate(rewards, balance, host) {
      if (!rewards.length) return this.setBalance(balance);
      const go = () => (busy() ? setTimeout(go, 150) : play(rewards, balance, host));
      go();
    },
  };
}
