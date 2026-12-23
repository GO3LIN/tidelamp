// Rules and physics. No drawing, no sound, no DOM: it runs the same in Node for the tests.
(function (root) {
  'use strict';
  const { Wave, ss, lerp, clamp } = (typeof module !== 'undefined' && module.exports) ? require('./wave.js') : root.TL;

  const LEVELS = [
    { id: 'glasswater', name: 'Glasswater', note: 'Blue hour. A patient wave.', H: 7, peel: 9.2, grow: 0.050, max: 17, chop: 0.5, buoys: 0,
      marks: [['dist', 600, 'Ride 600 m'], ['embers', 30, 'Gather 30 embers'], ['tube', 2, '2 s under the curtain']] },
    { id: 'stackyard', name: 'Stackyard', note: 'Basalt, bell buoys, amber water.', H: 9.5, peel: 10.6, grow: 0.055, max: 19, chop: 0.9, buoys: 1,
      marks: [['dist', 1000, 'Ride 1,000 m'], ['tube', 4, '4 s under the curtain'], ['airBest', 360, 'Land a 360']] },
    { id: 'moonpull', name: 'Moonpull', note: 'Eclipse. The whole sea stands up.', H: 14, peel: 12.4, grow: 0.060, max: 21.5, chop: 1.2, buoys: 1.5,
      marks: [['dist', 1500, 'Ride 1,500 m'], ['airBest', 720, 'Land a 720'], ['score', 40000, 'Score 40,000']] },
  ];

  const TAU = Math.PI * 2, G = 9.8, AIR_G = 12.5;
  const COSTS = [50, 75, 100]; // glow spent on each relight; after the third there are no more

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  class Sim {
    constructor(levelIndex, seed) {
      this.level = LEVELS[levelIndex]; this.levelIndex = levelIndex;
      this.rand = rng(seed === undefined ? (Math.random() * 1e9) | 0 : seed);
      this.wave = new Wave(this.level.H, this.level.chop);
      this.t = 0; this.events = [];
      this.score = 0; this.mult = 1; this.chainT = 0; this.glow = 30;
      this.stats = { dist: 0, embers: 0, tube: 0, airBest: 0, score: 0, airs: 0, top: 0 };
      this.embers = []; this.buoys = []; this.nextEmber = 60; this.nextBuoy = 170;
      this.stance = 0; this.startX = 0; this.relights = 0;
      // The wave alone carries you barely faster than it peels at the start; it keeps
      // speeding up, so the rest has to come from turns, drops and the spring.
      const p = this.level.peel + 1.2;
      this.push = 1.1 * (0.05 * p + 0.0125 * p * p);
      this.place(26 * this.wave.L);
      this.startX = this.x;
    }
    place(u) {
      const w = this.wave;
      this.mode = 'ride'; this.x = w.xb + u; this.s = 10.4; this.th = -0.45; this.v = this.level.peel + 4.5;
      this.turn = 0; this.charge = 0; this.boost = 0; this.tubeT = 0; this.inTube = false; this.peakTh = 0; this.peakAt = -9;
      this.yaw = 0; this.flip = 0; this.yawV = 0; this.flipV = 0; this.grab = 0; this.safe = 1.6; this.downT = 0;
      this.sync();
    }
    sync() {
      const f = this.surf = this.wave.at(this.x, this.s);
      this.y = f.y; this.z = f.z;
    }
    cost() { return this.relights < COSTS.length ? COSTS[this.relights] : Infinity; }
    emit(type, data) { this.events.push(Object.assign({ type }, data)); }
    trick(name, pts) {
      pts = Math.round(pts * this.mult);
      this.score += pts; this.emit('trick', { name, pts, mult: this.mult });
      this.mult = Math.min(8, this.mult + 0.5); this.chainT = 5;
    }
    peel() {
      const l = this.level;
      return Math.min(l.max, l.peel + l.grow * this.t) + 0.9 * Math.sin(this.t * 0.37) * Math.min(1, this.t / 8);
    }

    step(dt, input) {
      if (this.mode === 'over') { this.t += dt; this.wave.t = this.t; this.wave.xb += this.level.peel * 0.5 * dt; return; }
      this.t += dt; this.wave.t = this.t;
      this.wave.xb += this.peel() * dt;
      if (this.safe > 0) this.safe -= dt;
      if (this.chainT > 0 && this.mode !== 'air' && !this.inTube) { this.chainT -= dt; if (this.chainT <= 0 && this.mult > 1) { this.mult = 1; this.emit('chainEnd'); } }

      if (this.mode === 'ride') this.ride(dt, input);
      else if (this.mode === 'air') this.air(dt, input);
      else if (this.mode === 'down') this.down(dt);

      if (this.mode === 'ride' || this.mode === 'air') {
        const d = Math.max(this.stats.dist, this.x - this.startX);
        this.score += (d - this.stats.dist) * 2; this.stats.dist = d;
        this.stats.top = Math.max(this.stats.top, this.v);
        this.pickups();
      }
      this.stats.score = this.score;
      this.spawn();
    }

    ride(dt, inp) {
      const L = this.wave.L, f = this.surf, w = f.u / L;
      const steep = clamp(f.steep, 0, 1);
      const pocket = Math.exp(-Math.pow((w - 3) / 27, 2));

      // steering
      this.turn += (inp.steer - this.turn) * Math.min(1, dt * 9);
      this.th += this.turn * lerp(3.1, 2.3, clamp(this.v / 22, 0, 1)) * dt;
      if (Math.abs(inp.steer) < 0.1) this.th -= this.th * 1.3 * dt;
      this.th = clamp(this.th, -2.4, 2.4);

      // crouch, then spring
      if (inp.charge) this.charge = Math.min(1, this.charge + dt / 0.55);
      else if (this.charge > 0) {
        const low = this.s > 12 && this.th > -0.4;
        this.boost = this.charge * (low ? 1 : 0.5); this.pop = this.charge; this.popT = 0.22;
        if (this.charge > 0.35) this.emit('pump', { good: low, power: this.boost });
        this.charge = 0;
      }
      if (this.popT > 0) this.popT -= dt; else this.pop = 0;

      let acc = -G * 0.85 * Math.sin(this.th) * steep
        + this.push * pocket * (0.3 + 0.7 * steep)
        - 0.05 * this.v - 0.0125 * this.v * this.v
        - Math.abs(this.turn) * 0.05 * this.v;
      if (this.s > 11.8 && this.turn > 0.2) acc += this.turn * 2.6;           // bottom turn drives
      if (this.boost > 0) { const b = Math.min(this.boost, dt / 0.28); acc += b * 4.2 / dt; this.boost -= b; }
      if (inp.stall) acc -= 6;
      if (w < -9) acc -= 1.3 * ss(-9, -20, w);                                 // the foam ball pulls
      if (this.s > 14.8) acc -= 1.6;
      this.v = clamp(this.v + acc * dt, 2.5, 25);

      const up = this.v * Math.sin(this.th);
      this.x += this.v * Math.cos(this.th) * dt;
      this.s -= up * dt / Math.max(f.metres, 0.05 * f.h);
      if (this.s > 15.3) { this.s = 15.3; if (this.th < 0) this.th += 3.5 * dt; }

      // a hard redirect off the top
      if (this.s < 10.8 && this.th > this.peakTh) { this.peakTh = this.th; this.peakAt = this.t; }
      if (this.peakTh > 0.5 && this.th < -0.2) {
        if (this.t - this.peakAt < 1.1 && this.v > 7) { this.trick('Top turn', 90 + this.v * 8); this.emit('snap', { power: this.v / 20 }); }
        this.peakTh = 0;
      } else if (this.t - this.peakAt > 1.2) this.peakTh = 0;

      const ph = this.wave.phase(this.x - this.wave.xb);
      const top = lerp(6.5, 10.1, ss(1.25, 1.6, ph));
      if (this.s < top) {
        if (ph < 1.75 && up > 4) return this.launch(up);
        if (ph >= 1.75 && up > 6.5 && this.safe <= 0) { this.s = top; this.sync(); return this.fall('Thrown with the lip'); }
        this.s = top; this.th = Math.min(this.th, 0) - 3 * dt;
      }
      this.sync();

      // the tube
      const inside = ph > 1.7 && this.s > 9.9 && this.s < 14.3;
      if (inside) {
        if (!this.inTube) { this.inTube = true; this.tubeT = 0; this.emit('tubeIn'); }
        this.tubeT += dt; this.stats.tube = Math.max(this.stats.tube, this.tubeT);
        this.score += 260 * this.mult * dt; this.glow = Math.min(100, this.glow + 6 * dt); this.chainT = Math.max(this.chainT, 2);
      } else if (this.inTube && ph < 1.6) {
        this.inTube = false;
        if (this.tubeT > 0.4) this.trick(this.tubeT > 3 ? 'Long dark' : 'Through the curtain', 250 + this.tubeT * 320);
        this.emit('tubeOut', { time: this.tubeT });
      }

      const u = (this.x - this.wave.xb) / L;
      if (this.safe <= 0) {
        if (ph > 1.95 && this.s >= 14.3) return this.fall('Under the falling lip');
        if (u < -24) return this.fall('Swallowed by the foam');
      }
    }

    launch(up) {
      const h = this.surf.h, from = [this.x, this.y, this.z];
      const lip = this.wave.at(this.x, 6.8);
      this.mode = 'air'; this.inTube = false;
      this.y = Math.max(this.y, lip.y) + 0.1; this.z = lip.z;
      this.vy = Math.min(up * 0.86 + (this.pop || 0) * 3.2 + (this.charge || 0) * 1.5, 19);
      this.vx = Math.max(this.v * Math.cos(this.th), this.peel() * 0.8);
      const T = (this.vy + Math.sqrt(this.vy * this.vy + 2 * AIR_G * Math.max(0, this.y - 0.5 * h))) / AIR_G;
      this.vz = (0.34 * h - this.z) / T;
      this.airT = 0; this.y0 = this.y; this.apex = this.y; this.yaw = 0; this.flip = 0; this.yawV = 0; this.flipV = 0; this.grab = 0; this.charge = 0;
      this.emit('launch', { power: this.vy / 14, from });
    }

    air(dt, inp) {
      this.airT += dt;
      this.vy -= AIR_G * dt;
      this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
      this.apex = Math.max(this.apex, this.y);
      const spin = (pos, vel, cmd, rate, period) => {
        if (Math.abs(cmd) > 0.15) vel += (cmd * rate - vel) * Math.min(1, dt * 7);
        else vel += ((Math.round((pos + vel * 0.12) / period) * period - pos) * 42 - vel * 10) * dt;
        return vel;
      };
      this.yawV = spin(this.yaw, this.yawV, inp.steer, 7.2, Math.PI);
      this.flipV = spin(this.flip, this.flipV, inp.pitch, 6.4, TAU);
      this.yaw += this.yawV * dt; this.flip += this.flipV * dt;
      if (inp.charge) this.grab += dt;

      if (this.vy < 0) {
        const s = this.under(this.x, this.z), f = this.wave.at(this.x, s);
        if (this.y <= f.y + 0.05) this.land(s, f);
      }
    }
    // highest s (lowest on the wave) whose water lies directly under z
    under(x, z) {
      let hi = 15.3, lo = 6.6;
      const ph = this.wave.phase(x - this.wave.xb);
      if (ph > 1.3) lo = 10;
      for (let s = hi; s > lo; s -= 0.15) if (this.wave.at(x, s).z <= z) return s;
      return lo;
    }
    land(s, f) {
      const off = (a, p) => Math.abs(a - Math.round(a / p) * p);
      const from = [this.x, this.y, this.z];
      const clean = off(this.yaw, Math.PI) < 0.85 && off(this.flip, TAU) < 0.9;
      const spins = Math.round(Math.abs(this.yaw) / Math.PI) * 180, flips = Math.round(Math.abs(this.flip) / TAU);
      this.s = clamp(s, 7, 15); this.mode = 'ride';
      this.v = clamp(Math.hypot(this.vx, this.vy * 0.75), 9, 21);
      this.th = -Math.atan2(-this.vy * 0.5, this.vx); this.turn = 0; this.peakTh = 0;
      this.sync();
      this.emit('land', { power: Math.min(1.5, -this.vy / 12), from, clean });
      if (f.ph > 1.95) return this.fall('Landed behind the curtain', true);
      if (!clean) return this.fall(off(this.flip, TAU) >= 0.9 ? 'Caught mid-flip' : 'Caught sideways', true);
      if (Math.round(this.yaw / Math.PI) % 2) this.stance ^= 1;
      this.stats.airs++;
      this.stats.airBest = Math.max(this.stats.airBest, spins + flips * 360);
      const parts = [];
      if (flips) parts.push(flips > 1 ? ['', '', 'Double', 'Triple'][Math.min(flips, 3)] + ' tumble' : 'Tumble');
      if (spins) parts.push(spins + '');
      if (this.grab > 0.35) parts.push('lamp hold');
      const rise = Math.max(0, this.apex - this.y0);
      this.trick(parts.length ? parts.join(' + ') : (rise > 2.5 ? 'High float' : 'Hop'),
        rise * 40 + this.airT * 60 + spins * 1.5 + flips * 650 + Math.min(this.grab, 1.5) * 220);
      this.yaw = this.flip = 0;
    }

    fall(why, force) {
      if (this.safe > 0 && !force) return;
      this.mode = 'down'; this.downT = 0; this.why = why; this.inTube = false; this.mult = 1; this.chainT = 0;
      this.saved = this.glow >= this.cost();
      this.emit('fall', { why, saved: this.saved });
    }
    down(dt) {
      this.downT += dt;
      this.v *= Math.exp(-1.2 * dt); this.x += this.v * 0.6 * dt;
      this.s = lerp(this.s, 14.4, Math.min(1, dt * 2)); this.sync();
      this.yaw += 5 * dt; this.flip += 7 * dt;
      if (this.downT > 1.7) {
        if (this.saved) { this.glow -= this.cost(); this.relights++; this.place(30 * this.wave.L); this.emit('relight'); }
        else { this.mode = 'over'; this.emit('over'); }
      }
    }

    // Embers sit on the wave in lines worth surfing; buoys ask for a change of line.
    spawn() {
      const ahead = this.x + 150;
      while (this.nextEmber < ahead) {
        const r = this.rand(), n = 5 + (this.rand() * 4 | 0), x0 = this.nextEmber;
        const base = 9.6 + this.rand() * 3, amp = 1 + this.rand() * 1.6, dir = this.rand() < 0.5 ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const k = i / (n - 1);
          let s, lift = 0;
          if (r < 0.5) s = base + dir * amp * Math.sin(k * Math.PI * 2);        // carve line
          else if (r < 0.8) s = lerp(13.6, 8.2, dir > 0 ? k : 1 - k);           // climb or drop
          else { s = 6.8; lift = 2 + 3.2 * Math.sin(k * Math.PI); }              // above the lip
          this.embers.push({ x: x0 + i * 4.6, s: clamp(s, 6.8, 14.2), lift, seed: this.rand() * 10 });
        }
        this.nextEmber += n * 4.6 + 22 + this.rand() * 30;
      }
      if (this.level.buoys) while (this.nextBuoy < ahead) {
        this.buoys.push({ x: this.nextBuoy, s: 11.6 + this.rand() * 2.6, seed: this.rand() * 10 });
        this.nextBuoy += (70 + this.rand() * 90) / this.level.buoys;
      }
      const cut = this.wave.xb - 14 * this.wave.L;
      if (this.embers.length && this.embers[0].x < cut) this.embers = this.embers.filter(e => e.x >= cut);
      if (this.buoys.length && this.buoys[0].x < cut) this.buoys.shift();
    }
    emberPos(e) {
      const f = this.wave.at(e.x, e.s), o = 0.9 + 0.15 * Math.sin(this.t * 2 + e.seed);
      return [e.x, f.y + f.ny * o + e.lift, f.z + f.nz * o];
    }
    buoyPos(b) { const f = this.wave.at(b.x, b.s); return [b.x, f.y, f.z, f.ny, f.nz]; }
    pickups() {
      const cy = this.y + (this.mode === 'air' ? 0.6 : this.surf.ny * 0.8), cz = this.z + (this.mode === 'air' ? 0 : this.surf.nz * 0.8);
      for (let i = this.embers.length - 1; i >= 0; i--) {
        const e = this.embers[i];
        if (Math.abs(e.x - this.x) > 2.4) continue;
        const p = this.emberPos(e);
        if (Math.hypot(p[0] - this.x, p[1] - cy, p[2] - cz) < 2.1) {
          this.embers.splice(i, 1); this.stats.embers++;
          this.glow = Math.min(100, this.glow + 6); this.score += 25 * this.mult; this.chainT = Math.max(this.chainT, 2.5);
          this.emit('ember', { pos: p });
        }
      }
      if (this.safe <= 0) for (const b of this.buoys) {
        if (Math.abs(b.x - this.x) > 1.6) continue;
        const p = this.buoyPos(b);
        if (Math.hypot(p[0] - this.x, p[1] - this.y, p[2] - this.z) < 1.35) { b.x -= 1e4; return this.fall('Rang a bell buoy', true); }
      }
    }
  }

  // A competent rider for the title screen and the tests.
  class Bot {
    constructor(seed) { this.r = rng(seed || 7); this.up = true; this.want = 0; this.T = 0; this.plan(); }
    plan() { this.high = 8.6 + this.r() * 2.4; this.low = 12.4 + this.r() * 0.9; this.jump = this.r() < 0.4; this.spin = this.r() < 0.6 ? (this.r() < 0.5 ? 1 : -1) : 0; }
    input(sim) {
      const i = { steer: 0, pitch: 0, charge: false, stall: false };
      if (sim.mode === 'air') {
        const T = (sim.vy + Math.sqrt(Math.max(0, sim.vy * sim.vy + 25 * (sim.y - sim.wave.H * 0.5)))) / AIR_G;
        if (T > 0.65) i.steer = this.spin;
        return i;
      }
      const u = (sim.x - sim.wave.xb) / sim.wave.L, ph = sim.wave.phase(sim.x - sim.wave.xb);
      if (ph > 1.35) { // in or near the tube: hold the middle of the wall and run
        i.steer = clamp((sim.s - 12.2) * 0.9 - sim.th * 1.6, -1, 1); i.charge = (sim.t % 0.8) < 0.55; return i;
      }
      if (this.up && sim.s < this.high && !(this.jump && u > 14)) { this.up = false; }
      if (!this.up && sim.s > this.low) { this.up = true; this.plan(); }
      let th = this.up ? (this.jump && u > 14 ? 1.15 : 0.7) : -0.75;
      for (const b of sim.buoys) if (b.x > sim.x && b.x - sim.x < 16 && Math.abs(b.s - sim.s) < 1.6) th = b.s > sim.s ? 0.6 : -0.7;
      i.steer = clamp((th - sim.th) * 2.2, -1, 1);
      i.charge = !this.up || sim.s > 12.3;
      i.stall = u > 42;
      return i;
    }
  }

  const api = { Sim, Bot, LEVELS, COSTS, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TL = Object.assign(root.TL || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
