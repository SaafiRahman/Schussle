// HUD speedometer: speed in km/h over a thin bar with the normal and tuck top-speed marks.
// "Detailed" adds smoothed acceleration and this run's peak speed; "Dial" bends the bar round the number. Render-only.
import { HUD } from './config.ts';
import { topSpeed } from './sim/skier.ts';

const KMH = 3.6;
export type SpeedoMode = 'off' | 'compact' | 'dial' | 'detailed';

const RING = 'M17.2 73A40 40 0 1 1 82.8 73'; // open at the bottom, in a 100 × 100 box
export const DIAL = `<svg class="speedo-dial" viewBox="0 0 100 100" aria-hidden="true"><path d="${RING}"/><path class="speedo-arc" d="${RING}" pathLength="100"/></svg>`;
/** Fill a dial's arc: pct 0 to 100. */
export function fillDial(arc: SVGPathElement, pct: number): void {
  arc.style.strokeDasharray = `${pct.toFixed(1)} 200`;
  arc.style.opacity = pct < 0.5 ? '0' : ''; // (a round end would show as a dot)
}

export class Speedometer {
  private readonly root: HTMLElement;
  private readonly value: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly arc: SVGPathElement;
  private readonly accelEl: HTMLElement;
  private readonly peakEl: HTMLElement;
  private accel = 0; // smoothed, km/h per second
  private peak = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    const pct = (kmh: number) => `${Math.min((kmh / HUD.speedBarMax) * 100, 100)}%`;
    root.innerHTML = `
      ${DIAL}
      <div class="speedo-row"><span class="speedo-value">0</span><span class="speedo-unit">km/h</span></div>
      <div class="speedo-bar">
        <div class="speedo-fill"></div>
        <div class="speedo-mark" style="left:${pct(topSpeed(false) * KMH)}" title="top speed"></div>
        <div class="speedo-mark tuck" style="left:${pct(topSpeed(true) * KMH)}" title="tucked top speed"></div>
      </div>
      <div class="speedo-more"><span class="speedo-accel">±0 km/h/s</span><span class="speedo-peak">peak 0</span></div>`;
    this.value = root.querySelector('.speedo-value')!;
    this.fill = root.querySelector('.speedo-fill')!;
    this.arc = root.querySelector('.speedo-arc')!;
    this.accelEl = root.querySelector('.speedo-accel')!;
    this.peakEl = root.querySelector('.speedo-peak')!;
  }

  setMode(mode: SpeedoMode): void {
    this.root.classList.toggle('off', mode === 'off');
    this.root.classList.toggle('detailed', mode === 'detailed');
    this.root.classList.toggle('dial', mode === 'dial');
  }

  reset(): void {
    this.accel = 0;
    this.peak = 0;
  }

  /** Call once per sim tick with the speed change over that tick (m/s) and the tick length. */
  tick(dv: number, dt: number): void {
    const raw = (dv / dt) * KMH;
    this.accel += (raw - this.accel) * (1 - Math.exp(-dt / HUD.accelSmoothing));
  }

  /** Call once per frame. `tuck` colours the bar while tucking. */
  update(speed: number, tuck: boolean): void {
    const kmh = speed * KMH;
    if (kmh > this.peak) this.peak = kmh;
    this.value.textContent = String(Math.round(kmh));
    this.fill.style.width = `${Math.min((kmh / HUD.speedBarMax) * 100, 100)}%`;
    this.fill.classList.toggle('tuck', tuck);
    fillDial(this.arc, Math.min((kmh / HUD.dialMax) * 100, 100));
    this.arc.classList.toggle('tuck', tuck);
    const a = Math.abs(this.accel) < 0.5 ? 0 : this.accel;
    this.accelEl.textContent = `${a > 0 ? '+' : a < 0 ? '−' : '±'}${Math.abs(a).toFixed(0)} km/h/s`;
    this.accelEl.className = `speedo-accel${a > 0 ? ' up' : a < 0 ? ' down' : ''}`;
    this.peakEl.textContent = `peak ${Math.round(this.peak)}`;
  }
}
