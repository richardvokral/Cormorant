import type * as THREE from 'three';

/** Průběžně ladí rozlišení podle skutečné rychlosti snímků. Stíny vypíná až jako poslední možnost. */
export class Quality {
  scale: number;
  private acc = 0;
  private n = 0;
  private good = 0;
  private readonly max = Math.min(devicePixelRatio || 1, 2);
  private readonly min = Math.min(0.8, this.max);
  private noShadow = false;
  /** Telefon nestíhá ani na nejnižší rozlišení; druhý pohled už mu nepřidávat. */
  get weak() { return this.noShadow; }

  constructor(private renderer: THREE.WebGLRenderer, private sun: THREE.DirectionalLight, private apply: () => void) {
    this.scale = Math.min(this.max, 1.6);
  }
  /** `raw` = délka snímku v sekundách bez omezení. */
  sample(raw: number) {
    if (raw > 0.25) return; // návrat z pozadí
    this.acc += raw;
    if (++this.n < 50) return;
    const ms = (this.acc / this.n) * 1000;
    this.acc = this.n = 0;
    if (ms > 21) {
      this.good = 0;
      if (this.scale > this.min + 0.01) this.set(Math.max(this.min, this.scale * (ms > 32 ? 0.75 : 0.88)));
      else if (ms > 34 && !this.noShadow) { this.noShadow = true; this.sun.castShadow = false; }
    } else if (ms < 17.5 && ++this.good > 6 && this.scale < this.max) { this.good = 0; this.set(Math.min(this.max, this.scale * 1.1)); }
  }
  private set(s: number) { this.scale = s; this.renderer.setPixelRatio(s); this.apply(); }
}
