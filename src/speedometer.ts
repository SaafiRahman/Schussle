// HUD speedometer: current speed, a bar with the normal and tuck top-speed marks,
// smoothed acceleration and the peak speed of this run. Render-only.
import { HUD } from './config.ts';
import { topSpeed } from './sim/skier.ts';

const KMH = 3.6;

export class Speedometer {
  private readonly value: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly accelEl: HTMLElement;
  private readonly peakEl: HTMLElement;
  private accel = 0; // smoothed, km/h per second
  private peak = 0;

  constructor(root: HTMLElement) {
    const normal = topSpeed(false) * KMH;
    const tuck = topSpeed(true) * KMH;
    const pct = (kmh: number) => `${Math.min((kmh / HUD.speedBarMax) * 100, 100)}%`;
    root.innerHTML = `
      <div class="speedo-row"><span class="speedo-value">0</span><span class="speedo-unit">km/h</span></div>
      <div class="speedo-bar">
        <div class="speedo-fill"></div>
        <div class="speedo-mark" style="left:${pct(normal)}"><span>max ${Math.round(normal)}</span></div>
        <div class="speedo-mark tuck" style="left:${pct(tuck)}"><span>tuck ${Math.round(tuck)}</span></div>
      </div>
      <div class="speedo-row small"><span class="speedo-accel">±0 km/h/s</span><span class="speedo-peak">peak 0</span></div>`;
    this.value = root.querySelector('.speedo-value')!;
    this.fill = root.querySelector('.speedo-fill')!;
    this.accelEl = root.querySelector('.speedo-accel')!;
    this.peakEl = root.querySelector('.speedo-peak')!;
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

  /** Call once per frame. `tuck` highlights the bar while tucking. */
  update(speed: number, tuck: boolean): void {
    const kmh = speed * KMH;
    if (kmh > this.peak) this.peak = kmh;
    this.value.textContent = String(Math.round(kmh));
    this.fill.style.width = `${Math.min((kmh / HUD.speedBarMax) * 100, 100)}%`;
    this.fill.classList.toggle('tuck', tuck);
    const a = Math.abs(this.accel) < 0.5 ? 0 : this.accel;
    this.accelEl.textContent = `${a > 0 ? '+' : a < 0 ? '−' : '±'}${Math.abs(a).toFixed(0)} km/h/s`;
    this.accelEl.className = `speedo-accel${a > 0 ? ' up' : a < 0 ? ' down' : ''}`;
    this.peakEl.textContent = `peak ${Math.round(this.peak)}`;
  }
}
