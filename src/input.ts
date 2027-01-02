// Keyboard + touch → the sim's per-tick input bitmask.
import { INPUT } from './sim/skier.ts';
import { TOUCH } from './config.ts';
import { actionOf, keysFor, onKeysChange } from './keybinds.ts';

export class Input {
  private readonly keys = new Set<string>();
  private readonly touches = new Map<number, { right: boolean; bit: number }>(); // which half it landed on, and the button it's on
  private readonly pads: HTMLElement | null;
  private respawn = false; // 'back to last gate' pressed: sent with the next tick only

  private fly = false; // the same, at the speed you had there
  requestFly(): void {
    this.fly = true;
  }

  /** 'Back to last gate' from a button (sent with the next tick). */
  requestRespawn(): void {
    this.respawn = true;
  }

  constructor(onRestart: () => void) {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, #account')) return; // typing a name, or signing in
      if (document.body.classList.contains('binding')) return; // Settings is waiting for a key to bind
      const action = actionOf(e.code);
      if (action === 'restart') {
        if (!e.repeat) onRestart();
        e.preventDefault();
        return;
      }
      if (action === 'fly') {
        if (!e.repeat) this.fly = true;
        e.preventDefault();
        return;
      }
      if (action === 'respawn') {
        if (!e.repeat) this.respawn = true;
        e.preventDefault();
        return;
      }
      if (action) {
        this.keys.add(e.code);
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    onKeysChange(() => this.keys.clear()); // nothing stays held from a key that moved
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touches.clear();
      this.showPressed();
    });

    // Touch: four on-screen buttons that work like the keys. The left thumb has ◀ ▶, the right thumb
    // Tuck and Carve. A thumb counts for its half of the screen, so just missing a button still works,
    // and it can slide from one button to the other. Other buttons, panels and the dock are left alone.
    const UI = 'button, input, select, form, #admin, .card, .dock, #replay-bar';
    this.pads = document.getElementById('pads');
    this.pads?.style.setProperty('--pad-fill', String(TOUCH.padFill));
    const onTouch = (e: TouchEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest('#respawn')) {
        if (e.type === 'touchstart') this.respawn = true;
        e.preventDefault();
        return;
      }
      if (el?.closest('#fly-back')) {
        if (e.type === 'touchstart') this.fly = true;
        e.preventDefault();
        return;
      }
      if (el?.closest('#restart')) {
        if (e.type === 'touchstart') onRestart();
        e.preventDefault();
        return;
      }
      if (el?.closest(UI)) return; // UI handles its own touches
      e.preventDefault();
      const live = new Set<number>();
      for (const t of Array.from(e.touches)) {
        if (t.target instanceof Element && t.target.closest(UI)) continue; // another finger, on a button
        live.add(t.identifier);
        const right = this.touches.get(t.identifier)?.right ?? t.clientX >= window.innerWidth / 2;
        this.touches.set(t.identifier, { right, bit: this.padAt(right, t.clientX, t.clientY) });
      }
      for (const id of Array.from(this.touches.keys())) if (!live.has(id)) this.touches.delete(id);
      this.showPressed();
    };
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      window.addEventListener(type, onTouch, { passive: false });
    }
    document.getElementById('restart')?.addEventListener('click', () => onRestart());
    document.getElementById('respawn')?.addEventListener('click', () => (this.respawn = true));
    document.getElementById('fly-back')?.addEventListener('click', () => (this.fly = true));
  }

  // How the current run is being played: ticks with a key down vs a thumb on the screen.
  private keyTicks = 0;
  private touchTicks = 0;
  /** Start counting afresh (a new run). */
  resetDevice(): void {
    this.keyTicks = this.touchTicks = 0;
  }
  /** What the run since resetDevice() was mostly played with (shown on the leaderboard); null = nothing pressed. */
  device(): 'pc' | 'mobile' | null {
    if (!this.keyTicks && !this.touchTicks) return null;
    return this.touchTicks > this.keyTicks ? 'mobile' : 'pc';
  }

  mask(): number {
    const any = (a: 'left' | 'right' | 'tuck' | 'carve') => keysFor(a).some((c) => this.keys.has(c));
    let m = 0;
    if (any('left')) m |= INPUT.LEFT;
    if (any('right')) m |= INPUT.RIGHT;
    if (any('tuck')) m |= INPUT.TUCK;
    if (any('carve')) m |= INPUT.CARVE;
    if (this.respawn) {
      m |= INPUT.RESPAWN;
      this.respawn = false;
    }
    if (this.fly) {
      m |= INPUT.FLY;
      this.fly = false;
    }

    if (m & 15) this.keyTicks++;
    let touch = 0;
    for (const t of this.touches.values()) touch |= t.bit;
    if (touch) this.touchTicks++;
    return m | touch;
  }

  /** The button a thumb is on: whichever of its side's two is nearer. */
  private padAt(right: boolean, x: number, y: number): number {
    const r = this.pads?.querySelector(right ? '.pads-right' : '.pads-left')?.getBoundingClientRect();
    if (!r?.width) return x < window.innerWidth / 2 ? INPUT.LEFT : INPUT.RIGHT; // not shown (a laptop's touch screen): halves steer
    if (right) return y < r.top + r.height / 2 ? INPUT.TUCK : INPUT.CARVE;
    return x < r.left + r.width / 2 ? INPUT.LEFT : INPUT.RIGHT;
  }

  private showPressed(): void {
    let m = 0;
    for (const t of this.touches.values()) m |= t.bit;
    this.pads?.querySelectorAll<HTMLElement>('[data-pad]').forEach((b) => {
      b.classList.toggle('on', (m & INPUT[b.dataset.pad as 'LEFT' | 'RIGHT' | 'TUCK' | 'CARVE']) !== 0);
    });
  }
}
