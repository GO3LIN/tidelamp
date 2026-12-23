// The loop: input -> sim -> camera, pose, spray -> frame. Plus menus and HUD.
(function () {
  'use strict';
  const { Sim, Bot, LEVELS, Gfx, V, Audio, ss, lerp, clamp, rng } = window.TL;
  const $ = id => document.getElementById(id), body = document.body;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- look of each swell ----------
  const lin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
  const LOOKS = [
    { zen: '#080d30', mid: '#2b3a80', hor: '#d97f78', moonCol: '#fff0d8', deep: '#051d38', scat: '#1fb39c', glow: '#5dffd0', lamp: '#ffb04a', size: 0.105, moon: [0.86, 0.20, -0.36], rocks: 0.35, sat: 1.06, shadow: '#070b1c', css: ['#ffd9a8', '#5dffd0'] },
    { zen: '#07091f', mid: '#34256b', hor: '#a764b4', moonCol: '#e6e4ff', deep: '#10123c', scat: '#6a4fe0', glow: '#ffb45e', lamp: '#ffa23c', size: 0.085, moon: [0.90, 0.27, -0.20], rocks: 1.0, sat: 1.05, shadow: '#0a0718', css: ['#e6dcff', '#ffb45e'] },
    { zen: '#09040f', mid: '#3a1030', hor: '#c9503a', moonCol: '#ffa070', deep: '#120a22', scat: '#8e2350', glow: '#ff8a5e', lamp: '#ffd27a', size: 0.17, moon: [0.88, 0.23, -0.30], rocks: 0.6, sat: 0.98, shadow: '#10050d', css: ['#ffdccb', '#ffd676'] },
  ].map(l => ({ ...l, moonDir: V.norm(l.moon), c: Object.fromEntries(['zen', 'mid', 'hor', 'moonCol', 'deep', 'scat', 'glow', 'lamp', 'shadow'].map(k => [k, lin(l[k])])) }));

  let gfx; try { gfx = new Gfx($('view')); } catch (e) { $('fail').hidden = false; $('failWhy').textContent = e.message; body.dataset.state = 'fail'; console.error(e); return; }
  const audio = new Audio();
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('tidelamp.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('tidelamp.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

  let state = 'menu', sel = store.get('level', 0), sim, bot, look, time = 0, paused = false, slow = 1;
  const fx = { wet: 0, wash: 0, rush: 0, shake: 0, fade: 0 };

  // ---------- input ----------
  const keys = {}, touch = { stick: null, x: 0, y: 0, hold: null };
  const MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'c', ShiftLeft: 'd', ShiftRight: 'd' };
  function readInput() {
    const i = { steer: (keys.l ? 1 : 0) - (keys.r ? 1 : 0), pitch: (keys.d ? 1 : 0) - (keys.u ? 1 : 0), charge: !!keys.c, stall: !!keys.d };
    if (touch.stick !== null) { i.steer = clamp(-touch.x, -1, 1); i.pitch = clamp(touch.y, -1, 1); i.stall = touch.y > 0.75; }
    if (touch.hold !== null) i.charge = true;
    for (const p of (navigator.getGamepads ? navigator.getGamepads() : [])) if (p) {
      const dz = v => Math.abs(v) < 0.16 ? 0 : v;
      if (dz(p.axes[0]) || dz(p.axes[1])) { i.steer = -dz(p.axes[0]); i.pitch = dz(p.axes[1]); }
      if (p.buttons[0]?.pressed) i.charge = true; if (p.buttons[1]?.pressed || p.buttons[6]?.pressed) i.stall = true;
    }
    return i;
  }
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyM' && !e.repeat) return setMute(!audio.muted);
    if (state === 'ride') {
      if (MAP[e.code]) { keys[MAP[e.code]] = true; e.preventDefault(); }
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') pause(!paused);
      if (e.code === 'KeyR' && !paused) ride(sel);
    } else if (state === 'menu') {
      const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.code];
      if (d) { e.preventDefault(); choose((sel + d + 3) % 3, true); }
    } else if (state === 'over') { if (e.code === 'KeyR') ride(sel); if (e.code === 'Escape') menu(); }
  });
  addEventListener('keyup', e => { if (MAP[e.code]) keys[MAP[e.code]] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (state === 'ride') pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'ride') pause(true); });
  const view = $('view'), stick = $('stick');
  view.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || state !== 'ride' || paused) return; body.classList.add('touch');
    if (e.clientX < innerWidth * 0.5) { touch.stick = e.pointerId; touch.ox = e.clientX; touch.oy = e.clientY; touch.x = touch.y = 0; stick.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; stick.classList.add('on'); }
    else touch.hold = e.pointerId;
    view.setPointerCapture(e.pointerId);
  });
  view.addEventListener('pointermove', e => { if (e.pointerId === touch.stick) { touch.x = clamp((e.clientX - touch.ox) / 52, -1, 1); touch.y = clamp((e.clientY - touch.oy) / 52, -1, 1); stick.firstElementChild.style.transform = `translate(${touch.x * 30}px,${touch.y * 30}px)`; } });
  for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, e => { if (e.pointerId === touch.stick) { touch.stick = null; touch.x = touch.y = 0; stick.classList.remove('on'); } if (e.pointerId === touch.hold) touch.hold = null; });

  // ---------- spray ----------
  const NP = 4300, P = { n: 0, d: new Float32Array(NP * 16) }; // x y z vx vy vz size grow life max r g b a type seed
  function puff(x, y, z, vx, vy, vz, size, grow, life, c, a, type) {
    if (P.n >= NP) return; const o = P.n++ * 16, d = P.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = size; d[o + 7] = grow; d[o + 8] = 0; d[o + 9] = life; d[o + 10] = c[0]; d[o + 11] = c[1]; d[o + 12] = c[2]; d[o + 13] = a; d[o + 14] = type || 0; d[o + 15] = Math.random() * 7;
  }
  const R = (a, b) => a + Math.random() * (b - a);
  let mist = [1, 1, 1];
  const owed = {}; const due = (k, rate, dt) => { owed[k] = (owed[k] || 0) + rate * dt; const n = owed[k] | 0; owed[k] -= n; return n; };
  function burst(p, n, pw, glow) {
    for (let i = 0; i < n; i++) { const a = R(0, 6.283), r = Math.sqrt(Math.random()); puff(p[0] + R(-.6, .6), p[1] + .1, p[2] + R(-.6, .6), Math.cos(a) * r * 6 * pw + sim.v * .45, R(2, 9) * pw, Math.sin(a) * r * 5 * pw + 1, R(.15, .5), R(1.2, 2.8), R(.6, 1.5), mist, R(.15, .4)); }
    for (let i = 0; i < glow; i++) puff(p[0], p[1] + .2, p[2], R(-5, 9), R(2, 10) * pw, R(-4, 6), R(.08, .2), 0, R(.5, 1.4), look.c.glow, R(.8, 1.8), 1);
  }
  function spray(dt) {
    const w = sim.wave, L = w.L, H = w.H, x = sim.x;
    for (let n = due('crest', 330, dt); n--;) {
      const px = x + R(-35, 120), ph = w.phase(px - w.xb), k = ss(.55, 1.15, ph) * (1 - ss(2.3, 2.8, ph)); if (Math.random() > k) continue;
      const f = w.at(px, ph > 1.4 ? 6.4 : 6); puff(px, f.y + .1, f.z, R(-2, 2), R(1.5, 4.5), R(-10, -4), R(.25, .7) * L, R(1.2, 2.8), R(.8, 2.0), mist, R(.05, .15));
    }
    for (let n = due('hit', 250, dt); n--;) {
      const px = w.xb + R(-46, -3) * L, f = w.at(px, 14.7); if (f.ph < 1.9) continue;
      puff(px, f.y + .3, f.z + R(-.5, 1.5) * L, R(-1, 4), R(3, 10) * Math.sqrt(L), R(0, 5), R(.6, 1.5) * L, R(1.5, 4), R(.8, 2), mist, R(.08, .26));
      if (Math.random() < .25) puff(px, f.y + .5, f.z, R(-2, 5), R(4, 11), R(0, 6), R(.06, .16), 0, R(.6, 1.4), look.c.glow, R(.4, 1.1), 1);
    }
    for (let n = due('heap', 120, dt); n--;) { const px = w.xb + R(-130, -28) * L, f = w.at(px, R(4.5, 8)); puff(px, f.y, f.z, R(-2, 3), R(1, 5), R(-3, 5), R(1, 2) * L, R(1.5, 3), R(1, 2.4), mist, R(.06, .18)); }
    if (sim.mode === 'ride') {
      const f = sim.surf, q = Math.abs(sim.turn), up = [0, -f.tz, -f.ty].map(v => v), side = sim.turn > 0 ? -1 : 1;
      for (let n = due('rail', sim.v * 2.2 + q * sim.v * 17, dt); n--;) {
        const o = R(.2, 1), k = (1.5 + q * 5) * o, b = R(-1, .2);
        puff(x + b, sim.y + f.ny * .1, sim.z + f.nz * .1, sim.v * R(.25, .6), f.ny * k + up[2] * side * k * 1.1 + R(-.5, .5), f.nz * k + up[1] * side * k * 1.1 + R(-.5, .5), R(.08, .22), R(.5, 1.5), R(.35, .95), mist, R(.12, .42) * (.4 + q));
      }
      for (let n = due('mote', 14 + q * 60, dt); n--;) puff(x + R(-1, 0), sim.y + f.ny * .1, sim.z + f.nz * .1, sim.v * R(.2, .6), f.ny * R(1, 5) + R(-1, 1), f.nz * R(1, 5) + R(-1, 1), R(.05, .12), 0, R(.4, 1), look.c.glow, R(.6, 1.5), 1);
    } else if (sim.mode === 'down') for (let n = due('tumble', 130, dt); n--;) puff(x + R(-2, 2), sim.y + R(0, 1), sim.z + R(-2, 2), R(-2, 5), R(2, 7), R(-3, 5), R(.5, 1.2), R(1.5, 3), R(.6, 1.5), mist, R(.15, .35));
    if (sim.inTube) for (let n = due('drip', 60, dt); n--;) { const px = x + R(-6, 16), f = w.at(px, R(8.6, 10)); puff(px, f.y, f.z, R(2, 7), R(-2, 0), R(-1, 1), R(.03, .08), .1, R(.4, .9), Math.random() < .5 ? look.c.glow : mist, R(.4, .9), 1); }
  }
  function moveSpray(dt) {
    const d = P.d;
    for (let i = P.n - 1; i >= 0; i--) {
      const o = i * 16; d[o + 8] += dt;
      if (d[o + 8] > d[o + 9]) { const l = --P.n * 16; if (l !== o) d.copyWithin(o, l, l + 16); continue; }
      const drag = Math.exp(-dt * (d[o + 14] ? .4 : 1.1)); d[o + 3] *= drag; d[o + 5] *= drag; d[o + 4] = d[o + 4] * drag - (d[o + 14] ? 9 : 6) * dt;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt; d[o + 6] += d[o + 7] * dt;
    }
  }
  function fillSprites() {
    const s = gfx.sData; let n = 0;
    const put = (x, y, z, size, c, a, type, seed) => { if (n >= 5200) return; const o = n++ * 12; s[o] = x; s[o + 1] = y; s[o + 2] = z; s[o + 3] = size; s[o + 4] = c[0]; s[o + 5] = c[1]; s[o + 6] = c[2]; s[o + 7] = a; s[o + 8] = type; s[o + 9] = seed; s[o + 10] = 1; s[o + 11] = type ? 0 : seed; };
    for (const l of rockLamps) put(l[0], l[1], l[2], l[3], look.c.lamp, 1.6 + .3 * Math.sin(time * 1.3 + l[0]), 1, 0);
    for (const e of sim.embers) { if (e.x > sim.x + 150) continue; const p = sim.emberPos(e), a = ss(150, 110, e.x - sim.x); put(p[0], p[1], p[2], 1.25, look.c.lamp, a * (.85 + .15 * Math.sin(time * 5 + e.seed)), 2, e.seed); }
    for (const b of sim.buoys) { const p = sim.buoyPos(b); put(p[0], p[1] + p[3] * 1.9, p[2] + p[4] * 1.9, 1.5, [1, .10, .05], .7 + 1.8 * Math.pow(.5 + .5 * Math.sin(time * 5 + b.seed), 4), 1, 0); }
    const d = P.d;
    for (let i = 0; i < P.n; i++) { const o = i * 16, k = d[o + 8] / d[o + 9]; put(d[o], d[o + 1], d[o + 2], d[o + 6], [d[o + 10], d[o + 11], d[o + 12]], d[o + 13] * Math.min(1, k * 8) * (1 - k) * (d[o + 14] ? 1.6 : 1.3), d[o + 14], d[o + 15]); }
    return n;
  }

  // ---------- basalt ----------
  let rockCell = null, rockLamps = [], rockN = 0;
  function layRocks() {
    const C = 46, c0 = Math.floor(sim.x / C); if (c0 === rockCell) return; rockCell = c0; rockLamps = []; rockN = 0; const d = gfx.rData;
    for (let c = c0 - 14; c < c0 + 40; c++) {
      const r = rng(c * 7919 + sel * 131 + 5);
      if (r() > look.rocks * .8) continue;
      const sea = r() < .35, bx = c * C + r() * C, bz = sea ? -R2(r, 260, 760) : R2(r, 190, 640), big = r() * r(), n = 3 + (r() * 9 | 0), h = 9 + 60 * big;
      let top = 0, tx = bx, tz = bz;
      for (let i = 0; i < n && rockN < 840; i++) {
        const rad = R2(r, 2.6, 4.6), a = i * 2.4, q = Math.sqrt(i) * 5.4, hh = h * (1 - i / n * .75) * R2(r, .75, 1.05) + 2, o = rockN++ * 8;
        d[o] = bx + Math.cos(a) * q; d[o + 1] = -3; d[o + 2] = bz + Math.sin(a) * q; d[o + 3] = rad + 1; d[o + 4] = 1; d[o + 5] = 0; d[o + 6] = hh + 3; d[o + 7] = 0;
        if (hh > top) { top = hh; tx = d[o]; tz = d[o + 2]; }
      }
      if (r() < .55) rockLamps.push([tx, top + 2.2, tz, R2(r, 4, 7)]);
    }
  }
  const R2 = (r, a, b) => a + r() * (b - a);
  function buoyInstances() {
    const d = gfx.rData; let n = rockN;
    for (const b of sim.buoys) { if (b.x < sim.x - 120 || n > 890) continue; const p = sim.buoyPos(b), o = n++ * 8; d[o] = p[0]; d[o + 1] = p[1] - .3; d[o + 2] = p[2]; d[o + 3] = .62; d[o + 4] = p[3]; d[o + 5] = p[4]; d[o + 6] = 2; d[o + 7] = 1; }
    return n;
  }

  // ---------- the lamplighter ----------
  const Q = {
    fromBasis(f, u, r) { const m = [f[0], u[0], r[0], f[1], u[1], r[1], f[2], u[2], r[2]], t = m[0] + m[4] + m[8]; let s;
      if (t > 0) { s = Math.sqrt(t + 1) * 2; return [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; }
      if (m[0] > m[4] && m[0] > m[8]) { s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; }
      if (m[4] > m[8]) { s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; }
      s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; return [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]; },
    rot([x, y, z, w], v) { const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]]; },
    nlerp(a, b, t) { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((v, i) => v + (b[i] * s - v) * t), l = Math.hypot(...q); return q.map(v => v / l); },
  };
  const spin = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), x = V.cross(k, v), d = V.dot(k, v) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
  const SC = 1.32, who = { q: [0, 0, 0, 1], off: [0, 0, 0], crouch: 0, lean: 0, arms: 0, grab: 0, reach: 0, scarf: null, lamp: null, pos: [0, 0, 0] };
  function pose(dt) {
    const f = sim.surf; let fw, up, rt;
    if (sim.mode === 'ride') {
      const c = Math.cos(sim.th), s = Math.sin(sim.th); up = [0, f.ny, f.nz]; fw = [c, -f.ty * s, -f.tz * s]; if (sim.stance) fw = V.mul(fw, -1);
      up = spin(up, V.norm(fw), (sim.stance ? 1 : -1) * who.lean * .55); rt = V.norm(V.cross(fw, up)); up = V.cross(rt, fw);
    } else {
      const p = clamp(Math.atan2(sim.vy || 0, sim.vx || 10) * .55, -.7, .8), y = sim.yaw + (sim.stance ? Math.PI : 0);
      fw = [Math.cos(p), Math.sin(p), 0]; up = [-Math.sin(p), Math.cos(p), 0]; rt = [0, 0, 1];
      fw = spin(fw, up, y); rt = spin(rt, up, y); const a = sim.flip * (sim.stance ? -1 : 1); fw = spin(fw, rt, a); up = spin(up, rt, a);
    }
    who.q = Q.nlerp(who.q, Q.fromBasis(fw, up, rt), 1 - Math.exp(-dt * (sim.mode === 'ride' ? 15 : 26)));
    const k = 1 - Math.exp(-dt * 9), air = sim.mode === 'air', tube = sim.inTube;
    who.lean += (sim.turn * (sim.mode === 'ride' ? 1 : 0) - who.lean) * k;
    who.crouch += ((sim.charge > 0 ? .55 + .45 * sim.charge : tube ? .85 : air ? (keys.c ? 1 : .55) : .22 + .35 * Math.abs(sim.turn)) - who.crouch) * k * (sim.popT > 0 ? 2 : 1);
    who.arms += ((air ? 1 : Math.abs(sim.turn) * .7) - who.arms) * k; who.grab += ((air && sim.grab > 0 && lastInput.charge ? 1 : 0) - who.grab) * k; who.reach += ((tube ? 1 : 0) - who.reach) * k;
    who.off = V.mul(who.off, Math.exp(-dt * 11));
    const n = sim.mode === 'ride' ? [0, f.ny * .07, f.nz * .07] : [0, sim.mode === 'down' ? -.5 : 0, 0];
    who.pos = V.add(V.add([sim.x, sim.y, sim.z], n), who.off);

    const cr = who.crouch, le = who.lean, t = time, br = Math.sin(t * 2.1) * .012, J = [];
    const hip = [-.06, .80 - .34 * cr, .04 + le * .10], ch = [hip[0] + .10 + .14 * cr, hip[1] + .44 - .14 * cr + br, hip[2] - le * .16 - .03 - .06 * cr];
    const head = [ch[0] + .10 + .05 * cr, ch[1] + .27 - .05 * cr, ch[2] - .02 - le * .03], face = V.norm([.86, -.06, -.36 - le * .2]);
    J[0] = [-.40, .06, .03]; J[2] = [.30, .07, 0]; J[1] = [-.31 + .10 * cr, .06 + hip[1] * .55, -.10 - .13 * cr]; J[3] = [.24 + .06 * cr, .07 + hip[1] * .55, -.10 - .15 * cr];
    J[4] = hip; J[5] = ch; J[6] = head;
    const a = who.arms, g = who.grab, rc = who.reach;
    const hf = V.mix(V.mix([ch[0] + .50, ch[1] - .16 + .22 * a + le * .06, ch[2] - .16 - .20 * a], [ch[0] + .36, ch[1] + .10, ch[2] - .56], rc), [.34, .08, -.27], g);
    const hb = V.mix([ch[0] - .50, ch[1] - .05 + .28 * a - le * .06, ch[2] + .16 + .22 * a], [ch[0] - .42, ch[1] - .20, ch[2] + .22], rc);
    J[7] = [ch[0] + .12, ch[1] + .07, ch[2] - .05]; J[9] = hf; J[8] = V.add(V.mix(J[7], hf, .5), [0, -.09, .02]);
    J[10] = [ch[0] - .12, ch[1] + .07, ch[2] + .06]; J[12] = hb; J[11] = V.add(V.mix(J[10], hb, .5), [0, -.09, .03]);

    const W = p => V.add(who.pos, V.mul(Q.rot(who.q, p), SC)), qi = [-who.q[0], -who.q[1], -who.q[2], who.q[3]], Lc = p => V.mul(Q.rot(qi, V.sub(p, who.pos)), 1 / SC);
    const vel = sim.mode === 'air' ? [sim.vx, sim.vy, sim.vz] : [sim.v * Math.cos(sim.th), 0, 0];
    const hang = (s, anchor, len, grav, wind, damp, push) => { // one verlet link, kept in rider-relative space
      const a = V.sub(anchor, who.pos); if (!s.p) { s.p = V.add(a, [0, -len, 0]); s.v = [0, 0, 0]; }
      const h = Math.min(dt, .033); s.v = V.add(s.v, V.mul([-vel[0] * wind, -grav - vel[1] * wind * .6, -vel[2] * wind + Math.sin(t * 9 + len * 40) * wind * 8], h)); if (push) s.v = V.add(s.v, V.mul(push, h * 6)); s.v = V.mul(s.v, Math.exp(-h * damp));
      const p = V.add(s.p, V.mul(s.v, h)), d = V.sub(p, a), q = V.add(a, V.mul(V.norm(d), len)); if (h > 1e-5) s.v = V.mul(V.sub(q, s.p), 1 / h); s.p = q; if (V.len(s.v) > 14) s.v = V.mul(V.norm(s.v), 14); return V.add(q, who.pos);
    };
    who.scarf = who.scarf || [{}, {}, {}, {}]; who.lamp = who.lamp || {};
    const behind = Q.rot(who.q, [-10, 1, 9]); let an = W([ch[0] - .09, ch[1] + .10, ch[2] + .09]); [.26, .24, .22].forEach((l, i) => { an = hang(who.scarf[i], an, l * SC, 7, sim.mode === 'air' ? 1.2 : 3.4, 5, behind); J[13 + i] = Lc(an); });
    J[16] = Lc(hang(who.scarf[3], W([hip[0] - .02, hip[1] + .02, hip[2]]), .24 * SC, 14, 1.5, 7));
    const tip = [ch[0] - .30, ch[1] + .92, ch[2] + .16]; J[17] = tip; const lampW = hang(who.lamp, W(tip), .20 * SC, 16, .9, 2.2); J[18] = Lc(lampW); J[19] = face;
    who.lampPos = lampW;
    const F = Q.rot(who.q, [1, 0, 0]), U = Q.rot(who.q, [0, 1, 0]), Rr = Q.rot(who.q, [0, 0, 1]);
    return { uPos: who.pos, uRot: [...F, ...U, ...Rr], uBox: 2.75, uScale: SC, J: new Float32Array(J.flat()) };
  }

  // ---------- camera ----------
  const cam = { o: [-10, 4, 8], l: [6, 0, 0], fy: 0, fz: 0, tube: 0, air: 0, fov: 1.05, orbit: 0 };
  function camera(dt, snap) {
    const w = sim.wave, H = w.H, L = w.L, u = (sim.x - w.xb) / L, k = r => snap ? 1 : 1 - Math.exp(-dt * r);
    const wasIn = cam.tube > .5; cam.tube += ((sim.inTube ? 1 : 0) - cam.tube) * k(3.4); if (wasIn !== cam.tube > .5 && !snap) { fx.wet = 1; fx.wash = Math.max(fx.wash, .5); }
    cam.air += ((sim.mode === 'air' ? 1 : 0) - cam.air) * k(3);
    cam.fy += (sim.y - cam.fy) * k(sim.mode === 'air' ? 5 : 8); cam.fz += (sim.z - cam.fz) * k(6);
    const near = ss(15, 3, u); // beside the rider once the lip is close, so it never hangs in front of the lens
    let off = [-lerp(9.2, .6, near), 2.5 + H * .06 - near * .8, Math.max(6.2, lerp(6.2, 1.1 * H - cam.fz, near))];
    let at = [lerp(6.5, 3.2, near), .5, -1.2 - near];
    off = V.mix(off, [-10.5, .4, 9.5], cam.air); at = V.mix(at, [3.4, .6, 0], cam.air);
    if (state === 'menu') { cam.orbit += dt * .05; const b = .5 + .5 * Math.sin(cam.orbit * 3); off = [lerp(-13, -6, b), lerp(2.2, 5, b), lerp(9, 13, 1 - b)]; at = [7, 1.6, -3.5]; if (near > .3) off[2] = Math.max(off[2], 1.55 * H - cam.fz); }
    off = V.mix(off, [-5.4, .43 * H - cam.fy, .40 * H - cam.fz], ss(0, 1, cam.tube)); at = V.mix(at, [9, .36 * H - cam.fy, .34 * H - cam.fz], ss(0, 1, cam.tube) * .75);
    cam.o = V.mix(cam.o, off, k(4.2)); cam.l = V.mix(cam.l, at, k(5));
    const focus = [sim.x, cam.fy, cam.fz], p = V.add(focus, cam.o);
    if (cam.tube < .4) { const g = w.at(p[0], sim.under(p[0], p[2])).y + 1.1; if (p[1] < g) p[1] = g; }
    fx.shake *= Math.exp(-dt * 3.5); const sh = calm ? 0 : fx.shake * .22 + (sim.inTube ? .02 : 0);
    p[1] += Math.sin(time * 31) * sh; p[2] += Math.sin(time * 37 + 1) * sh;
    const f = V.norm(V.sub(V.add(focus, cam.l), p)), roll = calm ? 0 : -who.lean * .035;
    let r = V.norm(V.cross(f, [0, 1, 0])), up = V.cross(r, f); r = spin(r, f, roll); up = spin(up, f, roll);
    const wide = innerWidth / innerHeight < 1 ? 1.25 : 1, sp = clamp((sim.v - 12) / 12, 0, 1);
    cam.fov += ((1.0 + (calm ? 0 : .16 * sp) + .22 * cam.tube) * wide - cam.fov) * k(3);
    fx.rush += ((calm ? 0 : sp * .5 + cam.tube * .25) * (state === 'menu' ? 0 : 1) - fx.rush) * k(4);
    return { pos: p, f, r, u: up, fov: cam.fov };
  }

  // ---------- events -> feel ----------
  const toasts = $('toasts');
  function toast(name, pts, cls) { const e = document.createElement('div'); e.className = 'toast ' + (cls || ''); e.innerHTML = '<b></b><i></i>'; e.firstChild.textContent = name; e.lastChild.textContent = pts ? '+' + pts.toLocaleString('en') : ''; toasts.prepend(e); while (toasts.children.length > 3) toasts.lastChild.remove(); setTimeout(() => e.remove(), 1900); }
  function handle(e) {
    if (state !== 'menu') audio.hit(e);
    const at = [sim.x, sim.y, sim.z];
    switch (e.type) {
      case 'launch': who.off = V.sub(e.from, at); burst(e.from, 50, .8, 16); break;
      case 'land': who.off = V.sub(e.from, at); burst(at, e.clean ? 110 : 60, .6 + e.power * .5, 30); fx.shake = .6 * e.power; break;
      case 'snap': burst(at, 80, .9 + e.power * .4, 26); fx.shake = .25; break;
      case 'ember': for (let i = 0; i < 14; i++) puff(e.pos[0], e.pos[1], e.pos[2], R(-3, 5) + sim.v * .7, R(-1, 5), R(-3, 3), R(.08, .2), 0, R(.3, .8), look.c.lamp, 1.6, 1); break;
      case 'tubeOut': if (e.time > .4) { fx.shake = .3; burst([sim.x - 3, sim.y + 1, sim.z + 2], 90, 1.1, 20); } break;
      case 'fall': burst(at, 130, 1.1, 20); fx.shake = 1; fx.wash = Math.max(fx.wash, .75); break;
      case 'relight': who.off = [0, 0, 0]; fx.wash = 1.15; fx.wet = 1; camera(0, true); if (state === 'ride') toast('Relit', 0, 'lamp'); break;
      case 'trick': if (state === 'ride') toast(e.name, e.pts, e.pts > 900 ? 'big' : ''); break;
      case 'over': if (state === 'ride') finish(); else begin(sel, true); break;
    }
    if (e.type === 'fall' && state === 'ride') toast(e.why, 0, 'bad');
  }

  // ---------- screens ----------
  const setState = s => { state = s; body.dataset.state = s; };
  function begin(i, auto) {
    sel = i; look = LOOKS[i]; sim = new Sim(i); bot = auto ? new Bot(Date.now() & 1023) : null; P.n = 0; rockCell = null; who.scarf = who.lamp = null; who.off = [0, 0, 0]; keys.c = keys.l = keys.r = keys.u = keys.d = false;
    const c = look.c; mist = [0, 1, 2].map(k => c.mid[k] * .60 + c.hor[k] * .16 + c.moonCol[k] * .20);
    gfx.clearWake(); cam.fy = sim.y; cam.fz = sim.z; cam.tube = cam.air = 0; camera(0, true); prev = [sim.x, sim.s];
    document.documentElement.style.setProperty('--ink', look.css[0]); document.documentElement.style.setProperty('--glow', look.css[1]);
  }
  function ride(i) { audio.start(); audio.song(i); begin(i, false); store.set('level', i); fx.wash = 1.1; fx.wet = .8; paused = false; body.classList.remove('paused'); toasts.textContent = ''; setState('ride'); document.activeElement?.blur(); hint(); }
  function menu() { setState('menu'); paused = false; body.classList.remove('paused'); begin(sel, true); fx.wash = 1; paint(); $('l' + sel).focus({ preventScroll: true }); }
  function choose(i, focus) { if (i !== sel) { begin(i, true); fx.wash = .45; store.set('level', i); } paint(); if (focus) $('l' + i).focus({ preventScroll: true }); }
  function pause(p) { if (state !== 'ride' || paused === p) return; paused = p; body.classList.toggle('paused', p); audio.pause(p); if (p) $('resume').focus(); else document.activeElement?.blur(); }
  function setMute(m) { audio.mute(m); store.set('mute', m); $('mute').textContent = m ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', String(!m)); }
  const got = (l, st) => l.marks.map(([k, v]) => st[k] >= v);
  function paint() {
    LEVELS.forEach((l, i) => { const b = $('l' + i), s = store.get('best.' + l.id, 0), m = store.get('marks.' + l.id, [0, 0, 0]); b.setAttribute('aria-current', String(i === sel)); b.querySelector('.best').textContent = s ? s.toLocaleString('en') : ''; b.querySelector('.pips').innerHTML = m.map(q => `<s class="${q ? 'on' : ''}"></s>`).join(''); });
    const l = LEVELS[sel], m = store.get('marks.' + l.id, [0, 0, 0]); $('marks').innerHTML = l.marks.map((q, i) => `<li class="${m[i] ? 'on' : ''}">${q[2]}</li>`).join('');
  }
  function finish() {
    setState('over'); const l = LEVELS[sel], s = Math.round(sim.score), key = 'best.' + l.id, best = store.get(key, 0), g = got(l, sim.stats), had = store.get('marks.' + l.id, [0, 0, 0]), now = g.map((q, i) => q || had[i] ? 1 : 0);
    if (s > best) store.set(key, s); store.set('marks.' + l.id, now);
    $('why').textContent = sim.why; $('final').textContent = s.toLocaleString('en'); $('bestline').textContent = s > best ? 'Your best on ' + l.name : 'Best on ' + l.name + ': ' + best.toLocaleString('en');
    $('sum').innerHTML = [[Math.round(sim.stats.dist) + ' m', 'ridden'], [sim.stats.tube.toFixed(1) + ' s', 'longest tube'], [sim.stats.embers, 'embers'], [sim.stats.airs, 'airs landed']].map(q => `<div><b>${q[0]}</b><span>${q[1]}</span></div>`).join('');
    $('overMarks').innerHTML = l.marks.map((q, i) => `<li class="${now[i] ? 'on' : ''}">${q[2]}${g[i] && !had[i] ? ' <em>new</em>' : ''}</li>`).join(''); setTimeout(() => state === 'over' && $('again').focus(), 350);
  }
  let hintT = 0; const HINTS = matchMedia('(pointer: coarse)').matches
    ? ['Left thumb steers. Left climbs, right drops.', 'Hold right side to crouch, let go at the bottom to spring.', 'Climb fast off the top to fly.']
    : ['← climbs the face, → drops down it.', 'Hold Space going down, let go at the bottom to spring.', 'Hit the top fast to fly. ← → spin, ↑ ↓ tumble.', '↓ stalls. Let the curtain catch up, then hold the wall.'];
  function hint() { hintT = store.get('rides', 0) < 4 ? .01 : 0; store.set('rides', store.get('rides', 0) + 1); $('hint').textContent = ''; }

  // ---------- HUD ----------
  const hud = { score: $('score'), mult: $('mult'), kmh: $('kmh'), glow: $('glowfill'), gauge: $('gauge'), dot: $('dot'), hint: $('hint'), shown: 0 };
  function drawHud(dt) {
    hud.shown += (sim.score - hud.shown) * Math.min(1, dt * 10); if (sim.score < hud.shown - 5) hud.shown = sim.score;
    hud.score.textContent = Math.round(hud.shown).toLocaleString('en'); hud.mult.textContent = sim.mult > 1 ? '×' + sim.mult : ''; hud.mult.style.opacity = sim.chainT > 0 ? .35 + .65 * Math.min(1, sim.chainT / 3) : 0;
    hud.kmh.textContent = Math.round((sim.mode === 'air' ? Math.hypot(sim.vx, sim.vy) : sim.v) * 3.6); hud.glow.style.transform = `scaleY(${sim.glow / 100})`;
    const cost = sim.cost(); hud.gauge.classList.toggle('safe', sim.glow >= cost); hud.gauge.style.setProperty('--need', cost === Infinity ? 2 : cost / 100);
    const u = (sim.x - sim.wave.xb) / sim.wave.L; hud.dot.style.left = clamp((u + 24) / 84, 0, 1) * 100 + '%'; body.classList.toggle('near', u < -12);
    if (hintT > 0) { hintT += dt; const i = (hintT - 1) / 6 | 0; hud.hint.textContent = hintT > 1 && i < HINTS.length ? HINTS[i] : ''; if (i >= HINTS.length) hintT = 0; }
  }

  // ---------- loop ----------
  let last = performance.now(), prev = [0, 0], lastInput = {}, slowT = 0, fastT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = Math.min(.05, (now - last) / 1000); last = now; gfx.resize();
    if (!paused) advance(raw, true);
    if (raw > .0215) { slowT += raw; fastT = 0; } else { fastT += raw; slowT = Math.max(0, slowT - raw * .5); } // trade resolution for frame rate
    if (slowT > 1.2 && gfx.scale > .55) { gfx.scale *= .86; slowT = 0; } else if (fastT > 12 && gfx.scale < 1 && raw < .0125) { gfx.scale = Math.min(1, gfx.scale * 1.1); fastT = 0; }
  }
  function advance(raw, render) {
    slow += (((sim.mode === 'air' && sim.airT > .12 && Math.abs(sim.vy) < 7) ? .72 : 1) - slow) * Math.min(1, raw * 5);
    const dt = raw * slow, n = Math.max(1, Math.ceil(dt * 120)); time += dt;
    lastInput = bot ? null : readInput();
    for (let i = 0; i < n; i++) { const inp = bot ? bot.input(sim) : lastInput; if (bot) lastInput = inp; sim.step(dt / n, inp); if (sim.events.length) for (const e of sim.events.splice(0)) handle(e); }
    spray(dt); moveSpray(dt); layRocks();
    fx.wet *= Math.exp(-raw * .75); fx.wash = Math.max(0, fx.wash - raw * (sim.mode === 'down' ? .25 : 1.5)); fx.fade = Math.min(1, fx.fade + raw * 1.2);
    const u = (sim.x - sim.wave.xb) / sim.wave.L, near = ss(30, -8, u);
    audio.update({ speed: clamp(sim.v / 22, 0, 1), near, tube: sim.inTube ? 1 : 0, air: sim.mode === 'air' ? 1 : 0, carve: Math.abs(sim.turn), level: state === 'ride' ? clamp(.3 + near * .25 + sim.mult / 12 + sel * .1, 0, 1) : .2 });
    if (state === 'ride') drawHud(raw);
    if (render) draw(dt);
  }
  function draw(dt) {
    const rider = pose(dt), c = camera(dt), l = look, k = l.c, m = sim.surf.metres;
    const jump = Math.abs(sim.x - prev[0]) > 8, seg = jump ? [sim.x, sim.s, sim.x, sim.s] : [prev[0], prev[1], sim.x, sim.s]; prev = [sim.x, sim.s]; const on = sim.mode === 'ride' && !jump;
    gfx.draw({
      env: { uTime: time, uMoon: l.moonDir, uMoonCol: k.moonCol, uMoonSize: l.size, uZen: k.zen, uMid: k.mid, uHor: k.hor, uDeep: k.deep, uScat: k.scat, uGlow: k.glow, uLamp: k.lamp, uLampI: (.35 + sim.glow / 100 * 1.1) * (1 + .06 * Math.sin(time * 13) * Math.sin(time * 7.3)) * (sim.mode === 'down' ? .3 : 1) },
      cam: c, wave: sim.wave, rider: sim.mode === 'over' ? null : rider, rocks: buoyInstances(), sprites: fillSprites(),
      ocean: { uRider: [sim.x, sim.mode === 'air' ? -50 : sim.y, sim.z], uLampPos: who.lampPos, uFoamBright: .8 + sim.wave.chop * .25 },
      wake: dt > 0 ? { uDt: dt, uSeg: seg, uMetres: m, uPower: on ? Math.min(1, .62 + Math.abs(sim.turn) * .4) : 0, uGlowP: on ? 1 : 0, uSize: [1024, 256] } : null,
      post: { uWet: fx.wet, uWash: Math.min(1.2, fx.wash), uWashCol: V.mul(mist, state === 'menu' ? .8 : 1.7), uRush: fx.rush, uSat: l.sat, uFade: fx.fade, uShadow: k.shadow },
    });
  }

  // ---------- wire up ----------
  $('levels').innerHTML = LEVELS.map((l, i) => `<li><button id="l${i}" type="button"><span class="nm">${l.name}</span><span class="nt">${l.note}</span><span class="pips"></span><span class="best"></span></button></li>`).join('');
  LEVELS.forEach((l, i) => { const b = $('l' + i); b.onclick = () => ride(i); b.onpointerenter = e => e.pointerType === 'mouse' && choose(i); b.onfocus = () => state === 'menu' && choose(i); });
  $('go').onclick = () => ride(sel); $('again').onclick = () => ride(sel); $('back').onclick = menu; $('resume').onclick = () => pause(false); $('restart').onclick = () => { audio.pause(false); ride(sel); }; $('quit').onclick = () => { audio.pause(false); menu(); };
  $('mute').onclick = () => setMute(!audio.muted); $('pauseBtn').onclick = () => pause(true);
  setMute(store.get('mute', false)); begin(clamp(sel, 0, 2), true); setState('menu'); paint();
  window.TIDELAMP = { get sim() { return sim; }, ride, menu, advance, gfx, fx, cam, who, setBot: b => { bot = b; }, freeze: () => { paused = true; }, Bot };
  requestAnimationFrame(t => { last = t; frame(t); });
})();
