import { clamp01 } from '../sim/math';

export interface AudioState { speed: number; altitude: number; shore: number; pines: number; marina: number; underwater: boolean; resting: boolean; night: number }

/** Celý zvuk se syntetizuje ve Web Audio – žádné soubory ke stažení. */
export class AmbientAudio {
  muted = false;
  private ctx?: AudioContext;
  private master!: GainNode;
  private low!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private g: Record<'sea' | 'surf' | 'wind' | 'cicada', GainNode> = {} as never;
  private windF!: BiquadFilterNode;
  private next = { gull: 4, clink: 3, lap: 1 };

  /** Volat z uživatelského gesta (jinak prohlížeč zvuk nepustí). */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    let c: AudioContext;
    try { c = this.ctx = new AudioContext(); } catch { return; }
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.8, c.currentTime + 2.5);
    this.low = c.createBiquadFilter();
    this.low.type = 'lowpass';
    this.low.frequency.value = 18000;
    this.low.connect(this.master).connect(c.destination);
    // Hnědo-růžový šum
    const n = c.sampleRate * 5, b = (this.noise = c.createBuffer(1, n, c.sampleRate)), d = b.getChannelData(0);
    let l = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; l = (l + 0.05 * w) / 1.03; d[i] = l * 2.4 + w * 0.12; }
    for (let i = 0; i < 4000; i++) d[i] = d[i]! * (i / 4000) + d[n - 4000 + i]! * (1 - i / 4000);

    const bed = (type: BiquadFilterType, f: number, q: number, lfo?: [number, number]) => {
      const s = c.createBufferSource(), fl = c.createBiquadFilter(), sw = c.createGain(), g = c.createGain();
      s.buffer = b; s.loop = true; s.loopEnd = (n - 4000) / c.sampleRate;
      fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0;
      if (lfo) { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = lfo[0]; a.gain.value = lfo[1]; sw.gain.value = 1 - lfo[1]; o.connect(a).connect(sw.gain); o.start(); }
      s.connect(fl).connect(sw).connect(g).connect(this.low);
      s.start(0, Math.random() * 3);
      return { g, fl };
    };
    this.g.sea = bed('lowpass', 420, 0.3, [0.09, 0.3]).g;
    this.g.surf = bed('bandpass', 900, 0.4, [0.13, 0.48]).g;
    const w = bed('bandpass', 500, 0.6, [0.21, 0.15]);
    this.g.wind = w.g; this.windF = w.fl;
    // Cikády: úzké pásmo rozsekané rychlou modulací
    const ci = bed('bandpass', 5200, 9), am = c.createOscillator(), ag = c.createGain(), chop = c.createGain();
    am.type = 'sawtooth'; am.frequency.value = 17; ag.gain.value = 0.5; chop.gain.value = 0.5;
    ci.g.disconnect(); ci.g.connect(chop).connect(this.low); am.connect(ag).connect(chop.gain); am.start();
    this.g.cicada = ci.g;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.15);
  }
  suspend(on: boolean) { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }

  update(dt: number, s: AudioState) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const set = (p: AudioParam, v: number, k = 0.4) => p.setTargetAtTime(v, c.currentTime, k);
    const near = 1 - clamp01(s.altitude / 90);
    set(this.g.sea.gain, 0.1 + near * 0.28);
    set(this.g.surf.gain, s.shore * near * 0.55);
    set(this.g.wind.gain, s.resting ? 0.05 : 0.07 + clamp01((s.speed - 7) / 20) * 0.5, 0.25);
    set(this.windF.frequency, 320 + s.speed * 34, 0.25);
    set(this.g.cicada.gain, s.pines * (1 - s.night) * 1.5, 0.8);
    set(this.low.frequency, s.underwater ? 380 : 18000, 0.08);
    const n = this.next;
    if ((n.gull -= dt) < 0) { n.gull = 5 + Math.random() * 11; if (s.night < 0.6) this.gull(0.05 + Math.random() * 0.05); }
    if ((n.clink -= dt) < 0) { n.clink = 0.5 + Math.random() * 2.6; if (s.marina > 0.05) this.clink(s.marina * 0.045); }
    if ((n.lap -= dt) < 0) { n.lap = 1.2 + Math.random() * 2; if (s.resting) this.burst(650, 0.6, 0.1, 0.35); }
  }

  private burst(freq: number, dur: number, vol: number, attack = 0.02, end = freq) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 0.7;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(end, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * attack); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(this.low);
    s.start(t, Math.random() * 3, dur + 0.05);
  }
  wing(strength: number) { this.burst(260, 0.2, 0.16 * strength, 0.4, 170); }
  splash(big: boolean) { this.burst(1500, big ? 1.1 : 0.5, big ? 1.1 : 0.45, 0.02, 420); }
  chime() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    [523.25, 659.25, 783.99, 987.77].forEach((f, i) => this.tone(f, c.currentTime + i * 0.13, 1.6, 0.05));
  }
  /** Nadílka: vypuštění, dopad, brblání zasaženého a klakson. */
  plop() { if (this.running) this.tone(620, this.ctx!.currentTime, 0.16, 0.12, 170); }
  splat() { this.burst(900, 0.16, 0.5, 0.03, 260); if (this.running) this.tone(210, this.ctx!.currentTime, 0.1, 0.1, 90); }
  honk() {
    if (!this.running) return;
    const t = this.ctx!.currentTime + 0.25;
    for (const d of [0, 0.24]) for (const f of [415, 523]) this.tone(f, t + d, 0.17, 0.035, f, 'square');
  }
  /** Nesrozumitelné povídání: pila přes dva formanty, slabika po slabice. */
  grumble(pitch: number, happy: boolean) {
    const c = this.ctx;
    if (!c || !this.running) return;
    const n = happy ? 5 : 4;
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + 0.35 + i * (happy ? 0.15 : 0.2), len = happy ? 0.11 : 0.17, o = c.createOscillator(), g = c.createGain(), f = pitch * (happy ? 1 + (i % 2) * 0.25 : 1.25 - i * 0.08 + Math.random() * 0.1);
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (happy ? 1.2 : 0.82), t + len);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, t + len);
      const vowel = [[620, 1150], [440, 1750], [700, 1250], [420, 850]][Math.floor(Math.random() * 4)]!;
      for (const [k, q] of vowel.entries()) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = q; b.Q.value = 6 + k * 3; o.connect(b).connect(g); }
      g.connect(this.low); o.start(t); o.stop(t + len + 0.05);
    }
  }
  private get running() { return this.ctx?.state === 'running'; }
  private tone(f: number, t: number, dur: number, vol: number, end = f, type: OscillatorType = 'sine') {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (end !== f) o.frequency.exponentialRampToValueAtTime(end, t + dur * 0.8);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    o.connect(g).connect(this.low); o.start(t); o.stop(t + dur + 0.05);
  }
  private clink(vol: number) {
    const f = 1900 + Math.random() * 900, t = this.ctx!.currentTime;
    this.tone(f, t, 0.35, vol); this.tone(f * 2.76, t, 0.2, vol * 0.4);
  }
  private gull(vol: number) {
    const c = this.ctx!, calls = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < calls; i++) {
      const t = c.currentTime + i * 0.33, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 2.5;
      o.frequency.setValueAtTime(780, t); o.frequency.linearRampToValueAtTime(1180, t + 0.07); o.frequency.exponentialRampToValueAtTime(690, t + 0.27);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * (1 - i * 0.13), t + 0.04); g.gain.exponentialRampToValueAtTime(0.0004, t + 0.28);
      o.connect(f).connect(g).connect(this.low); o.start(t); o.stop(t + 0.3);
    }
  }
}
