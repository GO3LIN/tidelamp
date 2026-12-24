// Rules and physics. No drawing, no sound, no DOM: it runs the same in Node for the tests.
(function (root) {
  'use strict';
  const { Sea, DRIFT, hash, ss, lerp, clamp } = (typeof module !== 'undefined' && module.exports) ? require('./wave.js') : root.TL;

  const LEVELS = [
    { id: 'glasswater', name: 'Glasswater', note: 'Blue hour. Long clean lines.', H: [4, 9], huge: 16, gap: 105, chop: 0.5, stacks: 0.42,
      marks: [['lit', 5, 'Light 5 stacks'], ['waves', 30, 'Cross 30 waves'], ['tube', 2, '2 s in the tube']] },
    { id: 'stackyard', name: 'Stackyard', note: 'Basalt everywhere, amber water.', H: [5, 12], huge: 20, gap: 122, chop: 0.8, stacks: 0.75,
      marks: [['lit', 15, 'Light 15 stacks'], ['airBest', 540, 'Land a 540'], ['tube', 4, '4 s in the tube']] },
    { id: 'moonpull', name: 'Moonpull', note: 'Eclipse. The whole sea stands up.', H: [7, 15], huge: 26, gap: 146, chop: 1.1, stacks: 0.5,
      marks: [['kmh', 170, 'Reach 170 km/h'], ['airBest', 900, 'Land a 900'], ['score', 100000, 'Score 100,000']] },
    // broad daylight over a pale reef, and nothing small in it: rise lifts the stacks clear of the crests, cruise is the pace of a long swell
    { id: 'bluewater', name: 'Bluewater', note: 'Daylight. Clear water, giants only.', H: [15, 25], huge: 32, gap: 210, chop: 0.45, stacks: 0.42, rise: 20, cruise: 30,
      marks: [['lit', 5, 'Light 5 stacks'], ['tube', 15, '15 s in the tube'], ['score', 100000, 'Score 100,000']] },
    // the storm that rooms ride in; it is not on the list of seas to ride alone
    { id: 'unchained', name: 'Unchained', note: 'The storm. Five minutes, everyone at once.', room: true, H: [16, 30], huge: 40, gap: 250, chop: 1.15, stacks: 0.42, rise: 27, cruise: 28, marks: [],
      // a minute each of the five above. Only what may change under a rider: the size of waves yet to rise, and the chop
      seas: [{ lo: 16, hi: 23, huge: 31, chop: 0.5 }, { lo: 17, hi: 25, huge: 34, chop: 0.8 }, { lo: 18, hi: 27, huge: 36, chop: 1.05 }, { lo: 17, hi: 27, huge: 36, chop: 0.45 }, { lo: 20, hi: 32, huge: 42, chop: 1.2 }] },
  ];

  const PI = Math.PI, TAU = PI * 2;
  const G = 12, AIR_G = 13.5, CRUISE = 23, TOP = 54;
  const CELL = 250, REACH = 6; // sea stacks live on a loose grid

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const wrap = a => a - TAU * Math.round(a / TAU);

  // Heading a: 0 is +x along the rows, +90 degrees runs with the swell (+z), -90 meets the faces.
  class Sim {
    // at: { t, x, k } joins a sea that is already running, somewhere other than its middle
    constructor(levelIndex, seed, at) {
      this.level = LEVELS[levelIndex]; this.levelIndex = levelIndex; this.seed = seed === undefined ? (Math.random() * 1e6) | 0 : seed;
      this.rand = rng(this.seed); this.sea = new Sea(this.level, this.seed); this.sea.loop = !!(at && at.loop); this.t = this.sea.t = (at && at.t) || 0; this.events = [];
      this.score = 0; this.mult = 1; this.chainT = 0; this.glow = 45;
      this.stats = { dist: 0, waves: 0, lit: 0, tube: 0, airBest: 0, airs: 0, embers: 0, kmh: 0, score: 0 };
      this.embers = []; this.rush = []; this.stacks = []; this.lit = new Set(); this.stance = 0;
      this.x = (at && at.x) || 0; this.k = (at && at.k) || 0; this.s = 15.6; this.a = -PI / 2 + 0.45; this.v = CRUISE; this.stand(); this.sync();
      this.lane = Math.floor(this.z / (2 * this.sea.B)); this.survey(true);
    }
    stand() {
      this.mode = 'ride'; this.turn = 0; this.charge = 0; this.pop = 0; this.popT = 0; this.boost = 0; this.tubeT = 0; this.inTube = false; this.carve = 0;
      this.yaw = 0; this.flip = 0; this.yawV = 0; this.flipV = 0; this.grab = 0; this.airT = 0; this.vx = this.vy = this.vz = 0; this.flare = 0;
    }
    get drift() { return this.t * DRIFT; }
    sync() { const f = this.surf = this.sea.at(this.k, this.x, this.s); this.y = f.y; this.z = f.z; return f; }
    fwd() { const f = this.surf, c = Math.cos(this.a), n = Math.sin(this.a); return [c, n * f.ty, n * f.tz]; }
    emit(type, data) { this.events.push(Object.assign({ type }, data)); }
    // power is what it puts in the lamp, as a share of a full one; the multiplier only counts for score
    trick(name, pts, power) {
      pts = Math.round(pts * this.mult); this.score += pts; this.emit('trick', { name, pts, mult: this.mult, power });
      this.mult = Math.min(10, this.mult + 0.5); this.chainT = 6; this.glow = Math.min(100, this.glow + power);
    }

    step(dt, inp) {
      this.t += dt; this.sea.t = this.t; const x = this.x, z = this.z;
      if (this.chainT > 0 && this.mode !== 'air' && !this.inTube) { this.chainT -= dt; if (this.chainT <= 0) this.mult = 1; }
      if (this.mode === 'ride') this.ride(dt, inp); else if (this.mode === 'air') this.air(dt, inp); else this.down(dt);
      const d = Math.hypot(this.x - x, this.z - z); if (d < 5) this.stats.dist += d;
      if (this.mode !== 'down') { this.stats.kmh = Math.max(this.stats.kmh, this.speed() * 3.6); this.pickups(); this.crossing(); }
      this.world(); this.stats.score = this.score;
    }
    speed() { return this.mode === 'air' ? Math.hypot(this.vx, this.vy, this.vz) : this.v; }
    flaring(dt, inp) { // burn lamp for speed
      const on = inp.flare && this.glow > 0.5; if (on) this.glow = Math.max(0, this.glow - 20 * dt); this.flare += ((on ? 1 : 0) - this.flare) * Math.min(1, dt * 8); return on;
    }

    ride(dt, inp) {
      const f = this.surf, steepZ = Math.abs(f.ty), wasS = this.s, wall = this.s > 8 && this.s < 14.3;
      this.turn += (inp.steer - this.turn) * Math.min(1, dt * 9);
      this.a -= this.turn * lerp(2.9, 1.75, clamp((this.v - 12) / 30, 0, 1)) * (inp.stall ? 1.35 : 1) * dt;
      // the slope draws the nose downhill; the water running up a face mostly holds a line along it
      const idle = Math.abs(inp.steer) < 0.1;
      this.a += -G * Math.cos(this.a) * f.ty * (wall && idle ? 0.10 : 0.26) / Math.max(this.v, 6) * dt;

      if (inp.charge) this.charge = Math.min(1, this.charge + dt / 0.45);
      else if (this.charge > 0) {
        if (this.charge > 0.3) { const low = this.s > 12.4 || this.s < 3; this.boost = this.charge * (low ? 1 : 0.6); this.emit('pump', { good: low, power: this.boost }); }
        this.pop = this.charge; this.popT = 0.25; this.charge = 0;
      }
      if (this.popT > 0) this.popT -= dt; else this.pop = 0;

      const climb = Math.sin(this.a) * f.ty, foam = f.ph > 2.3 && this.s < 14.5 && this.s > 3;
      // in a tube, barely outrun the break, least of all on a big wave: the wave decides how long it lasts.
      // It is speed along the wave that counts, so steering up or down the wall must not cost any.
      const cruise = this.inTube ? (f.peel + Math.max(0.3, 0.84 - 0.28 * f.L)) / Math.max(0.5, Math.abs(Math.cos(this.a))) : foam ? 15 : inp.stall ? 7 : this.level.cruise || CRUISE;
      // the sea carries a rider up its usual waves; a giant has to be climbed on speed or lamp
      const push = climb > 0.15 && !this.inTube ? Math.pow(Math.min(1, this.level.H[1] / f.h), 3) : 1;
      let acc = -G * climb + (this.v < cruise ? (cruise - this.v) * 0.75 * push : -(this.v - cruise) * (inp.stall ? 1.1 : this.inTube ? 1.6 : foam ? 0.8 : 0.085));
      if (!this.inTube) acc -= Math.abs(this.turn) * 0.045 * this.v;
      if (this.boost > 0) { const b = Math.min(this.boost, dt / 0.25); acc += b * 6 / dt; this.boost -= b; }
      if (this.flaring(dt, inp)) acc += 19;
      this.v = clamp(this.v + acc * dt, 4, TOP);
      if (this.v < 8 && climb > 0.25) this.a = Math.atan2(Math.sin(this.a) + (f.ty < 0 ? 1 : -1) * 5 * dt, Math.cos(this.a)); // out of steam: fall off downhill

      if (this.inTube) { // hold the middle of the wall unless told otherwise
        const along = f.side > 0 ? 0 : PI, off = wrap(this.a - along), want = clamp((12.1 - this.s) * 0.35, -0.5, 0.5) * (f.side > 0 ? 1 : -1);
        if (idle) this.a += (want - off) * Math.min(1, dt * 6);
      }

      const n = Math.sin(this.a);
      this.x += this.v * Math.cos(this.a) * dt; this.s += this.v * n * dt / Math.max(f.metres, 0.04 * f.h, 0.05);
      if (this.s < 0) { this.k--; this.s += 16; } else if (this.s > 16) { this.k++; this.s -= 16; }
      const g = this.sea.at(this.k, this.x, this.s), up = -this.v * n;

      if (g.ph > 1.25) {
        if (g.ph > 2.42 && this.s > 7.15 && this.s < 14.4) { // solid foam: go over it, or get pushed out of it
          if (this.inTube) { this.inTube = false; this.v *= 0.7; this.s = 14.6; this.a = Math.atan2(0.8, Math.cos(this.a)); this.endTube(false); this.emit('spat'); }
          else this.s = wasS > 14 || (wasS > 9 && n < 0) ? 7.1 : 14.5;
          this.hold();
          return;
        }
        if (this.s > 8 && this.s < 10.3) {
          if (up > 7) return this.launch(up, true);
          this.s = 10.3; this.a = Math.atan2(0.45, Math.cos(this.a));
        } else if (this.s <= 8 && this.s > 7.15) return this.launch(up, false); // dropped off the front of the lip
      }
      // Leave the water when it curves away faster than gravity can follow. Crouching hugs a drop.
      const dn = ((g.tz - f.tz) * f.nz + (g.ty - f.ty) * f.ny) * n * this.v / dt, hug = n > 0 && inp.charge;
      const crest = this.s > 2.5 && this.s < 8.8 && Math.abs(this.s - wasS) < 2;
      if (crest && dn + G * f.ny < -4 && !hug && this.v > 11) return this.launch(up, false);
      this.sync();
      this.tube();

      // hard turns high on the wave
      if (this.s > 5.5 && this.s < 11 && this.v > 14 && Math.abs(this.turn) > 0.6) { this.carve += Math.abs(this.turn) * dt * 2; if (this.carve > 1.1) { this.carve = -1.5; this.trick('Top turn', 120 + this.v * 7, 8); this.emit('snap', { power: this.v / 26 }); } }
      else this.carve += (0 - this.carve) * Math.min(1, dt * 2);
      if (steepZ > 0.5 && this.v > 30) this.score += 40 * this.mult * dt;
    }
    hold() { const p = [this.x, this.y, this.z]; this.sync(); this.emit('shift', { from: p }); }

    tube() {
      const f = this.surf, inside = f.ph > 1.68 && f.ph < 2.43 && this.s > 9.9 && this.s < 14.35;
      if (inside) {
        if (!this.inTube) { this.inTube = true; this.tubeT = 0; this.emit('tubeIn'); }
        this.stats.tube = Math.max(this.stats.tube, this.tubeT); this.score += 300 * this.mult * this.dtTube(); this.chainT = Math.max(this.chainT, 2);
      } else if (this.inTube && (f.ph < 1.58 || this.s >= 14.35)) { this.inTube = false; this.endTube(true); }
    }
    dtTube() { const d = this.t - (this.tubeAt || 0); this.tubeAt = this.t; const k = d > 0.1 ? 0 : d; this.tubeT += k; this.glow = Math.min(100, this.glow + 14 * k); return k; }
    endTube(clean) { if (clean && this.tubeT > 0.5) this.trick(this.tubeT > 3 ? 'Long dark' : 'Through the curtain', 300 + this.tubeT * 380, 10); this.emit('tubeOut', { time: clean ? this.tubeT : 0 }); this.tubeT = 0; }

    launch(up, lip) {
      const from = [this.x, this.y, this.z], f = this.surf, n = Math.sin(this.a), pop = Math.max(this.pop, this.charge) * 4.5;
      if (this.inTube) { this.inTube = false; this.endTube(true); }
      this.vx = this.v * Math.cos(this.a);
      if (lip) { const o = this.sea.at(this.k, this.x, 6.6); this.y = o.y + 0.1; this.z = o.z; this.vy = up * 0.84 + pop; this.vz = this.v * n * 0.42; }
      else { this.vy = this.v * n * f.ty * 0.92 + pop * (n < 0 || f.ty > -0.3 ? 1 : 0.3); this.vz = this.v * n * Math.max(Math.abs(f.tz), 0.40); this.y += 0.05; }
      this.vy = Math.min(this.vy, 25);
      this.mode = 'air'; this.airT = 0; this.y0 = this.apex = this.y; this.yaw = this.flip = this.yawV = this.flipV = this.grab = 0; this.charge = 0; this.pop = 0;
      this.emit('launch', { power: Math.max(0, this.vy) / 16, from });
    }

    air(dt, inp) {
      this.airT += dt; this.vy -= AIR_G * dt;
      if (this.flaring(dt, inp)) { this.vx += Math.cos(this.a) * 13 * dt; this.vz += Math.sin(this.a) * 13 * dt; this.vy += 5 * dt; }
      this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; this.apex = Math.max(this.apex, this.y);
      const spin = (pos, vel, cmd, rate, period) => Math.abs(cmd) > 0.15 ? vel + (cmd * rate - vel) * Math.min(1, dt * 7)
        : vel + ((Math.round((pos + vel * 0.12) / period) * period - pos) * 42 - vel * 10) * dt;
      this.yawV = spin(this.yaw, this.yawV, this.airT > 0.12 ? inp.steer : 0, 7.4, PI); this.flipV = spin(this.flip, this.flipV, this.airT > 0.12 ? inp.pitch : 0, 6.6, TAU);
      this.yaw += this.yawV * dt; this.flip += this.flipV * dt; if (inp.charge && this.airT > 0.3) this.grab += dt;
      const u = this.sea.under(this.x, this.z);
      if (this.y <= u.y + 0.03 && (this.vy < 0 || this.airT > 0.12)) this.land();
      else if (this.y < -30) { this.y = 5; this.vy = 0; }
    }
    land() {
      const off = (a, p) => Math.abs(a - Math.round(a / p) * p), from = [this.x, this.y, this.z], q = this.sea.nearest(this.x, this.y, this.z), V = Math.hypot(this.vx, this.vy, this.vz);
      this.k = q.k; this.s = q.s; let f = this.sea.at(this.k, this.x, this.s);
      if (f.ph > 1.25 && this.s > 6.9 && this.s < 10.6) { this.s = f.ph > 2.42 || this.y > f.h * 0.75 ? 6.6 : 13.6; }
      if (f.ph > 2.42 && this.s >= 10.6 && this.s < 14.4) this.s = 7;
      this.sync(); f = this.surf;
      const F = this.fwd(), along = this.vx * F[0] + this.vy * F[1] + this.vz * F[2];
      if (along < -0.25 * V) this.a = Math.atan2(-Math.sin(this.a), Math.cos(this.a));
      const into = -(this.vy * f.ny + this.vz * f.nz);
      this.v = clamp(Math.max(Math.abs(along), Math.hypot(this.vx, this.vz) * 0.96, V * 0.66), 9, TOP);
      const small = this.airT < 0.55 && Math.abs(this.yaw) < 1 && Math.abs(this.flip) < 1;
      const clean = small || (off(this.yaw, PI) < 0.95 && off(this.flip, TAU) < 1);
      const spins = Math.round(Math.abs(this.yaw) / PI) * 180, flips = Math.round(Math.abs(this.flip) / TAU), rise = this.apex - Math.min(this.y0, this.y);
      this.mode = 'ride'; this.turn = 0; this.carve = 0; this.emit('land', { power: clamp(into / 16, 0.1, 1.5), from, clean, small });
      if (!clean) return this.fall(off(this.flip, TAU) >= 1 ? 'Caught mid-tumble' : 'Caught sideways');
      if (Math.round(this.yaw / PI) % 2) this.stance ^= 1;
      if (!small) {
        this.stats.airs++; this.stats.airBest = Math.max(this.stats.airBest, spins + flips * 360);
        const parts = []; if (flips) parts.push(flips > 1 ? (flips > 2 ? 'Triple' : 'Double') + ' tumble' : 'Tumble'); if (spins) parts.push('' + spins); if (this.grab > 0.4) parts.push('lamp hold');
        if (parts.length || rise > 4) this.trick(parts.length ? parts.join(' + ') : rise > 12 ? 'Moonshot' : 'Float', rise * 18 + this.airT * 60 + spins * 1.6 + flips * 700 + Math.min(this.grab, 1.5) * 240,
          Math.min(45, 6 + Math.min(rise * 0.35, 8) + spins / 30 + flips * 14 + Math.min(this.grab, 1.5) * 4));
      }
      this.yaw = this.flip = 0;
    }
    fall(why) { this.mode = 'down'; this.downT = 0; this.mult = 1; this.chainT = 0; this.glow = Math.max(this.glow - 12, 0); this.emit('fall', { why }); }
    down(dt) { // a second in the wash, then up and riding again
      this.downT += dt; this.v = Math.max(5, this.v * Math.exp(-1.3 * dt)); this.x += this.v * 0.6 * Math.cos(this.a) * dt; this.sync(); this.yaw += 5 * dt; this.flip += 6 * dt;
      if (this.downT > 1.15) { const v = this.v, wasS = this.s; this.stand(); this.v = Math.max(v, 15); if (this.surf.ph > 1.25 && wasS > 7 && wasS < 14.4) { this.s = 14.8; this.sync(); } this.emit('up'); }
    }

    crossing() {
      const w = 2 * this.sea.B, n = Math.floor(this.z / w), zl = this.z - Math.round(this.z / w) * w;
      if (n !== this.lane && Math.abs(zl) > 5) { this.stats.waves += Math.abs(n - this.lane); this.lane = n; this.score += 30 * this.mult; this.chainT = Math.max(this.chainT, this.mult > 1 ? 3 : 0); this.emit('cross'); }
    }

    // ----- things out on the water -----
    survey(force) {
      const cx = Math.floor(this.x / CELL), cz = Math.floor((this.z + this.drift) / CELL); if (!force && cx === this.cx && cz === this.cz) return; this.cx = cx; this.cz = cz;
      const S = this.seed, out = [];
      for (let i = cx - REACH; i <= cx + REACH; i++) for (let j = cz - REACH; j <= cz + REACH; j++) {
        if (hash(i, j, S + 31) > this.level.stacks || (i === 0 && j === 0)) continue;
        const r = rng((hash(i, j, S + 32) * 1e9) | 0), x = (i + 0.2 + 0.6 * r()) * CELL, zw = (j + 0.2 + 0.6 * r()) * CELL, h = 18 + (this.level.rise || 0) + 44 * r() * r(), cols = [], rings = r() < 0.4 ? 3 : 2, rad = 1.9 + 1.1 * r(), lx = r() - 0.5, lz = r() - 0.5; let R = 0;
        // columns packed edge to edge, tallest in the middle, falling away to one side
        for (let u = -rings; u <= rings; u++) for (let v = Math.max(-rings, -u - rings); v <= Math.min(rings, -u + rings); v++) {
          const cx = rad * 1.5 * u, cz = rad * 1.732 * (v + u / 2), d = Math.hypot(cx, cz), q = d / (rad * 1.732 * rings), hh = d < 0.1 ? h : h * clamp(1 - Math.pow(q, 1.3) * 0.72 + (cx * lx + cz * lz) / (rad * rings) * 0.30, 0.08, 0.94) * (0.74 + 0.34 * r());
          if (q > 0.8 && r() < 0.28) continue; cols.push([cx, cz, rad * 0.985, hh]); R = Math.max(R, d + rad);
        }
        const top = [0, 0, rad, h];
        const id = i + ',' + j; out.push({ id, x, zw, r: R, h: top[3], top, cols, lit: this.lit.has(id) });
      }
      this.stacks = out;
    }
    light(id) { this.lit.add(id); const s = this.stacks.find(q => q.id === id); if (s) s.lit = true; return s; } // someone else got there first
    // Catch up with a clock that ran on without us, and take the water as it is now.
    jump(t) { this.t = this.sea.t = t; this.tubeAt = 0; if (this.mode !== 'air') { const v = this.v; this.stand(); this.v = v; this.s = 15.2; } else this.y = Math.max(this.y, this.sea.under(this.x, this.z).y + 1); if (this.mode !== 'air') this.sync(); this.lane = Math.floor(this.z / (2 * this.sea.B)); this.survey(true); }
    lampPos(s) { return [s.x + s.top[0], s.h + 2.4, s.zw + s.top[1] - this.drift]; }
    nearestDark() { let b = null, d = 1e9; for (const s of this.stacks) if (!s.lit) { const e = Math.hypot(s.x - this.x, s.zw - this.drift - this.z); if (e < d) { d = e; b = s; } } return b && { s: b, d }; }
    world() {
      this.survey(false);
      for (const s of this.stacks) {
        const dx = this.x - s.x, dz = this.z - (s.zw - this.drift), d = Math.hypot(dx, dz); if (d > s.r + 26) continue;
        if (!s.lit && this.mode !== 'down') { s.lit = true; this.lit.add(s.id); this.stats.lit++; this.trick('Stack lit', 800, 100); this.emit('lit', { pos: this.lampPos(s), id: s.id }); }
        if (d < s.r + 1 && this.y < s.h + 2 && this.mode !== 'down') { // glance off the rock rather than end the ride
          const px = dx / (d || 1), pz = dz / (d || 1), c = Math.cos(this.a), n = Math.sin(this.a), dot = c * px + n * pz;
          if (dot < 0) { this.a = Math.atan2(n - 1.7 * dot * pz, c - 1.7 * dot * px); this.v *= 0.8; if (this.mode === 'air') { const e = this.vx * px + this.vz * pz; this.vx -= 1.7 * e * px; this.vz -= 1.7 * e * pz; } this.emit('bump'); }
          this.x += px * 0.6; if (this.mode === 'air') this.z += pz * 0.6; else { this.s = clamp(this.s + pz * 0.6 / Math.max(this.surf.metres, 0.5), 0, 16); this.sync(); }
        }
      }
      for (let i = this.embers.length - 1; i >= 0; i--) { const e = this.embers[i]; if (Math.hypot(e.x - this.x, e.k * 2 * this.sea.B - this.z) > 420) this.embers.splice(i, 1); }
      if (this.embers.length < 70) this.scatter();
    }
    // Lines of embers laid where a good line would go: up a face and over, along a wall, down a back.
    scatter() {
      const r = this.rand, a = this.a + (r() - 0.5) * 2.4, d = (this.embers.length < 20 ? 50 : 170) + r() * 190, x = this.x + Math.cos(a) * d, k = this.sea.rowAt(this.z + Math.sin(a) * d), n = 6, kind = r(), sl = (r() - 0.5) * 3, side = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const q = i / (n - 1); let e;
        if (kind < 0.45) e = { x: x + i * sl, s: lerp(14.4, 7.2, q), lift: 0 }; else if (kind < 0.7) e = { x: x + side * i * 6, s: 11.4 + Math.sin(q * PI) * -2, lift: 0 };
        else if (kind < 0.85) e = { x: x + i * sl, s: lerp(7, 2.2, q), lift: 3 + 7 * Math.sin(q * PI) }; else e = { x: x + i * sl, s: lerp(1, 5.4, q), lift: 0 };
        this.embers.push(Object.assign(e, { k, seed: r() * 10 }));
      }
    }
    emberPos(e) { const f = this.sea.at(e.k, e.x, f_s(e, this.sea)), o = 1.0 + 0.15 * Math.sin(this.t * 2 + e.seed); return [e.x, f.y + Math.max(f.ny, 0.2) * o + e.lift, f.z + f.nz * o]; }
    pickups() {
      for (let i = this.embers.length - 1; i >= 0; i--) {
        const e = this.embers[i]; if (Math.abs(e.x - this.x) > 4) continue; const p = this.emberPos(e);
        if (Math.hypot(p[0] - this.x, p[1] - this.y - 0.8, p[2] - this.z) < 3.1) { this.embers.splice(i, 1); this.stats.embers++; this.glow = Math.min(100, this.glow + 6); this.score += 25 * this.mult; if (this.mult > 1) this.chainT = Math.max(this.chainT, 3); this.emit('ember', { pos: p }); }
      }
      for (let i = this.rush.length - 1; i >= 0; i--) { // the shared ones of an ember rush: bigger, and worth going out of the way for
        const e = this.rush[i]; if (Math.abs(e.x - this.x) > 6) continue; const p = this.emberPos(e);
        if (Math.hypot(p[0] - this.x, p[1] - this.y - 0.8, p[2] - this.z) < 5) { this.rush.splice(i, 1); this.glow = Math.min(100, this.glow + 6); this.score += 400; this.emit('ember', { pos: p, gold: e.gold }); }
      }
    }
  }
  // embers on a lip that has started to throw ride on top of it
  function f_s(e, sea) { const l = sea.local(e.k, e.x); return l.ph > 1.25 && e.s > 6.9 && (e.s < 10.6 || l.ph > 2.4) && e.s < 14.4 ? 6.8 : e.s; }

  // A keen rider for the title screen and the tests.
  class Bot {
    constructor(seed) { this.r = rng(seed || 7); this.base = -PI / 2; this.spin = 0; this.was = ''; }
    input(sim) {
      const i = { steer: 0, pitch: 0, charge: false, stall: false, flare: false };
      if (sim.mode === 'air') {
        if (this.was !== 'air') { const q = this.r(); this.spin = q < 0.35 ? 1 : q < 0.7 ? -1 : 0; this.tum = this.r() < 0.25 ? 1 : 0; }
        const g = sim.sea.under(sim.x + sim.vx * 0.6, sim.z + sim.vz * 0.6).y, T = (sim.vy + Math.sqrt(Math.max(0, sim.vy * sim.vy + 2 * AIR_G * (sim.y - g)))) / AIR_G;
        if (T > 0.75) { i.steer = this.spin; if (T > 1.2) i.pitch = this.tum; }
      } else {
        const t = sim.nearestDark(); let want = this.base + 0.5 * Math.sin(sim.t * 0.21); if (t && t.d > 20) want = Math.atan2(t.s.zw - sim.drift - sim.z, t.s.x - sim.x) + 0.12 * Math.sin(sim.t * 0.9);
        i.steer = clamp(-wrap(want - sim.a) * 2, -1, 1); i.charge = sim.s > 9 && sim.s < 15 && Math.sin(sim.a) < 0; i.flare = sim.glow > 60 && Math.abs(i.steer) < 0.4;
      }
      this.was = sim.mode; return i;
    }
  }

  const api = { Sim, Bot, LEVELS, rng, wrap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TL = Object.assign(root.TL || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
