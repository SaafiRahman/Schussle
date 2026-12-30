// Watching a live match: who the camera follows, and the bar to switch. For people watching a private match, and for
// anyone who's out. The camera itself is main.ts's.
import type { LivePlayer } from '../net/online.ts';
import { titleTag } from '../titleTag.ts';
import { botMark, css, esc } from './people.ts';
import { colourOf } from './skiers.ts';

export interface Watch {
  /** Whose slot the camera follows (null: not watching). */
  readonly slot: number | null;
  start(): void;
  stop(): void;
  /** list: who's still in, the safest first. time: how long the one you watch has been on their way (null: at the start). */
  frame(list: LivePlayer[], time: number | null): void;
}

/** can: whether keys are for this now (no card open). */
export function setupWatch(race: Element, can: () => boolean): Watch {
  const bar = document.createElement('div');
  bar.id = 'live-watch';
  bar.hidden = true;
  bar.innerHTML = '<button type="button" data-w="-1" aria-label="The one before">‹</button><div><span>Watching</span><b></b><em></em></div><button type="button" data-w="1" aria-label="The next one">›</button>';
  race.append(bar);
  const name = bar.querySelector('b')!, clock = bar.querySelector('em')!;
  let on = false, slot: number | null = null, list: LivePlayer[] = [], shown = '';
  function by(n: number): void {
    if (list.length === 0) return;
    // In the order of their slots: the list itself changes all the time.
    const order = [...list].sort((a, b) => a.i - b.i), at = order.findIndex((p) => p.i === slot);
    slot = order[(at + n + order.length) % order.length].i;
  }
  bar.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (b) by(Number(b.dataset.w));
    b?.blur();
  });
  window.addEventListener('keydown', (e) => {
    if (!on || !can() || e.repeat) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') by(-1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') by(1);
  });
  return {
    get slot() { return on ? slot : null; },
    start() { on = true; },
    stop() {
      on = false;
      bar.hidden = true;
    },
    frame(l, time) {
      if (!on) return;
      list = l.filter((p) => !p.me);
      if (!list.some((p) => p.i === slot)) slot = list[0]?.i ?? null;
      const p = list.find((q) => q.i === slot);
      bar.hidden = !p;
      if (!p) return;
      const h = `${esc(p.name)}${botMark(p)}${titleTag(p.title)}`;
      if (h !== shown) {
        name.innerHTML = shown = h;
        bar.style.setProperty('--c', css(colourOf(p.i)));
      }
      const t = time === null ? 'At the start' : time.toFixed(1);
      if (clock.textContent !== t) clock.textContent = t;
    },
  };
}
