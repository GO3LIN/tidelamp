// The sea: rows of waves, each a folded sheet of water, described once and used twice.
// A cross-section is a curve through 17 control points (far back -> crest -> lip tip ->
// ceiling -> wall -> trough -> far front). "phase" says how broken it is:
//   0 swell, 1 steep, 1.5 pitching, 2 tube, 2.5 lip landed, 3 foam heap.
// The table built here feeds both the physics (JS) and the vertex shader (float texture).
(function (root) {
  'use strict';

  const KEYS = [0, 1, 1.5, 2, 2.5, 3];
  const swellZ = [-7, -4, -2.7, -1.7, -1.0, -0.65, -0.4, -0.2, -0.05, 0.1, 0.28, 0.5, 0.8, 1.2, 1.9, 2.9, 8];
  const back = [[-7, 0], [-4, 0.06], [-2.4, 0.30], [-1.3, 0.66]];
  const CP = [
    swellZ.map(z => [z, 0.52 * Math.exp(-Math.pow((z + 0.1) / (z < -0.1 ? 1.5 : 0.95), 2))]),
    [...back, [-0.65, 0.90], [-0.28, 0.985], [-0.06, 1.0], [0.05, 0.97], [0.09, 0.92], [0.12, 0.84], [0.16, 0.73],
      [0.23, 0.57], [0.36, 0.37], [0.62, 0.17], [1.15, 0.03], [2.9, 0], [8, 0]],
    [...back, [-0.62, 0.90], [-0.12, 1.01], [0.28, 1.0], [0.56, 0.86], [0.50, 0.82], [0.36, 0.87], [0.14, 0.83],
      [0.04, 0.64], [0.10, 0.38], [0.36, 0.14], [1.0, 0.01], [2.9, 0], [8, 0]],
    [...back, [-0.60, 0.88], [0.05, 1.02], [0.72, 0.88], [1.15, 0.36], [1.07, 0.32], [0.80, 0.66], [0.34, 0.84],
      [-0.02, 0.64], [-0.05, 0.36], [0.22, 0.10], [0.85, -0.01], [2.9, 0], [8, 0]],
    [...back, [-0.60, 0.84], [0.05, 0.97], [0.75, 0.84], [1.28, 0.03], [1.16, -0.02], [0.92, 0.50], [0.42, 0.74],
      [0.06, 0.58], [0.02, 0.33], [0.26, 0.09], [0.80, -0.03], [2.9, 0], [8, 0]],
    [[-7, 0], [-4, 0.05], [-2.4, 0.24], [-1.4, 0.48], [-0.70, 0.60], [-0.10, 0.66], [0.70, 0.58], [1.70, 0.22],
      [1.65, 0.12], [1.2, 0.33], [0.6, 0.40], [0.25, 0.32], [0.20, 0.18], [0.40, 0.04], [1.0, -0.05], [2.9, 0], [8, 0]],
  ];

  const SEG = 16, PER = 24, SN = SEG * PER + 1, PN = 61;

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  // smoothstep that also accepts a > b
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  function crom(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
  }

  function buildTable() {
    const raw = new Float64Array(PN * SN * 2);
    for (let p = 0; p < PN; p++) {
      const ph = p / (PN - 1) * 3;
      let k = 0; while (k < KEYS.length - 2 && ph > KEYS[k + 1]) k++;
      const f = (ph - KEYS[k]) / (KEYS[k + 1] - KEYS[k]);
      const c = CP[k].map((a, i) => [lerp(a[0], CP[k + 1][i][0], f), lerp(a[1], CP[k + 1][i][1], f)]);
      for (let i = 0; i < SN; i++) {
        const g = Math.min(Math.floor(i / PER), SEG - 1), t = i / PER - g;
        const a = c[Math.max(g - 1, 0)], b = c[g], d = c[g + 1], e = c[Math.min(g + 2, SEG)];
        raw[(p * SN + i) * 2] = crom(a[0], b[0], d[0], e[0], t);
        raw[(p * SN + i) * 2 + 1] = crom(a[1], b[1], d[1], e[1], t);
      }
    }
    // Blur across phase so the key shapes melt into each other without creases.
    const out = new Float32Array(PN * SN * 4), K = [1, 2, 3, 2, 1];
    for (let p = 0; p < PN; p++) {
      let arc = 0;
      for (let i = 0; i < SN; i++) {
        let z = 0, y = 0;
        for (let j = -2; j <= 2; j++) {
          const o = (clamp(p + j, 0, PN - 1) * SN + i) * 2;
          z += raw[o] * K[j + 2]; y += raw[o + 1] * K[j + 2];
        }
        const o = (p * SN + i) * 4;
        out[o] = z / 9; out[o + 1] = y / 9;
        if (i) arc += Math.hypot(out[o] - out[o - 4], out[o + 1] - out[o - 3]);
        out[o + 2] = arc;
      }
      // arc length measured upward from the trough (control point 14)
      const zero = out[(p * SN + 14 * PER) * 4 + 2];
      const z14 = out[(p * SN + 14 * PER) * 4];
      for (let i = 0; i < SN; i++) { const o = (p * SN + i) * 4 + 2; out[o] = zero - out[o]; out[o + 1] = z14; }
    }
    return out;
  }

  const TABLE = buildTable();

  // Whole-number hash, so a wave is the same wave whenever you come back to it.
  function hash(a, b, c) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  }

  const LX = 560;      // length of one peak along a row
  const REST = 0.6;    // shape of a row between its peaks: a clean, rideable swell
  const DRIFT = 5;     // the rows are our frame of reference: water and rock slide past at this speed

  // A room rides several seas in turn, a minute each. Which one it is at time t: a, giving way to b, m of the way there.
  const SPAN = 60, TURN = 2.5; // seconds: a sea, and half of the change
  function seaAt(t, n, loop) {
    const i = Math.round(t / SPAN), d = t - i * SPAN, on = q => loop ? ((q % n) + n) % n : clamp(q, 0, n - 1), a = on(i - 1), b = on(i);
    if (Math.abs(d) < TURN && i > 0 && a !== b) return { a, b, m: ss(-TURN, TURN, d) }; const k = on(Math.floor(t / SPAN)); return { a: k, b: k, m: 0 };
  }

  // Rows run along x and roll towards +z, one every 2B metres. Along each row, peaks swell up,
  // break outwards in both directions, collapse, and rise again.
  class Sea {
    constructor(opt, seed) { this.lo = opt.H[0]; this.hi = opt.H[1]; this.huge = opt.huge; this.B = opt.gap / 2; this.calm = opt.chop; this.seas = opt.seas || null; this.loop = false; this.seed = seed | 0; this.t = 0; this.rows = new Map(); }
    get chop() { if (!this.seas) return this.calm; const q = seaAt(this.t, this.seas.length, this.loop), S = this.seas; return lerp(S[q.a].chop, S[q.b].chop, q.m); }
    born(t) { const q = seaAt(t, this.seas.length, this.loop); return this.seas[q.m < 0.5 ? q.a : q.b]; }
    row(k) {
      let r = this.rows.get(k);
      if (!r) {
        if (this.rows.size > 400) this.rows.clear();
        r = { k, low: this.lo * lerp(0.65, 0.95, hash(k, 1, this.seed)), shift: hash(k, 2, this.seed) * LX, z: k * 2 * this.B }; this.rows.set(k, r);
      }
      return r;
    }
    // Each time a peak rises it is a new wave: mostly small or middling, now and then a giant. Bigger
    // waves start wider, peel further and stand longer, which is what makes their tubes last.
    // [R half-width of the broken part, metres above the row's low, 1 while the breaking shape applies,
    //  L metres along the row per unit of w, peel speed, size]. The shader takes the first four.
    peak(k, j) {
      const s = this.seed, low = this.row(k).low, T = 36 + 8 * hash(k, j, s + 11), c = this.t / T + hash(k, j, s + 12), n = Math.floor(c), f = c - n, roll = s + 13 + n * 101;
      const u = hash(k, j, roll), huge = u < 0.1, o = this.seas ? this.born((n - hash(k, j, s + 12)) * T) : this, size = huge ? o.huge * (0.92 + 1.6 * u) : lerp(o.lo, o.hi, Math.pow((u - 0.1) / 0.9, 1.5));
      const L = size / 9, g = ss(4, 18, size), breaks = huge || hash(k, j, roll + 1) < 0.62, from = -14 - 16 * L, to = lerp(135, 220, g), end = lerp(0.62, 0.86, g), up = ss(0, 0.26, f) * (1 - ss(end, end + 0.11, f));
      return [breaks ? lerp(from, to, clamp((f - 0.18) / (end - 0.18), 0, 1)) : from, lerp(-0.8 * low, size - low, up), ss(0, 0.08, f) * (1 - ss(0.95, 0.98, f)), L, breaks ? (to - from) / ((end - 0.18) * T) : 0, size];
    }
    local(k, x) {
      const r = this.row(k), j = Math.floor((x - r.shift) / LX), p = this.peak(k, j), dx = x - ((j + 0.5) * LX + r.shift);
      const q = Math.min(1, Math.abs(dx) / (LX / 2)), w = (Math.sqrt(dx * dx + 144) - 12 - p[0]) / p[3];
      return { r, dx, w, L: p[3], peel: p[4], ph: REST + (phaseAt(w) - REST) * p[2] * (1 - ss(0.80, 1, q)), h: r.low + p[1] * (1 - ss(0.40, 1, q)) };
    }
    raw(ph, s, o3) {
      const a = clamp(ph / 3, 0, 1) * (PN - 1), b = clamp(s / SEG, 0, 1) * (SN - 1);
      const p = Math.min(a | 0, PN - 2), i = Math.min(b | 0, SN - 2), f = a - p, g = b - i, o = (p * SN + i) * 4, q = o + SN * 4;
      for (let n = 0; n < 4; n++) o3[n] = lerp(lerp(TABLE[o + n], TABLE[o + 4 + n], g), lerp(TABLE[q + n], TABLE[q + 4 + n], g), f);
      return o3;
    }
    // Rows keep their distance, so a wave too big for its row stands steeper instead of wider: the foot of
    // each slope is drawn in, more the further out it lies. X is the room there is, in wave heights.
    fit(z, X) {
      const a = z < 0 ? 0.5 : 1.3, reach = z < 0 ? 3.5 : 1.6, u = Math.abs(z) - a, over = a + reach - X;
      return u <= 0 || over <= 0 ? z : Math.sign(z) * (a + u - over * (u / reach) * (u / reach));
    }
    // [z from the row's centre, y, q]. q is distance along the water, continuous from row to row.
    pt(l, s, out) {
      s = clamp(s, 0, SEG); const o = this.raw(l.ph, s, out || [0, 0, 0, 0]), h = l.h, B = this.B, X = 0.95 * B / h;
      const z = s < 1 ? lerp(-B, this.fit(-4, X) * h, s) : s > 15 ? lerp(this.fit(2.9, X) * h, B, s - 15) : this.fit(o[0], X) * h;
      const q = lerp(-z, (o[2] - o[3]) * h, ss(1, 5, s) * ss(15, 14, s));
      o[0] = z; o[1] *= h; o[2] = q; return o;
    }
    ripple(x, z, s) {
      const t = this.t, open = ss(4, 1, s) + ss(13.5, 15.5, s);
      return this.chop * (0.10 * Math.sin(0.55 * x + 1.1 * t) + 0.07 * Math.sin(0.9 * z - 0.35 * x + 1.7 * t) + 0.04 * Math.sin(1.7 * x + 1.3 * z + 2.3 * t))
        + open * 0.38 * (Math.sin(0.052 * z + 0.013 * x + 0.35 * t) + 0.6 * Math.sin(0.031 * z - 0.027 * x + 0.27 * t + 1));
    }
    // Everything the rider needs to know about the water at row k, position x, s along the section.
    at(k, x, s) {
      const l = this.local(k, x), s0 = clamp(s - 0.06, 0, SEG), s1 = clamp(s + 0.06, 0, SEG), a = this.pt(l, s0), b = this.pt(l, s1), c = this.pt(l, s);
      let tz = b[0] - a[0], ty = b[1] - a[1]; const len = Math.hypot(tz, ty) || 1e-6; tz /= len; ty /= len;
      const z = c[0] + l.r.z;
      return { ph: l.ph, h: l.h, w: l.w, L: l.L, peel: l.peel, side: l.dx < 0 ? -1 : 1, zc: l.r.z, z, y: c[1] + this.ripple(x, z, s), flat: c[1],
        m: c[2] - l.r.z,                       // material coordinate for wakes and texture
        tz, ty, nz: -ty, ny: tz,               // tangent (towards +s) and normal in the z,y plane
        metres: len / (s1 - s0) };
    }
    rowAt(z) { return Math.floor((z + this.B) / (2 * this.B)); }
    // Topmost water under a point.
    under(x, z) {
      const k = this.rowAt(z), l = this.local(k, x), zl = z - l.r.z, o = [0, 0, 0, 0];
      let lo, hi; if (zl <= this.pt(l, 7.4, o)[0]) { lo = 0; hi = 7.4; } else { lo = l.ph < 1.1 ? 7.4 : 11; hi = SEG; }
      for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (this.pt(l, m, o)[0] < zl) lo = m; else hi = m; }
      const s = (lo + hi) / 2; return { k, s, y: this.pt(l, s, o)[1] + this.ripple(x, z, s), ph: l.ph, h: l.h };
    }
    nearest(x, y, z) {
      const k = this.rowAt(z), l = this.local(k, x), zl = z - l.r.z, o = [0, 0, 0, 0]; let best = 1e9, bs = 0;
      const look = (a, b, d) => { for (let s = a; s <= b; s += d) { this.pt(l, s, o); const e = (o[0] - zl) ** 2 + (o[1] - y) ** 2; if (e < best) { best = e; bs = s; } } };
      look(0, SEG, 0.25); look(Math.max(0, bs - 0.25), Math.min(SEG, bs + 0.25), 0.04); return { k, s: bs };
    }
  }

  const phaseAt = w => REST + (1 - REST) * ss(85, 12, w) + ss(12, -5, w) + 0.5 * ss(-5, -27, w) + 0.5 * ss(-27, -46, w);

  const api = { Sea, seaAt, SPAN, TABLE, SN, PN, SEG, PER, LX, DRIFT, REST, hash, ss, lerp, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TL = Object.assign(root.TL || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
