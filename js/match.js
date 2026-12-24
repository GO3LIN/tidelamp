// A match: one clock, rounds, challenges, and the other riders. No drawing and no network: it is handed a room
// that can say who is in it and carry messages, so it runs the same in Node for the tests.
(function (root) {
  'use strict';
  const { clamp, lerp } = (typeof module !== 'undefined' && module.exports) ? require('./wave.js') : root.TL;
  const { Sim, rng, wrap } = (typeof module !== 'undefined' && module.exports) ? require('./sim.js') : root.TL;

  const RIDE = 300, SOON = 10, PODIUM = 20, READY = 4;          // seconds: a match, its countdown, the podium, a private start
  const CALLS = [25, 80, 135, 190, 245], LEAD = 20, LAST = 30; // challenges: when each is called, how long before it opens, how long it runs
  const KINDS = {
    beacon: { name: 'Beacon', r: 110, how: 'Ride inside the ring together' },
    rush: { name: 'Ember rush', r: 120, how: 'Grab the big embers first' },
    trick: { name: 'Best trick', r: 170, how: 'Land your biggest trick in the ring' },
  };
  const STACKS = 400, EACH = 120, TURN = 3; // most lit stacks kept, most from one rider, least seconds between two seas
  const mid = a => { const s = [...a].sort((p, q) => p - q), n = s.length; return (s[(n - 1) >> 1] + s[n >> 1]) / 2; };
  const BEACON = 120, FIRST = 5000, SECOND = 2500, RUSH = 36;
  // told apart on grey water, on the map and by most colour-blind eyes; none of them pink
  const COLORS = ['#ffd23f', '#ff5a36', '#4cc9ff', '#7ee04a', '#ffffff', '#b08cff', '#ff9d2e', '#1fd6b0'];

  const num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi; // false for NaN too
  const cleanName = s => String(typeof s === 'string' ? s.slice(0, 200) : '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} _.'-]/gu, '').replace(/\p{M}{3,}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14).trim() || 'Rider';
  const FIRSTS = ['Amber', 'Salt', 'Quiet', 'Storm', 'Copper', 'Winter', 'Swift', 'Grey', 'Bright', 'Tall'], BIRDS = ['Tern', 'Petrel', 'Gannet', 'Skua', 'Fulmar', 'Heron', 'Curlew', 'Plover', 'Kestrel', 'Auk'];
  const someName = r => FIRSTS[r() * FIRSTS.length | 0] + ' ' + BIRDS[r() * BIRDS.length | 0];

  // ----- a rider as sent fifteen times a second -----
  const MODES = ['ride', 'air', 'down'], r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const pack = (sim, t) => [r3(t), MODES.indexOf(sim.mode), r2(sim.x), r3(sim.k * 16 + sim.s), r2(sim.y), r2(sim.z), r3(wrap(sim.a)), r2(sim.v), r2(sim.turn), r2(sim.yaw), r2(sim.flip),
    r2(sim.vx), r2(sim.vy), r2(sim.vz), (sim.stance ? 1 : 0) | (sim.inTube ? 2 : 0) | (sim.grab > 0 ? 4 : 0) | (sim.flare > 0.3 ? 8 : 0), r2(sim.charge), Math.round(sim.score), r2(sim.glow)];
  const FAR = 1e6, LIMITS = [[-10, 1e7], [0, 2], [-FAR, FAR], [-FAR, FAR], [-60, 400], [-FAR, FAR], [-4, 4], [0, 60], [-2, 2], [-400, 400], [-400, 400], [-90, 90], [-90, 90], [-90, 90], [0, 15], [0, 1], [0, 1e8], [0, 100]];
  function unpack(a) {
    if (!Array.isArray(a) || a.length !== LIMITS.length || !a.every((v, i) => num(v, LIMITS[i][0], LIMITS[i][1]))) return null;
    const f = a[14] | 0; return { t: a[0], mode: MODES[a[1] | 0], x: a[2], S: a[3], y: a[4], z: a[5], a: a[6], v: a[7], turn: a[8], yaw: a[9], flip: a[10], vx: a[11], vy: a[12], vz: a[13], stance: f & 1, inTube: !!(f & 2), grab: f & 4 ? 1 : 0, flare: f & 8 ? 1 : 0, charge: a[15], score: a[16], glow: a[17] };
  }

  // Another rider. Shown a moment late, between two things it really did, and set on the same water we see.
  const LAG = 0.15;
  class Ghost {
    constructor() { this.snaps = []; this.score = 0; this.popT = 0; this.surf = null; this.t = -1e9; this.mode = 'ride'; }
    push(s) {
      const q = this.snaps; if (q.length && s.t <= q[q.length - 1].t) { if (s.t < q[q.length - 1].t - 5) q.length = 0; else return; }
      q.push(s); if (q.length > 12) q.shift(); this.score = s.score; this.t = s.t;
    }
    // Work out where it is at sea time t. False when there is nothing recent to go on.
    at(t, sea) {
      const q = this.snaps; if (!q.length) return false; const T = t - LAG, last = q[q.length - 1]; if (T - last.t > 3) return false;
      let i = q.length - 1; while (i > 0 && q[i].t > T) i--; const a = q[i], b = q[Math.min(i + 1, q.length - 1)], span = b.t - a.t, f = span > 1e-4 ? clamp((T - a.t) / span, 0, 1) : 0, same = a.mode === b.mode, n = !same && f > 0.5 ? b : a, m = same ? b : n, g = same ? f : 0;
      this.mode = n.mode; for (const k of ['x', 'y', 'z', 'v', 'turn', 'yaw', 'flip', 'vx', 'vy', 'vz', 'charge', 'glow', 'flare']) this[k] = lerp(n[k], m[k], g);
      this.a = n.a + wrap(m.a - n.a) * g; let S = lerp(n.S, m.S, g); this.stance = n.stance; this.inTube = n.inTube; this.grab = n.grab;
      const over = clamp(T - last.t, 0, 0.5); // a late packet: carry on the way it was going
      if (this.mode === 'air') { if (over) { this.x += this.vx * over; this.z += this.vz * over; this.y += this.vy * over - 6.75 * over * over; } const k = sea.rowAt(this.z); this.y = Math.max(this.y, sea.under(this.x, this.z).y); this.surf = sea.at(k, this.x, 8); return true; }
      if (over) { this.x += this.v * Math.cos(this.a) * over; const w = sea.at(Math.floor(S / 16), this.x, S - 16 * Math.floor(S / 16)); S += this.v * Math.sin(this.a) * over / Math.max(w.metres, 0.05); }
      this.k = Math.floor(S / 16); this.s = S - 16 * this.k; const w = this.surf = sea.at(this.k, this.x, this.s); this.y = w.y; this.z = w.z; return true;
    }
  }
  Ghost.prototype.fwd = Sim.prototype.fwd; Ghost.prototype.speed = Sim.prototype.speed;

  // Embers of a rush: the same thirty-six for everybody, laid up the faces and along the walls inside the ring.
  function rushOf(c) {
    const r = rng(c.seed), out = []; for (let l = 0; l < RUSH / 6; l++) { const up = l % 2 === 0, x = c.x + (r() - 0.5) * c.r * 1.5, slope = (r() - 0.5) * 5, dir = r() < 0.5 ? -1 : 1; for (let i = 0; i < 6; i++) { const q = i / 5; out.push({ gold: out.length, seed: r() * 10, k: c.k, x: x + (up ? i * slope : dir * i * 8), s: up ? lerp(14.2, 7.4, q) : 11.6 - 2 * Math.sin(q * Math.PI), lift: 0 }); } }
    return out;
  }
  function kindsOf(seed) { const K = Object.keys(KINDS), r = rng(seed ^ 0x5bd1), out = []; while (out.length < CALLS.length) { const left = K.filter(k => k !== out[out.length - 1] && (out.length >= K.length || !out.includes(k))); out.push(left[r() * left.length | 0]); } return out; }

  const okRound = r => r === null || (r && num(r.seed, 0, 1e9) && num(r.start, -1e9, 1e12) && typeof r.warm === 'boolean');
  const okChal = c => c === null || (c && num(c.n, 0, CALLS.length - 1) && typeof c.kind === 'string' && Object.hasOwn(KINDS, c.kind) && num(c.x, -FAR, FAR) && num(c.k, -1e4, 1e4) && num(c.at, -1e9, 1e12) && num(c.seed, 0, 1e9));
  const keyOf = r => r ? r.seed + ':' + r.start : '';
  const okStack = id => typeof id === 'string' && /^-?\d{1,5},-?\d{1,5}$/.test(id);

  // room: { me: { id, joined }, crew() -> riders with the host first, cast(msg, fast), send(id, msg, fast) }
  class Match {
    constructor(o) {
      this.room = o.room; this.quick = !!o.quick; this.local = o.local; this.rand = o.rand || Math.random; this.on = o.on || (() => {}); this.gap = o.gap;
      this.off = 0; this.pings = []; this.pingAt = -1e9; this.base = null; this.synced = false; this.toldAt = -1e9; this.saidAt = -1e9; this.turnedAt = -1e9; this.near = null; this.held = null;
      this.round = this.next = null; this.ghosts = new Map(); this.fresh();
    }
    fresh() { this.lit = new Map(); this.finals = new Map(); this.chal = null; this.gone = new Set(); this.bests = new Map(); this.paid = -1; this.inside = 0; this.mine = { x: 0, z: 0, k: 0, score: 0, on: false }; for (const g of this.ghosts.values()) { g.snaps.length = 0; g.score = 0; } }
    now() { return this.local() + this.off; }
    get seaT() { return this.round ? this.now() - this.round.start : 0; }
    get host() { const h = this.room.crew()[0]; return h && h.joined > 0 ? h : null; }
    get leads() { const h = this.host; return !!h && h.id === this.room.me.id; }
    get left() { return this.round && !this.round.warm ? this.round.start + RIDE - this.now() : Infinity; }
    get over() { return this.left <= 0; }
    seed() { return this.rand() * 1e9 | 0; }

    // ----- once a frame, and once a second while the tab is hidden -----
    tick() {
      this.sync(); if (this.leads) this.direct();
      if (this.next && this.synced && this.now() >= this.next.start && this.local() - this.turnedAt > TURN) { this.turnedAt = this.local(); this.near = null; this.round = this.next; this.next = null; this.fresh(); this.on('round', this.round); }
      this.settle();
    }
    sync() {
      const h = this.host, t = this.local(); if (!h) return;
      if (h.id !== this.base) { this.base = h.id; this.pings.length = 0; this.synced = false; this.pingAt = -1e9; }
      if (this.leads) { this.synced = true; return; }
      if (t - this.pingAt > (this.pings.length < 4 ? 0.25 : 2)) { this.pingAt = t; this.room.send(h.id, { t: 'ping', a: t }, true); }
    }
    pong(m) { const got = this.local(), rtt = got - m.a; if (!(rtt >= 0 && rtt < 5)) return; this.pings.push({ rtt, off: m.b + rtt / 2 - got }); if (this.pings.length > 8) this.pings.shift(); this.off = this.pings.reduce((a, b) => b.rtt < a.rtt ? b : a).off; this.synced = true; const h = this.held; this.held = null; if (h) this.hear(h.from, h.m); }

    // ----- the host's part: what happens next, and where -----
    direct() {
      const t = this.now(), many = this.room.crew().length > 1, was = keyOf(this.round) + keyOf(this.next) + (this.chal ? this.chal.n : ''), R = this.round;
      if (this.quick) {
        if (!R && !this.next) this.next = { seed: this.seed(), start: t, warm: true };
        else if (R && R.warm) { if (many && !this.next) this.next = { seed: this.seed(), start: t + SOON, warm: false }; else if (!many && this.next) this.next = null; }
        else if (R && this.over && !this.next) this.next = { seed: this.seed(), start: Math.max(t, R.start + RIDE + PODIUM), warm: !many };
      }
      if (R && !R.warm && !this.over) {
        const e = t - R.start; let n = -1; while (n + 1 < CALLS.length && e >= CALLS[n + 1]) n++;
        if (n >= 0 && (!this.chal || this.chal.n < n) && e < CALLS[n] + LEAD / 2) this.chal = this.call(n, R);
      }
      if (was !== keyOf(this.round) + keyOf(this.next) + (this.chal ? this.chal.n : '') || t - this.toldAt > 2) this.tell();
    }
    call(n, R) { // the middle of the pack, pushed off to one side, on the crest line of a row
      const at = [[this.mine.x, this.mine.z]]; for (const g of this.ghosts.values()) if (g.snaps.length && this.seaT - g.t < 4) { const s = g.snaps[g.snaps.length - 1]; at.push([s.x, s.z]); }
      const a = this.rand() * Math.PI * 2, d = 200 + 200 * this.rand(), x = mid(at.map(p => p[0])) + Math.cos(a) * d, z = mid(at.map(p => p[1])) + Math.sin(a) * d;
      return { n, kind: kindsOf(R.seed)[n], x: Math.round(x), k: Math.round(z / this.gap), at: R.start + CALLS[n] + LEAD, seed: this.seed() };
    }
    tell(id) { const m = { t: 'round', round: this.round, next: this.next, chal: this.chal, lit: [...this.lit], gone: [...this.gone], at: this.mine.on && !this.over ? [Math.round(this.mine.x), this.mine.k] : null, finals: this.over ? [...this.finals] : [] }; if (id) this.room.send(id, m); else { this.toldAt = this.now(); this.room.cast(m); } }
    start() { if (!this.leads || (this.next && !this.quick) || (this.round && !this.over)) return; this.next = { seed: this.seed(), start: this.now() + READY, warm: false }; this.tell(); this.on('next'); }

    // ----- challenges -----
    ring() { const c = this.chal; if (!c) return null; const K = KINDS[c.kind], t = this.now(); return { ...c, ...K, z: c.k * this.gap, r: K.r, open: t >= c.at && t < c.at + LAST, wait: c.at - t, left: c.at + LAST - t, done: t >= c.at + LAST }; }
    // Score what this rider does in the ring, and share where it is.
    play(sim, dt) {
      this.mine = { x: sim.x, z: sim.z, k: sim.k, score: Math.round(sim.score), on: true }; const c = this.ring(), t = this.local(); this.inside = 0;
      if (c && c.open) { const at = (x, z) => Math.hypot(x - c.x, z - c.z) < c.r; if (at(sim.x, sim.z)) { this.inside = 1; for (const g of this.ghosts.values()) if (g.snaps.length && this.seaT - g.t < 2) { const s = g.snaps[g.snaps.length - 1]; if (at(s.x, s.z)) this.inside++; } }
        if (c.kind === 'beacon' && this.inside && sim.mode !== 'down') { sim.score += BEACON * this.inside * dt; sim.glow = Math.min(100, sim.glow + 6 * dt); } }
      if (c && c.kind === 'rush') { if (sim.rushN !== c.n) { sim.rushN = c.n; sim.rush = []; if (c.open) sim.rush = rushOf(this.shape(c)).filter(e => !this.gone.has(c.n + ':' + e.gold)); else sim.rushN = -1; } if (c.done) sim.rush = []; } else if (sim.rush.length) sim.rush = [];
      if (t - this.saidAt > 1 / 15) { this.saidAt = t; this.room.cast({ t: 's', r: this.round.seed, p: pack(sim, sim.t) }, true); }
    }
    shape(c) { return { ...c, r: KINDS[c.kind].r }; }
    // Things the rider did that the others must hear about.
    did(e, sim) {
      const c = this.ring();
      if (e.type === 'lit') { this.lit.set(e.id, this.room.me.id); this.room.cast({ t: 'lit', id: e.id }); }
      else if (e.type === 'ember' && e.gold !== undefined && c) { this.gone.add(c.n + ':' + e.gold); this.room.cast({ t: 'grab', n: c.n, i: e.gold }); }
      else if (e.type === 'trick' && e.name !== 'Stack lit' && c && c.open && c.kind === 'trick' && Math.hypot(sim.x - c.x, sim.z - c.z) < c.r) { const pts = Math.round(e.pts / e.mult), id = this.room.me.id; if (pts > (this.bests.get(id) || 0)) { this.bests.set(id, pts); this.room.cast({ t: 'best', n: c.n, pts }); this.on('best', pts); } }
    }
    settle() { // a moment after the ring closes, when the last landing has reached everybody
      const c = this.ring(); if (!c || !c.done || c.left > -1.2 || this.paid >= c.n) return; this.paid = c.n;
      if (c.kind === 'trick') { const T = [...this.bests].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)), i = T.findIndex(q => q[0] === this.room.me.id); this.on('won', { id: T.length ? T[0][0] : null, pts: T.length ? T[0][1] : 0, prize: i === 0 ? FIRST : i === 1 ? SECOND : 0 }); }
      this.bests = new Map();
    }
    finish(score) { this.finals.set(this.room.me.id, Math.round(score)); this.room.cast({ t: 'final', r: this.round.seed, score: Math.round(score) }); }
    table() { return this.room.crew().map(q => { const me = q.id === this.room.me.id, g = this.ghosts.get(q.id); return { ...q, me, score: this.finals.get(q.id) ?? (me ? this.mine.score : g ? g.score : 0), away: !me && !this.finals.has(q.id) && !(g && this.seaT - g.t < 4) }; }).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)); }
    // Where to put a rider in this round: in a line at the start, or beside somebody if it is already under way.
    spawn() {
      const loop = this.round.warm, t = this.seaT, C = this.room.crew(), i = Math.max(0, C.findIndex(q => q.id === this.room.me.id)); if (t < 8) return { t, loop, x: (i - (C.length - 1) / 2) * 6, k: 0 };
      for (const q of C) { const g = this.ghosts.get(q.id), s = g && g.snaps[g.snaps.length - 1]; if (s && t - s.t < 5) return { t, loop, x: s.x + 7, k: Math.floor(s.S / 16) }; } return this.near ? { t, loop, x: this.near.x + 7, k: this.near.k } : { t, loop, x: 0, k: 0 };
    }

    // ----- hearing from the others; nothing in here may be trusted to be well formed -----
    hear(from, m) {
      const R = this.round;
      switch (m.t) {
        case 'ping': if (num(m.a, -1e9, 1e12)) this.room.send(from, { t: 'pong', a: m.a, b: this.now() }, true); break;
        case 'pong': if (from === this.base && num(m.a, -1e9, 1e12) && num(m.b, -1e12, 1e12)) this.pong(m); break;
        case 'round': {
          const h = this.host; if (!h || h.id !== from || this.leads) return; if (!this.synced) { this.held = { from, m }; return; } if (!okRound(m.round) || !okRound(m.next) || !okChal(m.chal)) return;
          const now = keyOf(R), other = m.round && keyOf(m.round) !== now; if (other && this.local() - this.turnedAt < TURN) return; // it will be said again
          this.near = Array.isArray(m.at) && num(m.at[0], -FAR, FAR) && num(m.at[1], -FAR / 16, FAR / 16) ? { x: m.at[0], k: Math.floor(m.at[1]) } : null; this.next = m.next && { seed: m.next.seed, start: m.next.start, warm: m.next.warm };
          if (other) { this.turnedAt = this.local(); if (keyOf(m.round) === keyOf(this.next)) this.next = null; this.round = { seed: m.round.seed, start: m.round.start, warm: m.round.warm }; this.fresh(); this.on('round', this.round); }
          if (!this.chal || !m.chal || m.chal.n !== this.chal.n) this.chal = m.chal && { n: m.chal.n | 0, kind: m.chal.kind, x: m.chal.x, k: m.chal.k | 0, at: m.chal.at, seed: m.chal.seed };
          if (Array.isArray(m.lit)) for (const q of m.lit.slice(0, STACKS)) if (this.lit.size < STACKS && Array.isArray(q) && okStack(q[0]) && typeof q[1] === 'string' && q[1].length <= 20 && !this.lit.has(q[0])) { this.lit.set(q[0], q[1]); this.on('lit', { id: q[0], by: q[1], quiet: true }); }
          if (Array.isArray(m.gone)) for (const g of m.gone.slice(0, 400)) if (typeof g === 'string' && /^[0-4]:([12]?\d|3[0-5])$/.test(g)) this.gone.add(g);
          if (Array.isArray(m.finals) && this.over) for (const q of m.finals.slice(0, 8)) if (Array.isArray(q) && typeof q[0] === 'string' && q[0] !== this.room.me.id && !this.finals.has(q[0]) && num(q[1], 0, 1e8) && this.room.crew().some(p => p.id === q[0])) this.finals.set(q[0], Math.round(q[1]));
          break; }
        case 's': { if (!R || m.r !== R.seed) return; const s = unpack(m.p); if (!s || Math.abs(s.t - this.seaT) > 30) return; let g = this.ghosts.get(from); if (!g) this.ghosts.set(from, g = new Ghost()); g.push(s); break; }
        case 'lit': if (okStack(m.id) && this.lit.size < STACKS && !this.lit.has(m.id)) { let n = 0; for (const by of this.lit.values()) if (by === from) n++; if (n < EACH) { this.lit.set(m.id, from); this.on('lit', { id: m.id, by: from }); } } break;
        case 'grab': if (num(m.n, 0, CALLS.length - 1) && num(m.i, 0, RUSH - 1)) { this.gone.add((m.n | 0) + ':' + (m.i | 0)); this.on('grab', m.i | 0); } break;
        case 'best': if (this.chal && m.n === this.chal.n && num(m.pts, 0, 1e6)) this.bests.set(from, Math.max(this.bests.get(from) || 0, Math.round(m.pts))); break;
        case 'final': if (R && m.r === R.seed && num(m.score, 0, 1e8)) this.finals.set(from, Math.round(m.score)); break;
      }
    }
    joined(id) { if (this.leads) this.tell(id); }
    parted(id) { this.ghosts.delete(id); this.finals.delete(id); this.bests.delete(id); }
  }

  const api = { Match, Ghost, KINDS, COLORS, CALLS, LEAD, LAST, RIDE, PODIUM, SOON, READY, RUSH, FIRST, SECOND, BEACON, pack, unpack, rushOf, kindsOf, cleanName, someName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TL = Object.assign(root.TL || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
