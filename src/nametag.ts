// A skier's name and title floating over their head: in replays, and over the other skier's ghost.
// A page element moved every frame, so it's always sharp and draws the same badge as everywhere else.
import * as THREE from 'three';
import { NAMETAG } from './config.ts';
import { supporterMark, titleTag } from './titleTag.ts';

export class NameTag {
  private readonly el: HTMLElement;
  private readonly p = new THREE.Vector3();

  constructor(el: HTMLElement) {
    this.el = el;
  }

  set(name: string, title: string | null | undefined, supporter = false, bot = false): void {
    this.el.innerHTML = '<b></b>' + (bot ? '<mark class="bot">Bot</mark>' : '') + supporterMark(supporter) + titleTag(title);
    this.el.firstElementChild!.textContent = name;
  }

  hide(): void {
    this.el.hidden = true;
  }

  /** Put it over a skier standing at (x, y, z), `lift` pixels higher up. Call after the camera has moved. */
  place(camera: THREE.PerspectiveCamera, x: number, y: number, z: number, opacity = 1, lift = 0): void {
    const p = this.p.set(x, y + NAMETAG.height, z);
    camera.updateMatrixWorld();
    const dist = p.distanceTo(camera.position);
    p.project(camera);
    const seen = opacity > 0.02 && p.z < 1 && Math.abs(p.x) < 1.2 && Math.abs(p.y) < 1.2;
    this.el.hidden = !seen;
    if (!seen) return;
    const k = Math.min(1, Math.max(NAMETAG.minScale, NAMETAG.fullSizeAt / dist));
    const sx = ((p.x + 1) / 2) * window.innerWidth;
    const sy = ((1 - p.y) / 2) * window.innerHeight - lift;
    this.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%) scale(${k.toFixed(3)})`;
    this.el.style.opacity = String(opacity);
  }
}
