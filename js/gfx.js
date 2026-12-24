// WebGL2 plumbing and the frame itself.
(function (root) {
  'use strict';
  const { TABLE, SN, PN, LX, GLSL: S, riderFS, rng } = root.TL;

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

  // Ripples as slopes, not heights: a tileable sum of sines differentiated exactly, so there is
  // no stair-stepping and the mipmaps stay honest. RG broad and directional, BA fine and even.
  function ripplePixels(N) {
    const r = rng(77), out = new Float32Array(N * N * 4), T = Math.PI * 2 / N;
    const layer = (n, lo, hi, dir, pw, ch) => {
      const gx = new Float32Array(N * N), gy = new Float32Array(N * N), sx = new Float32Array(N), cx = new Float32Array(N);
      for (let w = 0; w < n; w++) {
        const k = lo + (hi - lo) * Math.pow(r(), 1.6), a = dir ? Math.PI / 2 + (r() + r() - 1) * 1.15 : r() * 6.2832, kx = Math.round(Math.cos(a) * k), ky = Math.round(Math.sin(a) * k), m = Math.hypot(kx, ky); if (!m) continue;
        const amp = Math.pow(m, -pw), p = r() * 6.2832; for (let x = 0; x < N; x++) { sx[x] = Math.sin(kx * x * T + p); cx[x] = Math.cos(kx * x * T + p); }
        for (let y = 0, i = 0; y < N; y++) { const s = Math.sin(ky * y * T), c = Math.cos(ky * y * T); for (let x = 0; x < N; x++, i++) { const v = (cx[x] * c - sx[x] * s) * amp; gx[i] += v * kx; gy[i] += v * ky; } }
      }
      let e = 0; for (let i = 0; i < gx.length; i++) e += gx[i] * gx[i] + gy[i] * gy[i]; e = 1 / Math.sqrt(e / gx.length); for (let i = 0; i < gx.length; i++) { out[i * 4 + ch] = gx[i] * e; out[i * 4 + ch + 1] = gy[i] * e; }
    };
    layer(44, 2, 17, true, 1.55, 0); layer(60, 4, 34, false, 1.35, 2); return out;
  }
  // Foam: R billowing height, G bubble lace, BA the height's slope.
  function foamPixels(N) {
    const r = rng(4242), h = new Float32Array(N * N), lace = new Float32Array(N * N), out = new Uint8Array(N * N * 4);
    for (const [n, w, l] of [[6, .42, 0], [14, .27, .2], [33, .19, .45], [74, .12, .35]]) {
      const p = new Float32Array(n * n * 2); for (let i = 0; i < p.length; i++) p[i] = r();
      for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
        const u = x / N * n, v = y / N * n, xi = u | 0, yi = v | 0; let a = 9, b = 9;
        for (let q = -1; q <= 1; q++) for (let j = -1; j <= 1; j++) { const o = ((yi + q + n) % n * n + (xi + j + n) % n) * 2, dx = xi + j + p[o] - u, dy = yi + q + p[o + 1] - v, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
        h[i] += w * Math.max(0, 1 - a * 1.25); lace[i] += l * (1 - Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) * 1.9));
      }
    }
    let lo = 9, hi = -9; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) / (hi - lo);
    const enc = v => Math.max(0, Math.min(255, 127.5 + v * 127.5 * N / 60));
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const X = (x + 1) % N, Xm = (x + N - 1) % N, Y = (y + 1) % N, Ym = (y + N - 1) % N; out[i * 4] = h[i] * 255; out[i * 4 + 1] = lace[i] * 255; out[i * 4 + 2] = enc(h[y * N + X] - h[y * N + Xm]); out[i * 4 + 3] = enc(h[Y * N + x] - h[Ym * N + x]); }
    return out;
  }
  // The moon's face: soft dark seas, rimmed craters, two with rays.
  function moonPixels(N) {
    const r = rng(1969), out = new Uint8Array(N * N * 4), seas = [], pits = [];
    for (let i = 0; i < 15; i++) seas.push([.2 + r() * .55, .22 + r() * .6, .05 + r() * .12, .3 + r() * .45]);
    for (let i = 0; i < 95; i++) pits.push([r(), r(), .006 + .034 * Math.pow(r(), 3.2), .5 + r() * .5]); const rays = [[.42, .80, .30], [.70, .36, .17]];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N; let s = 0, c = 0; const wx = u + .02 * Math.sin(v * 31 + u * 9) + .011 * Math.sin(v * 71), wy = v + .02 * Math.sin(u * 27 - v * 11) + .011 * Math.sin(u * 83);
      for (const q of seas) { const d = Math.hypot((wx - q[0]) * 1.1, wy - q[1]) / q[2]; if (d < 1.6) s = Math.max(s, q[3] * (1 - Math.min(1, Math.max(0, (d - .75) / .75)))); }
      for (const q of pits) { const dx = u - q[0], dy = v - q[1], d = Math.hypot(dx, dy) / q[2]; if (d < 1.5) c += q[3] * (d < 1 ? -.13 * (1 - d * d) + .10 * (dx - dy) / q[2] : .15 * Math.pow(1 - (d - 1) * 2, 2)); }
      for (const q of rays) { const dx = u - q[0], dy = v - q[1], d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); if (d < q[2]) c += .17 * (1 - d / q[2]) * (.35 + .65 * Math.pow(Math.abs(Math.sin(a * 6.5 + Math.sin(a * 3) * 1.4)), 5)); }
      const o = (y * N + x) * 4, g = .82 - s * .50 + c + (r() - .5) * .03; out[o] = out[o + 1] = out[o + 2] = Math.max(0, Math.min(255, g * 255)); out[o + 3] = 255;
    }
    return out;
  }

  const NPART = 16384, FP = 16; // GPU particle ring

  class Gfx {
    constructor(canvas) {
      const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('This browser has no WebGL2.');
      if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This GPU cannot draw to HDR buffers.');
      this.canvas = canvas; this.scale = 1; this.maxDpr = 1.5; this.frame = 0;
      const q = S.QUAD_VS;
      this.p = {
        sky: this.prog(q, S.SKY_FS), ocean: this.prog(S.OCEAN_VS, S.OCEAN_FS), wake: this.prog(q, S.WAKE_FS), rock: this.prog(S.ROCK_VS, S.ROCK_FS),
        sprite: this.prog(S.SPRITE_VS, S.SPRITE_FS), dust: this.prog(S.DUST_VS, S.DUST_FS), rays: this.prog(q, S.RAYS_FS), down: this.prog(q, S.DOWN_FS), up: this.prog(q, S.UP_FS), post: this.prog(q, S.POST_FS),
      };
      this.rider(0, true); this.empty = gl.createVertexArray();
      const an = gl.getExtension('EXT_texture_filter_anisotropic');
      const mip = (int, type, N, data) => { const t = this.tex(N, N, int, gl.RGBA, type, gl.LINEAR, gl.REPEAT, data); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; };
      this.noise = mip(gl.RGBA8, gl.UNSIGNED_BYTE, 512, noisePixels(512)); this.detail = mip(gl.RGBA16F, gl.FLOAT, 512, ripplePixels(512)); this.foam = mip(gl.RGBA8, gl.UNSIGNED_BYTE, 512, foamPixels(512)); this.moon = mip(gl.RGBA8, gl.UNSIGNED_BYTE, 512, moonPixels(512));
      this.prof = this.tex(SN, PN, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST, gl.CLAMP_TO_EDGE, TABLE);
      this.wake = [0, 1].map(() => this.target(1024, 1024, gl.REPEAT));
      this.ocean(); this.rocks(); this.sprites(); this.box();
      this.resize();
    }
    // Riders are compiled when somebody first wears one, in the background where the browser can; until then the plain one stands in.
    rider(i, wait) {
      const gl = this.gl, R = this.cast = this.cast || [], bg = this.bg === undefined ? this.bg = gl.getExtension('KHR_parallel_shader_compile') : this.bg; let r = R[i];
      if (!r) { r = R[i] = { p: gl.createProgram() }; for (const [t, src] of [[gl.VERTEX_SHADER, S.RIDER_VS], [gl.FRAGMENT_SHADER, riderFS(i)]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(r.p, s); (r.s = r.s || []).push(s); } gl.linkProgram(r.p); if (!wait && bg) return null; }
      if (r.u) return r.drawn || wait || this.frame - (this.newest || -99) > 12 ? r : null; if (r.bad || (!wait && bg && !gl.getProgramParameter(r.p, bg.COMPLETION_STATUS_KHR))) return null;
      if (!gl.getProgramParameter(r.p, gl.LINK_STATUS)) { r.bad = true; const why = 'Rider ' + i + ': ' + (r.s.map(s => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(r.p)); if (!i) throw new Error(why); console.error(why); return null; }
      r.u = this.uniforms(r.p); return this.rider(i, wait);
    }
    // The first draw of a new rider costs a moment too. While nobody is busy riding, get them all ready, one at a time and out of sight.
    warm(n) {
      if (this.frame % 20) return; for (let i = 0; i < n; i++) { const r = (this.cast || [])[i]; if (r && (r.drawn || r.bad)) continue; const q = this.rider(i); if (q) { this.wear(q, { uPos: [0, 1e5, 0], uBox: 1, uScale: 1, uPix: .001 }); } return; }
    }
    wear(R, ...u) { this.use(R, ...u); this.gl.drawArrays(this.gl.TRIANGLES, 0, 36); if (!R.drawn) { R.drawn = true; this.newest = this.frame; } }
    uniforms(p) { const gl = this.gl, u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = [gl.getUniformLocation(p, a.name), a.type]; } return u; }
    prog(vs, fs) {
      const gl = this.gl, p = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
      return { p, u: this.uniforms(p) };
    }
    use(P, ...sets) { this.gl.useProgram(P.p); this.set(P, ...sets); }
    set(P, ...sets) {
      const gl = this.gl; let unit = 0;
      for (const set of sets) for (const k in set) {
        const u = P.u[k]; if (!u) continue; const v = set[k], l = u[0];
        switch (u[1]) {
          case gl.FLOAT: if (typeof v === 'number') gl.uniform1f(l, v); else gl.uniform1fv(l, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(l, v); break;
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
      if (this.ms) { gl.deleteFramebuffer(this.ms); gl.deleteRenderbuffer(this.rc); gl.deleteRenderbuffer(this.rd); gl.deleteFramebuffer(this.rf); gl.deleteTexture(this.dt); this.drop(this.rays); this.drop(this.hdr); this.bloom.forEach(b => this.drop(b)); }
      const n = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)[0] || 0);
      this.ms = gl.createFramebuffer(); this.rc = gl.createRenderbuffer(); this.rd = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.rc);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rd);
      this.hdr = this.target(w, h); this.rays = this.target(Math.max(2, w >> 2), Math.max(2, h >> 2));
      this.dt = this.tex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST, gl.CLAMP_TO_EDGE);
      this.rf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.rf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.hdr.t, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.dt, 0);
      this.bloom = []; for (let i = 1; i <= 6; i++) this.bloom.push(this.target(Math.max(2, w >> i), Math.max(2, h >> i)));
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
        for (let j = 0; j < 20; j++) { const p = sea.peak(k, j0 + j); for (let i = 0; i < 4; i++) cells[j * 4 + i] = p[i]; }
        put(m, { uFlat: 0, uGridX: Math.round(x / m.step) * m.step, uRowZ: r.z, uShift: r.shift, uLow: r.low, uJ0: j0, uCells: cells });
      }
      for (const s of [-1, 1]) put(this.lod[2], { uFlat: s, uGridX: x, uRowZ: (k0 + s * N) * 2 * sea.B + s * sea.B });
    }
    rocks() {
      const gl = this.gl, p = [], n = [];
      for (let i = 0; i < 6; i++) { // position + how close to a vertical edge (-1..1)
        const a = i * Math.PI / 3, b = a + Math.PI / 3, m = a + Math.PI / 6, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)];
        p.push(A[0], 0, A[1], -1, A[0], 1, A[1], -1, B[0], 1, B[1], 1, A[0], 0, A[1], -1, B[0], 1, B[1], 1, B[0], 0, B[1], 1); for (let k = 0; k < 6; k++) n.push(Math.cos(m), 0, Math.sin(m));
        p.push(0, 1, 0, 0, B[0], 1, B[1], 1, A[0], 1, A[1], 1); for (let k = 0; k < 3; k++) n.push(0, 1, 0);
      }
      this.rVao = gl.createVertexArray(); gl.bindVertexArray(this.rVao); this.buf(new Float32Array(p), 0, 4); this.buf(new Float32Array(n), 1, 3); this.rV = p.length / 4;
      this.rData = new Float32Array(5200 * 8); this.rBuf = this.inst(this.rData, [[2, 4], [3, 4]]); gl.bindVertexArray(null);
    }
    inst(data, attrs) {
      const gl = this.gl, b = gl.createBuffer(), st = attrs.reduce((a, q) => a + q[1], 0) * 4; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      let o = 0; for (const [l, n] of attrs) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(l, 1); o += n * 4; } return b;
    }
    // Two buffers, one layout: a ring the GPU flies on its own, and a small one placed by hand each frame.
    sprites() {
      const gl = this.gl, quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), at = [[1, 4], [2, 4], [3, 4], [4, 4]];
      const make = data => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); this.buf(quad, 0, 2); const buf = this.inst(data, at); gl.bindVertexArray(null); return { vao, buf, data }; };
      this.ring = make(new Float32Array(NPART * FP)); this.hand = make(new Float32Array(900 * FP)); this.head = 0; this.fresh = 0;
      this.dVao = gl.createVertexArray(); gl.bindVertexArray(this.dVao); this.buf(quad, 0, 2); gl.bindVertexArray(null); this.clearParticles();
    }
    clearParticles() { const d = this.ring.data; d.fill(0); for (let i = 0; i < NPART; i++) { d[i * FP + 3] = -1e4; d[i * FP + 7] = 1; } this.head = 0; this.fresh = NPART; }
    emit(x, y, z, t, vx, vy, vz, life, size, grow, type, c, a) {
      const d = this.ring.data, o = this.head * FP; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = t; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = size; d[o + 9] = grow; d[o + 10] = type; d[o + 11] = Math.random() * 7; d[o + 12] = c[0]; d[o + 13] = c[1]; d[o + 14] = c[2]; d[o + 15] = a;
      this.head = (this.head + 1) % NPART; if (this.fresh < NPART) this.fresh++;
    }
    upload() { // only what was born since the last frame
      if (!this.fresh) return; const gl = this.gl, d = this.ring.data, n = this.fresh, a = (this.head - n + NPART) % NPART; gl.bindBuffer(gl.ARRAY_BUFFER, this.ring.buf);
      const put = (i, c) => { if (c > 0) gl.bufferSubData(gl.ARRAY_BUFFER, i * FP * 4, d, i * FP, c * FP); }; if (n >= NPART) put(0, NPART); else if (a + n <= NPART) put(a, n); else { put(a, NPART - a); put(0, a + n - NPART); } this.fresh = 0;
    }
    box() {
      const gl = this.gl, v = [], F = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
      for (const [a, b, c] of F) for (const s of [-1, 1]) { const q = (i, j) => { const p = [0, 0, 0]; p[a] = s; p[b] = i; p[c] = j; return p; }; const t = s > 0 ? [q(-1, -1), q(1, -1), q(1, 1), q(-1, -1), q(1, 1), q(-1, 1)] : [q(-1, -1), q(1, 1), q(1, -1), q(-1, -1), q(-1, 1), q(1, 1)]; for (const p of t) v.push(...p); }
      this.bVao = gl.createVertexArray(); gl.bindVertexArray(this.bVao); this.buf(new Float32Array(v), 0, 3); gl.bindVertexArray(null);
    }
    clearWake() { const gl = this.gl; for (const w of this.wake) { gl.bindFramebuffer(gl.FRAMEBUFFER, w.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } }
    tri(P, dst, ...u) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h); this.use(P, ...u); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }

    draw(f) { // f: env, cam, sea, riders, rocks n, sprites n, wake seg, post
      const gl = this.gl, P = this.p, WW = 160; this.frame++;
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      if (f.wake) { const [a, b] = this.wake; this.tri(P.wake, b, { uPrev: a.t, uW: WW }, f.wake); this.wake = [b, a]; }
      const c = f.cam, asp = this.w / this.h, vp = M.mul(M.persp(c.fov, asp, 0.12, 9000), M.view(c.pos, c.r, c.u, c.f));
      const base = Object.assign({ uCam: c.pos, uNoise: this.noise, uVP: vp }, f.env);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); gl.viewport(0, 0, this.w, this.h); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      this.use(P.ocean, base, { uProf: this.prof, uDetail: this.detail, uFoam: this.foam, uChop: f.sea.chop, uB: f.sea.B, uLX: LX, uWake: this.wake[0].t, uWakeW: WW }, f.ocean);
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); this.rows(f.sea, c); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      if (f.rocks) { this.use(P.rock, base); gl.bindVertexArray(this.rVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.rBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rData, 0, f.rocks * 8); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.rV, f.rocks); }
      if (f.riders) {
        gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.bindVertexArray(this.bVao); for (const r of f.riders) this.wear(this.rider(r.skin || 0) || this.rider(r.last || 0) || this.rider(0, true), base, r, { uPix: 2 * Math.tan(c.fov / 2) / this.h * 1.2 }); if (f.warm) this.warm(f.warm);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.disable(gl.CULL_FACE);
      }
      this.use(P.sky, base, { uInvVP: M.inv(vp), uMoonTex: this.moon }); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
      // resolve, then draw everything see-through against the finished depth so it melts into surfaces
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.rf); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
      const mz = V.dot(f.env.uMoon, c.f), k = 1 / Math.tan(c.fov / 2), mx = V.dot(f.env.uMoon, c.r) * k / asp / Math.max(mz, .05), my = V.dot(f.env.uMoon, c.u) * k / Math.max(mz, .05), ray = mz > .1 ? Math.max(0, 1 - Math.max(Math.abs(mx), Math.abs(my)) / 1.7) : 0;
      if (ray > 0) this.tri(P.rays, this.rays, { uTex: this.hdr.t, uDepth: this.dt, uAt: [mx * .5 + .5, my * .5 + .5], uAspect: asp });
      this.upload(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.f); gl.viewport(0, 0, this.w, this.h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const air = { uRight: c.r, uUp: c.u, uCamV: c.v, uDepth: this.dt, uNow: f.env.uTime };
      this.use(P.sprite, base, air); gl.bindVertexArray(this.ring.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, NPART);
      if (f.sprites) { gl.bindBuffer(gl.ARRAY_BUFFER, this.hand.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.hand.data, 0, f.sprites * FP); gl.bindVertexArray(this.hand.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.sprites); }
      this.use(P.dust, base, air, { uDust: f.dust, uRain: f.rain || 0 }); gl.bindVertexArray(this.dVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.rain ? 2200 : 900); gl.disable(gl.BLEND);
      gl.depthMask(true); let src = this.hdr; const B = this.bloom;
      B.forEach((b, i) => { this.tri(P.down, b, { uTex: src.t, uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1, uKnee: f.post.uKnee }); src = b; });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = B.length - 1; i > 0; i--) this.tri(P.up, B[i - 1], { uTex: B[i].t, uPx: [1 / B[i].w, 1 / B[i].h], uK: 0.72 });
      gl.disable(gl.BLEND);
      this.tri(P.post, null, { uTex: this.hdr.t, uBloom: B[0].t, uRays: this.rays.t, uRay: ray * f.post.uRayK, uPx: [1 / this.w, 1 / this.h], uSharp: 1.1 - this.scale * .55, uMoonCol: f.env.uMoonCol, uNoise: this.noise, uAspect: asp, uTime: f.env.uTime }, f.post);
    }
  }
  Object.assign(root.TL, { Gfx, V, M });
})(window);
