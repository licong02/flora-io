/* =========================================================
   花游 · Flora.io — 音效（WebAudio 合成，无外部资源）
   ========================================================= */
window.F = window.F || {};

F.SFX = {
  ctx: null, master: null, on: true, vol: 0.22,
  _last: {},

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.on = false; return; }
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.vol;
      this.master.connect(this.ctx.destination);
    } catch (e) { this.on = false; return; }
    // 浏览器要求用户交互后才能出声
    const resume = () => { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev =>
      addEventListener(ev, resume, { passive: true }));
  },

  toggle() {
    this.on = !this.on;
    if (this.master) this.master.gain.value = this.on ? this.vol : 0;
    return this.on;
  },

  /* 节流：同一音效在 ms 内只响一次，避免同帧多命中叠成噪音 */
  _gate(key, ms) {
    const now = performance.now();
    if (this._last[key] && now - this._last[key] < ms) return false;
    this._last[key] = now;
    return true;
  },

  tone(o) {
    if (!this.on || !this.ctx) return;
    const { f = 440, f2 = null, d = 0.12, type = 'sine', vol = 0.5, delay = 0 } = o;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t0);
    if (f2) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t0 + d);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + d + 0.03);
  },

  hit()    { if (this._gate('hit', 55)) this.tone({ f: 240, f2: 150, d: 0.06, type: 'square', vol: 0.09 }); },
  kill()   { if (this._gate('kill', 90)) this.tone({ f: 480, f2: 760, d: 0.10, type: 'triangle', vol: 0.10 }); },
  hurt()   { if (this._gate('hurt', 120)) this.tone({ f: 170, f2: 70, d: 0.18, type: 'sawtooth', vol: 0.15 }); },
  crack()  { if (this._gate('crack', 100)) this.tone({ f: 1100, f2: 220, d: 0.15, type: 'triangle', vol: 0.13 }); },
  pickup() { if (this._gate('pk', 70)) this.tone({ f: 680, f2: 1020, d: 0.09, type: 'sine', vol: 0.13 }); },
  levelup() { [523, 659, 784, 1046].forEach((f, i) => this.tone({ f, d: 0.15, type: 'sine', vol: 0.14, delay: i * 0.075 })); },
  death()  { this.tone({ f: 320, f2: 55, d: 0.65, type: 'sawtooth', vol: 0.17 }); },
  boss()   { [110, 147, 110, 82].forEach((f, i) => this.tone({ f, d: 0.3, type: 'sawtooth', vol: 0.13, delay: i * 0.18 })); }
};
