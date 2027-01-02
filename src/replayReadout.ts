// Under a replay (players' ideas, 2027-01-02): how fast the skier is going, the boost from each jump, and the keys
// they press. Other people's keys only once the day is over, so nobody copies a run while it still counts.
import { HUD } from './config.ts';
import { INPUT } from './sim/skier.ts';
import { DIAL, fillDial, type SpeedoMode } from './speedometer.ts';

const arrow = (d: string) => `<svg viewBox="0 0 20 20"><path d="${d}"/></svg>`;
/** As on a keyboard: up over left, down and right. Up and down say what they do (user). */
const KEYS: [number, string, string, string][] = [
  [INPUT.TUCK, 'up', 'Tuck', 'Tuck'],
  [INPUT.LEFT, 'left', arrow('M16 10H4.500M9.500 5l-5 5 5 5'), 'Steer left'],
  [INPUT.CARVE, 'down', 'Carve', 'Carve'],
  [INPUT.RIGHT, 'right', arrow('M4 10h11.500M10.500 5l5 5-5 5'), 'Steer right'],
];

export class ReplayReadout {
  private readonly box: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly arc: SVGPathElement;
  private max: number = HUD.replayMin;
  private readonly value: HTMLElement;
  private readonly gain: HTMLElement;
  private readonly keyBox: HTMLElement;
  private readonly keys: HTMLElement[];
  private kmh = -1;
  private mask = -1;

  constructor(root: HTMLElement) {
    root.innerHTML = `<span class="rr-speed">${DIAL}<span class="speedo-row"><b class="speedo-value">0</b><small class="speedo-unit">km/h</small></span><i><u></u></i><em hidden></em></span><span class="rr-keys">${KEYS.map(([, at, sign, title]) => `<i class="${at}" title="${title}">${sign}</i>`).join('')}</span>`;
    this.box = root.querySelector('.rr-speed')!;
    this.arc = root.querySelector('.speedo-arc')!;
    this.fill = root.querySelector('u')!;
    this.value = root.querySelector('b')!;
    this.gain = root.querySelector('em')!;
    this.keyBox = root.querySelector('.rr-keys')!;
    this.keys = [...this.keyBox.querySelectorAll<HTMLElement>('i')];
  }

  /** The speed looks as the player set their speedometer: a dial, nothing, or else a number over a bar. */
  setMode(mode: SpeedoMode): void {
    this.box.classList.toggle('dial', mode === 'dial');
    this.box.hidden = mode === 'off';
  }

  /** A new run: its top speed (m/s), for the bar's scale, and whether its keys may be seen. */
  open(peak: number, showKeys: boolean): void {
    this.max = Math.max(HUD.replayMin, Math.ceil((peak * 3.6) / HUD.replayStep) * HUD.replayStep);
    this.kmh = -1;
    this.keyBox.hidden = !showKeys;
    this.clear();
  }

  /** Once per frame: speed in m/s, and the keys held at this moment. */
  update(speed: number, mask: number): void {
    const kmh = Math.round(speed * 3.6);
    if (kmh !== this.kmh) {
      this.value.textContent = String((this.kmh = kmh));
      const pct = Math.min(100, (100 * kmh) / this.max);
      this.fill.style.width = `${pct.toFixed(1)}%`;
      fillDial(this.arc, pct);
    }
    if (mask !== this.mask && !this.keyBox.hidden) {
      this.mask = mask;
      KEYS.forEach(([bit], i) => this.keys[i].classList.toggle('on', (mask & bit) !== 0));
    }
  }

  /** A jump gave this much (km/h). */
  boost(kmh: number): void {
    this.gain.textContent = `+${kmh}`;
    this.gain.hidden = true; // two in a row: pop again
    void this.gain.offsetWidth;
    this.gain.hidden = false;
    this.box.classList.add('boost');
  }

  /** The boost is over (or the replay jumped to another moment). */
  clear(): void {
    this.gain.hidden = true;
    this.box.classList.remove('boost');
  }
}
