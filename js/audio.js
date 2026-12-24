// Everything you hear is synthesised: surf, wind, and a score that writes itself as you ride.
(function (root) {
  'use strict';
  const { rng } = root.TL;
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  // one mode, tempo and set of chord roots per swell
  const SONGS = [
    { bpm: 78, root: 50, scale: [0, 2, 3, 5, 7, 9, 10], roots: [0, 3, 5, 2], pad: 'triangle' },
    { bpm: 88, root: 47, scale: [0, 2, 3, 5, 7, 8, 10], roots: [0, 5, 2, 6], pad: 'sawtooth' },
    { bpm: 102, root: 45, scale: [0, 1, 3, 5, 7, 8, 10], roots: [0, 1, 4, 3], pad: 'sawtooth' },
    { bpm: 74, root: 48, scale: [0, 2, 4, 5, 7, 9, 11], roots: [0, 3, 5, 4], pad: 'triangle' },
    { bpm: 112, root: 45, scale: [0, 2, 3, 5, 7, 8, 10], roots: [0, 5, 3, 6], pad: 'sawtooth' },
  ];

  class Audio {
    constructor() { this.muted = false; this.level = 0.25; this.inside = 0; }
    start() {
      if (this.ac) { this.ac.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ac = this.ac = new AC(), g = (v, to) => { const n = ac.createGain(); n.gain.value = v; n.connect(to); return n; };
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(ac.destination);
      this.master = g(this.muted ? 0 : 0.85, comp);
      this.tone = ac.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 16000; this.tone.connect(this.master);
      const len = ac.sampleRate * 3.2 | 0, ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8); }
      const rv = ac.createConvolver(); rv.buffer = ir; rv.connect(g(0.5, this.tone)); this.send = g(0.5, rv);
      this.music = g(0.5, this.tone); this.music.connect(this.send); this.fx = g(0.8, this.master); this.fx.connect(this.send);
      const nb = this.noise = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), nd = nb.getChannelData(0); let b = 0;
      for (let i = 0; i < nd.length; i++) { const w = Math.random() * 2 - 1; b = b * 0.96 + w * 0.04; nd[i] = b * 3.2 + w * 0.12; }
      const loop = (type, f, q, v) => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; const bf = ac.createBiquadFilter(); bf.type = type; bf.frequency.value = f; bf.Q.value = q; const gg = g(v, this.master); s.connect(bf); bf.connect(gg); s.start(0, Math.random() * 3); return { f: bf.frequency, g: gg.gain }; };
      this.surf = loop('lowpass', 420, 0.4, 0.10); this.roar = loop('lowpass', 130, 0.8, 0); this.wind = loop('bandpass', 900, 0.7, 0); this.board = loop('highpass', 2600, 0.5, 0);
      this.r = rng(Date.now()); this.song(0); this.next = ac.currentTime + 0.1; this.i = 0; this.deg = 7;
      this.timer = setInterval(() => this.tick(), 40);
    }
    song(i) { this.S = SONGS[i]; this.i = 0; }
    mute(m) { this.muted = m; if (this.ac) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ac.currentTime, 0.05); }
    pause(p) { if (this.ac) p ? this.ac.suspend() : this.ac.resume(); }
    note(deg, oct) { const s = this.S.scale, n = s.length; return midi(this.S.root + s[((deg % n) + n) % n] + 12 * (Math.floor(deg / n) + (oct || 0))); }
    voice(type, f, t, a, d, v, to, cut) {
      const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
      let n = o; if (cut) { const q = ac.createBiquadFilter(); q.type = 'lowpass'; q.frequency.setValueAtTime(cut * 0.4, t); q.frequency.linearRampToValueAtTime(cut, t + a); q.frequency.linearRampToValueAtTime(cut * 0.4, t + a + d); o.connect(q); n = q; }
      n.connect(g); g.connect(to || this.music); o.start(t); o.stop(t + a + d + 0.05); return o;
    }
    hiss(t, type, f0, f1, d, v, q) {
      const ac = this.ac, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = this.noise; b.type = type; b.Q.value = q || 0.7; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(b); b.connect(g); g.connect(this.fx); s.start(t, Math.random() * 2, d + 0.1);
    }
    tick() {
      const ac = this.ac; if (ac.state !== 'running') return;
      if (this.next < ac.currentTime - 0.3) this.next = ac.currentTime + 0.05;
      while (this.next < ac.currentTime + 0.16) { this.play(this.next, this.i++); this.next += 60 / this.S.bpm / 4; }
    }
    play(t, i) {
      const S = this.S, L = this.level, st = i % 16, bar = i >> 4, rt = S.roots[(bar >> 1) % 4], r = this.r;
      if (i % 32 === 0) for (const [k, d] of [[0, -4], [2, 3], [4, -2], [6, 5]]) { const o = this.voice(S.pad, this.note(rt + k), t, 1.8, 5.2, S.pad === 'triangle' ? 0.055 : 0.026, this.music, 700 + L * 1600); o.detune.value = d; }
      if (st === 0 || (L > 0.35 && st === 10) || (L > 0.65 && st === 6)) this.voice('sine', this.note(rt, -1), t, 0.02, 0.9, 0.24);
      if (L > 0.3 && (st === 0 || (L > 0.6 && st === 8))) { const o = this.voice('sine', 95, t, 0.004, 0.26, 0.34); o.frequency.exponentialRampToValueAtTime(42, t + 0.16); }
      if (L > 0.45 && st % 4 === 2) this.hiss(t, 'highpass', 6000, 8000, 0.07, 0.05 + 0.04 * L);
      if (L > 0.5 && st === 12) this.hiss(t, 'bandpass', 1500, 900, 0.20, 0.13);
      // plucks wander the mode, pulled to chord tones on the beat
      if (r() < (st % 4 === 0 ? 0.62 : st % 2 === 0 ? 0.40 : 0.12) * (0.45 + L * 0.75)) {
        this.deg += Math.round((r() - 0.5) * 5); if (this.deg < 5) this.deg = 8; if (this.deg > 17) this.deg = 13;
        if (st % 8 === 0) this.deg = 7 + rt % 7 + [0, 2, 4][r() * 3 | 0];
        const f = this.note(this.deg), v = 0.05 + r() * 0.05; this.voice('sine', f, t, 0.004, 1.1, v); this.voice('sine', f * 3.01, t, 0.002, 0.16, v * 0.3); this.voice('triangle', f / 2, t, 0.006, 0.5, v * 0.35);
      }
    }
    update(q) { // q: speed 0..1, near 0..1, tube 0..1, air 0..1, carve 0..1, level 0..1
      if (!this.ac) return; const t = this.ac.currentTime, s = (p, v, k) => p.setTargetAtTime(v, t, k || 0.12);
      this.level += (q.level - this.level) * 0.02;
      s(this.surf.g, 0.10 + 0.10 * q.near); s(this.surf.f, 380 + 500 * q.near); s(this.roar.g, 0.55 * q.near + 0.5 * q.tube);
      s(this.wind.g, 0.16 * q.air + 0.05 * q.speed); s(this.wind.f, 600 + 900 * q.speed + 500 * q.air);
      s(this.board.g, q.air > 0.5 ? 0 : 0.035 * q.speed + 0.13 * q.carve, 0.05); s(this.tone.frequency, q.tube > 0.5 ? 900 : 16000, 0.25);
    }
    hit(e) {
      if (!this.ac) return; const t = this.ac.currentTime + 0.005;
      switch (e.type) {
        case 'ember': this.k = t - (this.kt || 0) < 1 ? Math.min((this.k || 0) + 1, 9) : 0; this.kt = t; { const f = this.note(14 + this.k); this.voice('sine', f, t, 0.004, 0.7, 0.13, this.fx); this.voice('sine', f * 2.76, t, 0.002, 0.2, 0.04, this.fx); } break;
        case 'pump': this.hiss(t, 'bandpass', 500, e.good ? 2400 : 1200, 0.28, 0.28 * e.power + 0.05, 1.2); break;
        case 'snap': this.hiss(t, 'highpass', 1500, 5200, 0.5, 0.42 * Math.min(1, e.power)); break;
        case 'launch': this.hiss(t, 'bandpass', 700, 3400, 0.7, 0.06 + 0.28 * Math.min(1, e.power), 0.9); break;
        case 'land': this.hiss(t, 'lowpass', 2600, 220, 0.6, (e.small ? 0.25 : 0.8) * Math.min(1, e.power)); if (!e.small) { const o = this.voice('sine', 120, t, 0.004, 0.3, 0.4, this.fx); o.frequency.exponentialRampToValueAtTime(38, t + 0.2); } break;
        case 'spat': this.hiss(t, 'lowpass', 2800, 300, 0.8, 0.9); break;
        case 'tubeIn': this.voice('sine', this.note(0, -1), t, 0.5, 2.2, 0.22, this.fx); break;
        case 'tubeOut': if (e.time > 0.4) { this.hiss(t, 'bandpass', 300, 4200, 1.0, 0.5); [0, 2, 4, 7].forEach((d, i) => this.voice('triangle', this.note(d + 7), t + i * 0.07, 0.01, 1.4, 0.07, this.fx)); } break;
        case 'trick': if (e.pts > 400) [0, 4].forEach((d, i) => this.voice('triangle', this.note(d + 14), t + i * 0.09, 0.006, 0.8, 0.06, this.fx)); break;
        case 'fall': this.hiss(t, 'lowpass', 3000, 160, 1.1, 0.9); { const o = this.voice('sawtooth', this.note(4), t, 0.02, 1.2, 0.07, this.fx, 900); o.frequency.exponentialRampToValueAtTime(this.note(-3), t + 1); } break;
        case 'bump': this.hiss(t, 'lowpass', 1400, 160, 0.4, 0.7); break;
        case 'thunder': this.hiss(t, 'lowpass', 420, 60, 3.4, 0.5 * e.power, 0.5); this.hiss(t + 0.35, 'lowpass', 240, 50, 2.6, 0.35 * e.power, 0.5); break;
        case 'turn': this.hiss(t, 'bandpass', 240, 2600, 2.4, 0.5, 0.5); this.hiss(t + 0.9, 'lowpass', 1800, 160, 2.6, 0.4); break;
        case 'count': this.voice('sine', this.note(e.last ? 14 : 7), t, 0.004, e.last ? 0.9 : 0.25, 0.14, this.fx); break;
        case 'call': [7, 11, 14].forEach((d, i) => this.voice('triangle', this.note(d), t + i * 0.11, 0.008, 0.9, 0.10, this.fx)); break;
        case 'lit': case 'goal': [0, 2, 4, 7, 9].forEach((d, i) => this.voice('sine', this.note(d + 7), t + i * 0.06, 0.01, 1.2, 0.09, this.fx)); break;
      }
    }
  }
  root.TL.Audio = Audio;
})(window);
