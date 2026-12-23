// WebGL2 plumbing and the frame itself.
(function (root) {
  'use strict';
  const { TABLE, SN, PN, LX, GLSL: S, rng } = root.TL;

  const V = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  };
  const M = {
    persp(fov, asp, n, f) { const k = 1 / Math.tan(fov / 2); return [k / asp, 0, 0, 0, 0, k, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
    view(e, r, u, f) { return [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -V.dot(r, e), -V.dot(u, e), V.dot(f, e), 1]; },
    mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
    inv(m) {
      const a = m, b = [];
      const s0 = a[0] * a[5] - a[4] * a[1], s1 = a[0] * a[6] - a[4] * a[2], s2 = a[0] * a[7] - a[4] * a[3], s3 = a[1] * a[6] - a[5] * a[2], s4 = a[1] * a[7] - a[5] * a[3], s5 = a[2] * a[7] - a[6] * a[3];
      const c5 = a[10] * a[15] - a[14] * a[11], c4 = a[9] * a[15] - a[13] * a[11], c3 = a[9] * a[14] - a[13] * a[10], c2 = a[8] * a[15] - a[12] * a[11], c1 = a[8] * a[14] - a[12] * a[10], c0 = a[8] * a[13] - a[12] * a[9];
      const d = 1 / (s0 * c5 - s1 * c4 + s2 * c3 + s3 * c2 - s4 * c1 + s5 * c0);
      b[0] = (a[5] * c5 - a[6] * c4 + a[7] * c3) * d; b[1] = (-a[1] * c5 + a[2] * c4 - a[3] * c3) * d; b[2] = (a[13] * s5 - a[14] * s4 + a[15] * s3) * d; b[3] = (-a[9] * s5 + a[10] * s4 - a[11] * s3) * d;
      b[4] = (-a[4] * c5 + a[6] * c2 - a[7] * c1) * d; b[5] = (a[0] * c5 - a[2] * c2 + a[3] * c1) * d; b[6] = (-a[12] * s5 + a[14] * s2 - a[15] * s1) * d; b[7] = (a[8] * s5 - a[10] * s2 + a[11] * s1) * d;
      b[8] = (a[4] * c4 - a[5] * c2 + a[7] * c0) * d; b[9] = (-a[0] * c4 + a[1] * c2 - a[3] * c0) * d; b[10] = (a[12] * s4 - a[13] * s2 + a[15] * s0) * d; b[11] = (-a[8] * s4 + a[9] * s2 - a[11] * s0) * d;
      b[12] = (-a[4] * c3 + a[5] * c1 - a[6] * c0) * d; b[13] = (a[0] * c3 - a[1] * c1 + a[2] * c0) * d; b[14] = (-a[12] * s3 + a[13] * s1 - a[14] * s0) * d; b[15] = (a[8] * s3 - a[9] * s1 + a[10] * s0) * d;
      return b;
    },
  };

  // Tileable noise: R soft fbm, G cells, B streakier fbm. Everything organic samples this.
  function noisePixels(N) {
    const r = rng(20261), P = 256, g = new Float32Array(P * P * 2);
    for (let i = 0; i < P * P; i++) { const a = r() * 6.2832; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
    const perlin = (x, y, per, off) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, w = t => t * t * t * (t * (t * 6 - 15) + 10);
      const d = (i, j) => { const o = ((((yi + j) % per) + off) % P * P + ((xi + i) % per + off) % P) * 2; return g[o] * (fx - i) + g[o + 1] * (fy - j); };
      const u = w(fx), v = w(fy), a = d(0, 0), b = d(1, 0), c = d(0, 1), e = d(1, 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
    };
    const cellPts = n => { const p = new Float32Array(n * n * 2); for (let i = 0; i < p.length; i++) p[i] = r(); return p; };
    const sets = [8, 19, 41].map(n => [n, cellPts(n)]);
    const cell = (u, v, [n, p]) => {
      const x = u * n, y = v * n, xi = x | 0, yi = y | 0; let a = 9, b = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = (xi + i + n) % n, cy = (yi + j + n) % n, o = (cy * n + cx) * 2, dx = xi + i + p[o] - x, dy = yi + j + p[o + 1] - y, d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      return 1 - Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) * 1.7); // bright on the borders: foam lace
    };
    const f = [new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, i = y * N + x; let a = 0, b = 0, k = 1;
      for (let o = 0; o < 5; o++) { const p = 4 << o; a += perlin(u * p, v * p, p, o * 17) * k; b += (1 - 2 * Math.abs(perlin(u * p * 2, v * p * 2, p * 2, 90 + o * 23))) * k; k *= 0.52; }
      f[0][i] = a; f[1][i] = cell(u, v, sets[0]) * 0.5 + cell(u, v, sets[1]) * 0.32 + cell(u, v, sets[2]) * 0.18; f[2][i] = b;
    }
    const out = new Uint8Array(N * N * 4);
    f.forEach((c, n) => { let lo = 1e9, hi = -1e9; for (const q of c) { if (q < lo) lo = q; if (q > hi) hi = q; } for (let i = 0; i < c.length; i++) out[i * 4 + n] = 255 * (c[i] - lo) / (hi - lo); });
    for (let i = 3; i < out.length; i += 4) out[i] = 255;
    return out;
  }

  class Gfx {
    constructor(canvas) {
      const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('This browser has no WebGL2.');
      if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This GPU cannot draw to HDR buffers.');
      this.canvas = canvas; this.scale = 1; this.maxDpr = 1.5; this.frame = 0;
      const q = S.QUAD_VS;
      this.p = {
        sky: this.prog(q, S.SKY_FS), ocean: this.prog(S.OCEAN_VS, S.OCEAN_FS), wake: this.prog(q, S.WAKE_FS), rock: this.prog(S.ROCK_VS, S.ROCK_FS),
        rider: this.prog(S.RIDER_VS, S.RIDER_FS), sprite: this.prog(S.SPRITE_VS, S.SPRITE_FS), down: this.prog(q, S.DOWN_FS), up: this.prog(q, S.UP_FS), post: this.prog(q, S.POST_FS),
      };
      this.empty = gl.createVertexArray();
      this.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.noise);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels(512)); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      this.prof = this.tex(SN, PN, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST, gl.CLAMP_TO_EDGE, TABLE);
      this.wake = [0, 1].map(() => this.target(1024, 1024, gl.REPEAT));
      this.ocean(); this.rocks(); this.sprites(); this.box();
      this.resize();
    }
    prog(vs, fs) {
      const gl = this.gl, p = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
      const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = [gl.getUniformLocation(p, a.name), a.type]; }
      return { p, u };
    }
    use(P, ...sets) { this.gl.useProgram(P.p); this.set(P, ...sets); }
    set(P, ...sets) {
      const gl = this.gl; let unit = 0;
      for (const set of sets) for (const k in set) {
        const u = P.u[k]; if (!u) continue; const v = set[k], l = u[0];
        switch (u[1]) {
          case gl.FLOAT: gl.uniform1f(l, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(l, v); break;
          case gl.FLOAT_VEC4: gl.uniform4fv(l, v); break; case gl.FLOAT_MAT3: gl.uniformMatrix3fv(l, false, v); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(l, false, v); break;
          case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(l, unit++); break;
        }
      }
    }
    tex(w, h, int, fmt, type, filter, wrap, data) {
      const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, int, w, h, 0, fmt, type, data || null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t;
    }
    target(w, h, wrap) {
      const gl = this.gl, t = this.tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR, wrap || gl.CLAMP_TO_EDGE), f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      return { t, f, w, h };
    }
    drop(o) { if (o) { this.gl.deleteTexture(o.t); this.gl.deleteFramebuffer(o.f); } }
    resize() {
      const gl = this.gl, d = Math.min(window.devicePixelRatio || 1, this.maxDpr) * this.scale;
      const w = Math.max(320, Math.round(this.canvas.clientWidth * d)), h = Math.max(180, Math.round(this.canvas.clientHeight * d));
      if (w === this.w && h === this.h) return; this.w = this.canvas.width = w; this.h = this.canvas.height = h;
      if (this.ms) { gl.deleteFramebuffer(this.ms); gl.deleteRenderbuffer(this.rc); gl.deleteRenderbuffer(this.rd); this.drop(this.hdr); this.bloom.forEach(b => this.drop(b)); }
      const n = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)[0] || 0);
      this.ms = gl.createFramebuffer(); this.rc = gl.createRenderbuffer(); this.rd = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.rc);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rd);
      this.hdr = this.target(w, h); this.bloom = []; for (let i = 1; i <= 6; i++) this.bloom.push(this.target(Math.max(2, w >> i), Math.max(2, h >> i)));
    }
    buf(data, loc, size, usage) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); return b; }
    // One grid shape per level of detail; every row of waves is a draw of one of them.
    ocean() {
      const seg = [4, 6, 8, 10, 12, 15, 16, 14, 14, 16, 16, 16, 16, 16, 14, 8];
      this.lod = [this.grid(75, 0.5, 1.085, seg), this.grid(120, 1.6, 1.10, seg.map(n => Math.max(2, Math.round(n * 0.5)))), this.grid(160, 5, 1.12, seg.map(n => Math.max(1, Math.round(n * 0.25))))];
      this.cells = new Float32Array(80);
    }
    grid(core, step, grow, seg) {
      const gl = this.gl, xs = [], sv = [-0.02];
      for (let x = -core; x <= core + 1e-6; x += step) xs.push(x);
      for (let d = step, x = core; x < 3500;) { d *= grow; x += d; xs.push(x); xs.unshift(-x); }
      seg.forEach((n, i) => { for (let k = 0; k < n; k++) sv.push(i + k / n); }); sv.push(16, 16.02);
      const W = xs.length, H = sv.length, v = new Float32Array(W * H * 2), ix = new Uint32Array((W - 1) * (H - 1) * 6); let o = 0;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { v[o++] = xs[i]; v[o++] = sv[j]; }
      o = 0; for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i; ix[o++] = a; ix[o++] = a + 1; ix[o++] = a + W; ix[o++] = a + 1; ix[o++] = a + W + 1; ix[o++] = a + W; }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); this.buf(v, 0, 2);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
      return { vao, n: ix.length, step };
    }
    rows(sea, cam) {
      const gl = this.gl, P = this.p.ocean, k0 = sea.rowAt(cam.pos[2]), N = 8, x = cam.pos[0], cells = this.cells;
      const put = (m, set) => { this.set(P, set); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
      // nearest first, so hidden rows cost little
      for (let i = 0; i <= N * 2; i++) {
        const d = i & 1 ? (i + 1) >> 1 : -(i >> 1), k = k0 + d, r = sea.row(k), m = this.lod[Math.abs(d) <= 1 ? 0 : Math.abs(d) <= 3 ? 1 : 2], j0 = Math.floor((x - r.shift) / LX) - 9;
        for (let j = 0; j < 20; j++) cells.set(sea.peak(k, j0 + j), j * 4);
        put(m, { uFlat: 0, uGridX: Math.round(x / m.step) * m.step, uRowZ: r.z, uShift: r.shift, uH: r.H, uLow: r.low, uL: r.L, uJ0: j0, uCells: cells });
      }
      for (const s of [-1, 1]) put(this.lod[2], { uFlat: s, uGridX: x, uRowZ: (k0 + s * N) * 2 * sea.B + s * sea.B });
    }
    rocks() {
      const gl = this.gl, p = [], n = [];
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3, b = a + Math.PI / 3, m = a + Math.PI / 6, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)];
        p.push(A[0], 0, A[1], A[0], 1, A[1], B[0], 1, B[1], A[0], 0, A[1], B[0], 1, B[1], B[0], 0, B[1]); for (let k = 0; k < 6; k++) n.push(Math.cos(m), 0, Math.sin(m));
        p.push(0, 1, 0, B[0], 1, B[1], A[0], 1, A[1]); for (let k = 0; k < 3; k++) n.push(0, 1, 0);
      }
      this.rVao = gl.createVertexArray(); gl.bindVertexArray(this.rVao); this.buf(new Float32Array(p), 0, 3); this.buf(new Float32Array(n), 1, 3); this.rV = p.length / 3;
      this.rData = new Float32Array(1500 * 8); this.rBuf = this.inst(this.rData, [[2, 4], [3, 4]]); gl.bindVertexArray(null);
    }
    inst(data, attrs) {
      const gl = this.gl, b = gl.createBuffer(), st = attrs.reduce((a, q) => a + q[1], 0) * 4; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      let o = 0; for (const [l, n] of attrs) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(l, 1); o += n * 4; } return b;
    }
    sprites() {
      const gl = this.gl; this.sVao = gl.createVertexArray(); gl.bindVertexArray(this.sVao); this.buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 0, 2);
      this.sData = new Float32Array(5200 * 12); this.sBuf = this.inst(this.sData, [[1, 4], [2, 4], [3, 4]]); gl.bindVertexArray(null);
    }
    box() {
      const gl = this.gl, v = [], F = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
      for (const [a, b, c] of F) for (const s of [-1, 1]) { const q = (i, j) => { const p = [0, 0, 0]; p[a] = s; p[b] = i; p[c] = j; return p; }; const t = s > 0 ? [q(-1, -1), q(1, -1), q(1, 1), q(-1, -1), q(1, 1), q(-1, 1)] : [q(-1, -1), q(1, 1), q(1, -1), q(-1, -1), q(-1, 1), q(1, 1)]; for (const p of t) v.push(...p); }
      this.bVao = gl.createVertexArray(); gl.bindVertexArray(this.bVao); this.buf(new Float32Array(v), 0, 3); gl.bindVertexArray(null);
    }
    clearWake() { const gl = this.gl; for (const w of this.wake) { gl.bindFramebuffer(gl.FRAMEBUFFER, w.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } }
    tri(P, dst, ...u) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h); this.use(P, ...u); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }

    draw(f) { // f: env, cam, sea, rider, rocks n, sprites n, wake seg, post
      const gl = this.gl, P = this.p, WW = 160; this.frame++;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      if (f.wake) { const [a, b] = this.wake; this.tri(P.wake, b, { uPrev: a.t, uW: WW }, f.wake); this.wake = [b, a]; }
      const c = f.cam, asp = this.w / this.h, vp = M.mul(M.persp(c.fov, asp, 0.12, 9000), M.view(c.pos, c.r, c.u, c.f));
      const base = Object.assign({ uCam: c.pos, uNoise: this.noise, uVP: vp }, f.env);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); gl.viewport(0, 0, this.w, this.h); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      this.use(P.ocean, base, { uProf: this.prof, uChop: f.sea.chop, uB: f.sea.B, uLX: LX, uWake: this.wake[0].t, uWakeW: WW }, f.ocean);
      this.rows(f.sea, c);
      if (f.rocks) { this.use(P.rock, base); gl.bindVertexArray(this.rVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.rBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rData, 0, f.rocks * 8); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.rV, f.rocks); }
      if (f.rider) {
        gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        this.use(P.rider, base, f.rider, { uPix: 2 * Math.tan(c.fov / 2) / this.h * 1.2 }); gl.bindVertexArray(this.bVao); gl.drawArrays(gl.TRIANGLES, 0, 36);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.disable(gl.CULL_FACE);
      }
      this.use(P.sky, base, { uInvVP: M.inv(vp) }); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (f.sprites) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        this.use(P.sprite, base, { uRight: c.r, uUp: c.u }); gl.bindVertexArray(this.sVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.sBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sData, 0, f.sprites * 12);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.sprites); gl.disable(gl.BLEND); gl.depthMask(true);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.hdr.f); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.disable(gl.DEPTH_TEST); let src = this.hdr; const B = this.bloom;
      B.forEach((b, i) => { this.tri(P.down, b, { uTex: src.t, uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); src = b; });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = B.length - 1; i > 0; i--) this.tri(P.up, B[i - 1], { uTex: B[i].t, uPx: [1 / B[i].w, 1 / B[i].h], uK: 0.72 });
      gl.disable(gl.BLEND);
      this.tri(P.post, null, { uTex: this.hdr.t, uBloom: B[0].t, uNoise: this.noise, uAspect: asp, uTime: f.env.uTime }, f.post);
    }
  }
  Object.assign(root.TL, { Gfx, V, M });
})(window);
