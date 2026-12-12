// The medal reveal on the finish screen when a run earns a better medal than you had: the medal
// spins in big and slams down at the centre (flash, sparks, light rays, chime), the title slams in
// under it, then the medal flies into its slot in the medal row. Any key or click skips ahead.
// Render/UI only: nothing here touches the simulation.
import type { Medal } from './medals.ts';
import { MEDAL_REVEAL } from './config.ts';

const TIERS: Record<Medal, { rimL: string; rim: string; dark: string; faceL: string; face: string; faceD: string }> = {
  gold: { rimL: '#ffe789', rim: '#f5b700', dark: '#a86c00', faceL: '#fff4b8', face: '#ffcd24', faceD: '#d58f00' },
  silver: { rimL: '#ffffff', rim: '#c4cfda', dark: '#6f7d8b', faceL: '#ffffff', face: '#dde5ee', faceD: '#95a3b2' },
  bronze: { rimL: '#ffc999', rim: '#cf7f40', dark: '#7c4119', faceL: '#ffdcb8', face: '#e3995a', faceD: '#a65a24' },
};

let svgId = 0;
/** A chunky cartoon medal (a coin with a thick edge, ridged rim and an embossed star). */
export function medalSvg(kind: Medal): string {
  const c = TIERS[kind];
  const id = `m${kind}${++svgId}`;
  const star = (r: number, cx = 100, cy = 96) => {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? r : r * 0.45;
      pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
    }
    return pts.join(' ');
  };
  return `<svg viewBox="0 0 200 212" aria-hidden="true">
  <defs>
    <linearGradient id="${id}r" x1="0" y1="0" x2="0.7" y2="1"><stop offset="0" stop-color="${c.rimL}"/><stop offset="0.55" stop-color="${c.rim}"/><stop offset="1" stop-color="${c.dark}"/></linearGradient>
    <radialGradient id="${id}f" cx="0.35" cy="0.3" r="0.85"><stop offset="0" stop-color="${c.faceL}"/><stop offset="0.5" stop-color="${c.face}"/><stop offset="1" stop-color="${c.faceD}"/></radialGradient>
  </defs>
  <circle cx="100" cy="110" r="92" fill="${c.dark}"/>
  <circle cx="100" cy="96" r="92" fill="url(#${id}r)"/>
  <circle cx="100" cy="96" r="83" fill="none" stroke="${c.dark}" stroke-opacity="0.35" stroke-width="6" stroke-dasharray="3 6.4"/>
  <circle cx="100" cy="99" r="72" fill="${c.dark}" opacity="0.45"/>
  <circle cx="100" cy="96" r="72" fill="url(#${id}f)"/>
  <polygon points="${star(46, 100, 100)}" fill="${c.dark}" opacity="0.4"/>
  <polygon points="${star(46)}" fill="${c.faceL}" stroke="${c.rim}" stroke-width="3" stroke-linejoin="round"/>
  <ellipse cx="68" cy="52" rx="34" ry="16" transform="rotate(-32 68 52)" fill="#fff" opacity="0.38"/>
</svg>`;
}

export interface MedalReveal {
  readonly active: boolean;
  /** Jump to the end (the medal flies to its slot); true if it was playing. */
  skip(): boolean;
  /** Remove it at once (restart, leaving the screen). */
  cancel(): void;
}

export function setupMedalReveal(host: HTMLElement, onImpact: (kind: Medal) => void): MedalReveal & {
  play(kind: Medal, title: string, sub: string, target: () => HTMLElement | null): void;
} {
  const el = document.createElement('div');
  el.id = 'medal-reveal';
  el.hidden = true;
  el.innerHTML = '<div class="mr-dim"></div><div class="mr-rays"></div><div class="mr-stage"><div class="mr-flash"></div><div class="mr-sparks"></div><div class="mr-medal"></div></div><div class="mr-title"></div><div class="mr-sub"></div>';
  host.appendChild(el);
  const $ = (s: string) => el.querySelector(s) as HTMLElement;
  const medal = $('.mr-medal');
  const sparks = $('.mr-sparks');
  const title = $('.mr-title');
  const sub = $('.mr-sub');
  const flash = $('.mr-flash');
  const R = MEDAL_REVEAL;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let active = false;
  let timers: number[] = [];
  let anims: Animation[] = [];
  let kind: Medal = 'gold';
  let getTarget: () => HTMLElement | null = () => null;
  let flying = false;
  let startedAt = 0;

  // Every duration and delay goes through the time scale (MEDAL_REVEAL.timeScale, for slow-motion checks).
  const later = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms * R.timeScale));
  const anim = (e: Element, k: Keyframe[], o: KeyframeAnimationOptions) => {
    const a = e.animate(k, { ...o, duration: Number(o.duration ?? 0) * R.timeScale, delay: (o.delay ?? 0) * R.timeScale });
    anims.push(a);
    return a;
  };
  const clear = () => {
    timers.forEach((t) => clearTimeout(t));
    timers = [];
    anims.forEach((a) => a.cancel());
    anims = [];
  };

  function impact(): void {
    onImpact(kind);
    if (calm) return;
    anim(flash, [{ opacity: 0.95, transform: 'scale(0.4)' }, { opacity: 0, transform: 'scale(2.6)' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
    anim(medal, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(0.97)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
    sparks.innerHTML = '';
    for (let i = 0; i < R.sparks; i++) {
      const s = document.createElement('i');
      sparks.appendChild(s);
      const a = (i / R.sparks) * Math.PI * 2 + Math.random() * 0.4; // UI only: Math.random is fine here
      const d = R.sparkReach * (0.6 + Math.random() * 0.5);
      anim(s, [
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(0.2)`, opacity: 0 },
      ], { duration: 650 + Math.random() * 300, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' });
    }
    anim(el, [{ transform: 'translate(0,0)' }, { transform: 'translate(-6px,4px)' }, { transform: 'translate(5px,-3px)' }, { transform: 'translate(-2px,2px)' }, { transform: 'translate(0,0)' }], { duration: 260 });
  }

  /** The medal flies into its chip in the medal row, the rest fades away. */
  function flyHome(): void {
    if (flying) return;
    flying = true;
    clear();
    host.classList.remove('revealing'); // the finish screen fades back in as the medal flies home
    const target = getTarget();
    const from = medal.getBoundingClientRect();
    const fade = { duration: R.flyTime, easing: 'ease-in', fill: 'forwards' } as const;
    for (const e of [$('.mr-dim'), $('.mr-rays'), title, sub]) anim(e, [{ opacity: getComputedStyle(e).opacity }, { opacity: 0 }], fade);
    if (target && !calm) {
      const to = target.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const s = to.width / from.width;
      anim(medal, [{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 1 }], { duration: R.flyTime, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
    } else anim(medal, [{ opacity: 1 }, { opacity: 0 }], fade);
    later(R.flyTime, () => {
      if (target) {
        const chip = target.closest('.medal') ?? target;
        chip.animate([{ transform: 'scale(1.35)', boxShadow: '0 0 0 6px rgba(255,255,255,0.9)' }, { transform: 'none', boxShadow: '0 0 0 0 rgba(255,255,255,0)' }], { duration: 420 * R.timeScale, easing: 'ease-out' });
      }
      end();
    });
  }

  function end(): void {
    clear();
    active = false;
    flying = false;
    medal.classList.remove('shine');
    host.classList.remove('revealing');
    el.hidden = true;
  }

  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    // A tap skips, but not one in the first moment (still steering over the line on a phone).
    if (active && performance.now() - startedAt > R.skipGrace * R.timeScale) flyHome();
  });

  return {
    get active() {
      return active;
    },
    play(k, titleText, subText, target) {
      end();
      kind = k;
      getTarget = target;
      active = true;
      startedAt = performance.now();
      el.hidden = false;
      el.className = k;
      host.classList.add('revealing');
      medal.innerHTML = medalSvg(k);
      title.textContent = titleText;
      sub.textContent = subText;
      sparks.innerHTML = '';
      const ease = 'cubic-bezier(.2,.9,.25,1)';
      anim($('.mr-dim'), [{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'forwards' });
      if (calm) {
        anim(medal, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
        for (const e of [title, sub]) anim(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
        later(300, impact);
      } else {
        // Spin in from big and blurry, slam down at the impact time.
        anim(medal, [
          { transform: 'scale(2.8) rotateY(0deg)', opacity: 0, filter: 'blur(6px)' },
          { opacity: 1, offset: 0.25 },
          { transform: 'scale(1) rotateY(1080deg)', opacity: 1, filter: 'blur(0)' },
        ], { duration: R.slamTime, easing: ease, fill: 'forwards' });
        anim($('.mr-rays'), [{ opacity: 0, transform: 'translate(-50%,-50%) rotate(0deg) scale(0.6)' }, { opacity: 1, transform: 'translate(-50%,-50%) rotate(25deg) scale(1)' }], { duration: 600, delay: R.slamTime - 80, easing: 'ease-out', fill: 'both' });
        anim(title, [{ opacity: 0, transform: 'scale(2.2)', letterSpacing: '0.3em' }, { opacity: 1, transform: 'scale(1)', letterSpacing: '0.02em' }], { duration: 320, delay: R.slamTime + 60, easing: 'cubic-bezier(.3,1.5,.5,1)', fill: 'both' });
        anim(sub, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: R.slamTime + 260, easing: 'ease-out', fill: 'both' });
        later(R.slamTime, impact);
        // A shine sweeping across the medal once it has landed.
        later(R.slamTime + 350, () => medal.classList.add('shine'));
      }
      later(R.slamTime + R.holdTime, flyHome);
    },
    skip() {
      if (!active) return false;
      flyHome();
      return true;
    },
    cancel: end,
  };
}

