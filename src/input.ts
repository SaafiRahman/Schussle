// Keyboard + touch → the sim's per-tick input bitmask.
import { INPUT } from './sim/skier.ts';

const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];
const TUCK_KEYS = ['KeyW', 'ArrowUp'];
const CARVE_KEYS = ['KeyS', 'ArrowDown', 'Space'];
const GAME_KEYS = new Set([...LEFT_KEYS, ...RIGHT_KEYS, ...TUCK_KEYS, ...CARVE_KEYS]);

export class Input {
  private readonly keys = new Set<string>();
  private readonly touches = new Map<number, 'L' | 'R'>();

  constructor(onRestart: () => void) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyR') {
        if (!e.repeat) onRestart();
        e.preventDefault();
        return;
      }
      if (GAME_KEYS.has(e.code)) {
        this.keys.add(e.code);
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touches.clear();
    });

    const onTouch = (e: TouchEvent) => {
      if (e.target instanceof Element && e.target.closest('#admin')) return; // let the admin picker work
      e.preventDefault();
      this.touches.clear();
      for (const t of Array.from(e.touches)) {
        this.touches.set(t.identifier, t.clientX < window.innerWidth / 2 ? 'L' : 'R');
      }
    };
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      window.addEventListener(type, onTouch, { passive: false });
    }
  }

  mask(): number {
    const any = (codes: string[]) => codes.some((c) => this.keys.has(c));
    let m = 0;
    if (any(LEFT_KEYS)) m |= INPUT.LEFT;
    if (any(RIGHT_KEYS)) m |= INPUT.RIGHT;
    if (any(TUCK_KEYS)) m |= INPUT.TUCK;
    if (any(CARVE_KEYS)) m |= INPUT.CARVE;

    // Mobile: left half = left, right half = right, both = tuck.
    let tl = false;
    let tr = false;
    for (const side of this.touches.values()) {
      if (side === 'L') tl = true;
      else tr = true;
    }
    if (tl && tr) m |= INPUT.TUCK;
    else if (tl) m |= INPUT.LEFT;
    else if (tr) m |= INPUT.RIGHT;
    return m;
  }
}
