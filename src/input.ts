// Keyboard + touch → the sim's per-tick input bitmask.
import { INPUT } from './sim/skier.ts';
import { TOUCH } from './config.ts';

const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];
const TUCK_KEYS = ['KeyW', 'ArrowUp'];
const CARVE_KEYS = ['KeyS', 'ArrowDown', 'Space'];
const GAME_KEYS = new Set([...LEFT_KEYS, ...RIGHT_KEYS, ...TUCK_KEYS, ...CARVE_KEYS]);

export class Input {
  private readonly keys = new Set<string>();
  private readonly touches = new Map<number, { x: number; y0: number; y: number }>();
  private respawn = false; // 'back to last gate' pressed: sent with the next tick only

  /** 'Back to last gate' from a button (sent with the next tick). */
  requestRespawn(): void {
    this.respawn = true;
  }

  constructor(onRestart: () => void) {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return; // typing a name
      if (e.code === 'KeyR') {
        if (!e.repeat) onRestart();
        e.preventDefault();
        return;
      }
      if (e.code === 'Backspace') {
        if (!e.repeat) this.respawn = true;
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

    // Touch: each finger steers by the half of the screen it's on; dragging it up from where it
    // landed tucks (straight ahead), dragging it down carves. Buttons, panels and the dock are left alone.
    const onTouch = (e: TouchEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest('#respawn')) {
        if (e.type === 'touchstart') this.respawn = true;
        e.preventDefault();
        return;
      }
      if (el?.closest('#restart')) {
        if (e.type === 'touchstart') onRestart();
        e.preventDefault();
        return;
      }
      if (el?.closest('button, input, select, form, #admin, .card, .dock, #replay-bar')) return; // UI handles its own touches
      e.preventDefault();
      const live = new Set<number>();
      for (const t of Array.from(e.touches)) {
        live.add(t.identifier);
        const prev = this.touches.get(t.identifier);
        this.touches.set(t.identifier, { x: t.clientX, y0: prev ? prev.y0 : t.clientY, y: t.clientY });
      }
      for (const id of Array.from(this.touches.keys())) if (!live.has(id)) this.touches.delete(id);
    };
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      window.addEventListener(type, onTouch, { passive: false });
    }
    document.getElementById('restart')?.addEventListener('click', () => onRestart());
    document.getElementById('respawn')?.addEventListener('click', () => (this.respawn = true));
  }

  mask(): number {
    const any = (codes: string[]) => codes.some((c) => this.keys.has(c));
    let m = 0;
    if (any(LEFT_KEYS)) m |= INPUT.LEFT;
    if (any(RIGHT_KEYS)) m |= INPUT.RIGHT;
    if (any(TUCK_KEYS)) m |= INPUT.TUCK;
    if (any(CARVE_KEYS)) m |= INPUT.CARVE;
    if (this.respawn) {
      m |= INPUT.RESPAWN;
      this.respawn = false;
    }

    // Touch: halves steer (both halves = straight), drag down = carve too. A finger dragged up
    // tucks and stops steering, so one thumb can tuck straight ahead; the other one steers.
    const drag = TOUCH.dragThreshold * window.innerHeight;
    const up = TOUCH.tuckThreshold * window.innerHeight;
    for (const t of this.touches.values()) {
      if (t.y0 - t.y > up) {
        m |= INPUT.TUCK;
        continue;
      }
      m |= t.x < window.innerWidth / 2 ? INPUT.LEFT : INPUT.RIGHT;
      if (t.y - t.y0 > drag) m |= INPUT.CARVE;
    }
    return m;
  }
}
