// The loop: input -> sim -> camera, pose, spray -> frame. Plus menus and HUD.
(function () {
  'use strict';
  const { Sim, Bot, LEVELS, Gfx, V, Audio, LX, wrap, ss, lerp, clamp } = window.TL;
  const $ = id => document.getElementById(id), body = document.body;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- look of each swell ----------
  const lin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
  const LOOKS = [
    { zen: '#080d30', mid: '#2b3a80', hor: '#d97f78', moonCol: '#fff0d8', deep: '#051d38', scat: '#1fb39c', glow: '#5dffd0', lamp: '#ffb04a', size: 0.105, moon: [0.86, 0.20, -0.36], sat: 1.06, shadow: '#070b1c', css: ['#ffd9a8', '#5dffd0'] },
    { zen: '#07091f', mid: '#34256b', hor: '#a764b4', moonCol: '#e6e4ff', deep: '#10123c', scat: '#6a4fe0', glow: '#ffb45e', lamp: '#ffa23c', size: 0.085, moon: [0.90, 0.27, -0.20], sat: 1.05, shadow: '#0a0718', css: ['#e6dcff', '#ffb45e'] },
    { zen: '#09040f', mid: '#3a1030', hor: '#c9503a', moonCol: '#ffa070', deep: '#120a22', scat: '#8e2350', glow: '#ff8a5e', lamp: '#ffd27a', size: 0.17, moon: [0.88, 0.23, -0.30], sat: 0.98, shadow: '#10050d', css: ['#ffdccb', '#ffd676'] },
  ].map(l => ({ ...l, moonDir: V.norm(l.moon), c: Object.fromEntries(['zen', 'mid', 'hor', 'moonCol', 'deep', 'scat', 'glow', 'lamp', 'shadow'].map(k => [k, lin(l[k])])) }));

  let gfx; try { gfx = new Gfx($('view')); } catch (e) { $('fail').hidden = false; $('failWhy').textContent = e.message; body.dataset.state = 'fail'; console.error(e); return; }
  const audio = new Audio();
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('tidelamp.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('tidelamp.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

  let state = 'menu', sel = store.get('level', 0), sim, bot, look, time = 0, paused = false, slow = 1;
  const fx = { wet: 0, wash: 0, rush: 0, shake: 0, fade: 0 };

  // ---------- input ----------
  const keys = {}, touch = { stick: null, x: 0, y: 0, hold: null };
  const MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'c', ShiftLeft: 'f', ShiftRight: 'f' };
  function readInput() {
    const i = { steer: (keys.l ? 1 : 0) - (keys.r ? 1 : 0), pitch: (keys.d ? 1 : 0) - (keys.u ? 1 : 0), charge: !!keys.c, stall: !!keys.d, flare: !!keys.f || (!!keys.u && sim.mode !== 'air') };
    if (touch.stick !== null) { i.steer = clamp(-touch.x, -1, 1); i.pitch = clamp(touch.y, -1, 1); i.stall = touch.y > 0.75; i.flare = touch.y < -0.7 && sim.mode !== 'air'; }
    if (touch.hold !== null) i.charge = true;
    for (const p of (navigator.getGamepads ? navigator.getGamepads() : [])) if (p) {
      const dz = v => Math.abs(v) < 0.16 ? 0 : v;
      if (dz(p.axes[0]) || dz(p.axes[1])) { i.steer = -dz(p.axes[0]); i.pitch = dz(p.axes[1]); }
      if (p.buttons[0]?.pressed) i.charge = true; if (p.buttons[1]?.pressed || p.buttons[6]?.pressed) i.stall = true; if (p.buttons[2]?.pressed || p.buttons[7]?.pressed) i.flare = true;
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
    const F = sim.fwd(), v = sim.v * .4;
    for (let i = 0; i < n; i++) { const a = R(0, 6.283), r = Math.sqrt(Math.random()); puff(p[0] + R(-.6, .6), p[1] + .1, p[2] + R(-.6, .6), Math.cos(a) * r * 6 * pw + F[0] * v, R(2, 9) * pw, Math.sin(a) * r * 6 * pw + F[2] * v, R(.15, .5), R(1.2, 2.8), R(.5, 1.3), mist, R(.15, .4)); }
    for (let i = 0; i < glow; i++) puff(p[0], p[1] + .2, p[2], R(-6, 6) + F[0] * v, R(2, 10) * pw, R(-6, 6) + F[2] * v, R(.08, .2), 0, R(.5, 1.4), look.c.glow, R(.8, 1.8), 1);
  }
  function spray(dt) {
    const sea = sim.sea, k0 = sea.rowAt(sim.z), x = sim.x, clear = sim.inTube ? 0 : 1;
    // spindrift torn off every steep crest nearby
    for (let n = due('crest', 520, dt); n--;) {
      const k = k0 + (R(-2.5, 2.5) | 0), px = x + R(-170, 170), l = sea.local(k, px); if (Math.random() > ss(.55, 1.15, l.ph) * (1 - ss(2.3, 2.8, l.ph)) * ss(2.5, 6, l.h)) continue;
      const f = sea.at(k, px, l.ph > 1.4 ? 6.4 : 6), L = l.r.L; puff(px, f.y + .1, f.z, R(-2, 2), R(1.5, 4.5), R(-10, -4), R(.3, .8) * L, R(1.2, 2.8), R(.8, 2), mist, R(.05, .15));
    }
    // where lips land, and the foam they leave
    for (let n = due('hit', 620 * clear + 120, dt); n--;) {
      const k = k0 + (R(-2.5, 2.5) | 0), r = sea.row(k), j = Math.floor((x + R(-200, 200) - r.shift) / LX), p = sea.peak(k, j); if (p[2] < .9 || p[1] < .2 || !p[3]) continue;
      const heap = Math.random() < .3, side = Math.random() < .5 ? -1 : 1, d = heap ? R(0, p[0] - 30 * r.L) : p[0] + R(-42, -3) * r.L; if (d < 0) continue;
      const px = (j + .5) * LX + r.shift + side * d; if (Math.abs(px - x) > 230) continue; const f = sea.at(k, px, heap ? R(4.5, 8) : 14.7), L = f.h / 9; if (f.ph < 1.9) continue;
      if (heap) puff(px, f.y, f.z, R(-2, 2), R(1, 5), R(-3, 5), R(1, 2) * L, R(1.5, 3), R(1, 2.2), mist, R(.06, .18));
      else { puff(px, f.y + .3, f.z + R(-.5, 1.5) * L, R(-2, 2) + side * 2, R(3, 10) * Math.sqrt(L), R(0, 5), R(.6, 1.5) * L, R(1.5, 4), R(.8, 1.8), mist, R(.08, .26)); if (Math.random() < .25) puff(px, f.y + .5, f.z, R(-4, 4), R(4, 11), R(0, 6), R(.06, .16), 0, R(.6, 1.4), look.c.glow, R(.4, 1.1), 1); }
    }
    if (sim.mode === 'ride') {
      const f = sim.surf, q = Math.abs(sim.turn), F = sim.fwd(), N = [0, f.ny, f.nz], O = V.mul(V.cross(F, N), sim.turn > 0 ? 1 : -1), v = sim.v, fast = ss(20, 45, v);
      for (let n = due('rail', v * (1.6 + 3 * fast) + q * v * 13, dt); n--;) {
        const o = R(.2, 1), up = (1.5 + q * 4 + fast * 3) * o, out = q * 7 * o + R(-1.5, 1.5), c = v * R(.15, .5), b = R(-1.2, 0);
        puff(x + F[0] * b, sim.y + F[1] * b + .1, sim.z + F[2] * b, F[0] * c + N[0] * up + O[0] * out, F[1] * c + N[1] * up + O[1] * out + .5, F[2] * c + N[2] * up + O[2] * out, R(.08, .24), R(.6, 1.7), R(.35, .9), mist, R(.12, .40) * (.45 + q * .8 + fast * .3));
      }
      for (let n = due('mote', 14 + q * 50, dt); n--;) puff(x, sim.y + .1, sim.z, F[0] * v * .4 + R(-2, 2), F[1] * v * .4 + R(1, 5), F[2] * v * .4 + R(-2, 2), R(.05, .12), 0, R(.4, 1), look.c.glow, R(.6, 1.5), 1);
    } else if (sim.mode === 'down') for (let n = due('tumble', 130, dt); n--;) puff(x + R(-2, 2), sim.y + R(0, 1), sim.z + R(-2, 2), R(-3, 3), R(2, 7), R(-3, 3), R(.5, 1.2), R(1.5, 3), R(.6, 1.5), mist, R(.15, .35));
    if (sim.flare > .1 && who.lampPos) for (let n = due('flare', 110 * sim.flare, dt); n--;) { const p = who.lampPos; puff(p[0] + R(-.1, .1), p[1] + R(-.1, .1), p[2] + R(-.1, .1), R(-1, 1), R(.5, 3), R(-1, 1), R(.08, .26), .1, R(.3, .9), look.c.lamp, R(1, 2.2), 1); }
    if (sim.inTube) for (let n = due('drip', 60, dt); n--;) { const px = x + R(-16, 16), f = sea.at(sim.k, px, R(8.6, 10)); if (f.ph < 1.5) continue; puff(px, f.y, f.z, R(-3, 3), R(-2, 0), R(-1, 1), R(.03, .08), .1, R(.4, .9), Math.random() < .5 ? look.c.glow : mist, R(.4, .9), 1); }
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
    for (const s of sim.stacks) {
      const p = sim.lampPos(s), far = Math.hypot(p[0] - sim.x, p[2] - sim.z); if (far > 1500) continue; const big = 1 + far / 260;
      if (s.lit) { put(p[0], p[1], p[2], 6 * big, look.c.lamp, 1.5 + .25 * Math.sin(time * 9 + s.x) * Math.sin(time * 5.3), 1, 0); put(p[0], p[1], p[2], 1.4 * big, [1, .86, .6], 3, 1, 0); }
      else put(p[0], p[1], p[2], 2.4 * big, look.c.glow, .35 + .5 * Math.pow(.5 + .5 * Math.sin(time * 2.2 + s.x), 3), 1, 0);
    }
    for (const e of sim.embers) { const far = Math.hypot(e.x - sim.x, e.k * 2 * sim.sea.B - sim.z), a = ss(330, 230, far); if (a < .01) continue; const p = sim.emberPos(e); put(p[0], p[1], p[2], 1.7, look.c.lamp, a * (.85 + .15 * Math.sin(time * 5 + e.seed)), 2, e.seed); }
    const d = P.d;
    for (let i = 0; i < P.n; i++) { const o = i * 16, k = d[o + 8] / d[o + 9]; put(d[o], d[o + 1], d[o + 2], d[o + 6], [d[o + 10], d[o + 11], d[o + 12]], d[o + 13] * Math.min(1, k * 8) * (1 - k) * (d[o + 14] ? 1.6 : 1.3), d[o + 14], d[o + 15]); }
    return n;
  }

  // ---------- basalt ----------
  function layRocks() {
    const d = gfx.rData; let n = 0;
    for (const s of sim.stacks) { const z = s.zw - sim.drift; for (const c of s.cols) { if (n >= 1500) return n; const o = n++ * 8; d[o] = s.x + c[0]; d[o + 1] = -4; d[o + 2] = z + c[1]; d[o + 3] = c[2]; d[o + 4] = c[3] + 4; d[o + 5] = s.lit ? 1 : 0; d[o + 6] = d[o + 7] = 0; } }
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
      up = [0, f.ny, f.nz]; fw = sim.fwd(); if (sim.stance) fw = V.mul(fw, -1);
      up = spin(up, V.norm(fw), (sim.stance ? 1 : -1) * who.lean * .55); rt = V.norm(V.cross(fw, up)); up = V.cross(rt, fw);
    } else {
      const p = sim.mode === 'air' ? clamp(Math.atan2(sim.vy, Math.hypot(sim.vx, sim.vz)) * .5, -.6, .7) : 0, y = sim.yaw + (sim.stance ? Math.PI : 0), hx = Math.cos(sim.a), hz = Math.sin(sim.a), cp = Math.cos(p), sp = Math.sin(p);
      fw = [hx * cp, sp, hz * cp]; up = [-hx * sp, cp, -hz * sp]; rt = V.cross(fw, up);
      fw = spin(fw, up, y); rt = spin(rt, up, y); const a = sim.flip * (sim.stance ? -1 : 1); fw = spin(fw, rt, a); up = spin(up, rt, a);
    }
    who.q = Q.nlerp(who.q, Q.fromBasis(fw, up, rt), 1 - Math.exp(-dt * (sim.mode === 'ride' ? 15 : 26)));
    const k = 1 - Math.exp(-dt * 9), air = sim.mode === 'air', tube = sim.inTube;
    who.lean += (sim.turn * (sim.mode === 'ride' ? 1 : 0) - who.lean) * k;
    who.crouch += ((sim.charge > 0 ? .55 + .45 * sim.charge : tube ? .85 : air ? (keys.c ? 1 : .55) : .22 + .35 * Math.abs(sim.turn) + .3 * ss(28, 48, sim.v)) - who.crouch) * k * (sim.popT > 0 ? 2 : 1);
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
    const hf = V.mix(V.mix([ch[0] + .50, ch[1] - .16 + .22 * a + le * .06, ch[2] - .16 - .20 * a], [ch[0] + .36, ch[1] + .10, ch[2] + .56 * ((Math.cos(sim.a) > 0) === !sim.stance ? -1 : 1)], rc), [.34, .08, -.27], g);
    const hb = V.mix([ch[0] - .50, ch[1] - .05 + .28 * a - le * .06, ch[2] + .16 + .22 * a], [ch[0] - .42, ch[1] - .20, ch[2] + .22], rc);
    J[7] = [ch[0] + .12, ch[1] + .07, ch[2] - .05]; J[9] = hf; J[8] = V.add(V.mix(J[7], hf, .5), [0, -.09, .02]);
    J[10] = [ch[0] - .12, ch[1] + .07, ch[2] + .06]; J[12] = hb; J[11] = V.add(V.mix(J[10], hb, .5), [0, -.09, .03]);

    const W = p => V.add(who.pos, V.mul(Q.rot(who.q, p), SC)), qi = [-who.q[0], -who.q[1], -who.q[2], who.q[3]], Lc = p => V.mul(Q.rot(qi, V.sub(p, who.pos)), 1 / SC);
    const vel = sim.mode === 'air' ? [sim.vx, sim.vy, sim.vz] : V.mul(sim.fwd(), sim.v);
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

  // ---------- camera: a chase that can look any way the rider does ----------
  const cam = { o: [0, 4, 10], l: [0, 0, -6], n: [0, 1, 0], fix: [0, 0, 0], yaw: -1.2, fy: 0, tube: 0, air: 0, fov: 1.05, orbit: 0, now: null };
  // Push a point out of the water, unless it is in the air under a lip.
  function dry(p) {
    const sea = sim.sea, u = sea.under(p[0], p[2]), top = u.y + 1.2; if (p[1] >= top) return p;
    const l = sea.local(u.k, p[0]), zl = p[2] - l.r.z, o = [0, 0, 0, 0]; let zf = -1e9;
    for (let s = 15.2; s > 9.6; s -= .3) { sea.pt(l, s, o); if (o[1] > p[1] - .7) { zf = o[0]; break; } }
    if (l.ph > 1.25 && l.ph < 2.45 && zl > zf + 1) return p;
    const dz = zf + 1.4 - zl; return zl > -1 && dz > 0 && dz < (top - p[1]) * 1.3 && l.ph < 2.45 ? [p[0], p[1], p[2] + dz] : [p[0], top, p[2]];
  }
  function camera(dt, snap) {
    const f = sim.surf, k = r => snap ? 1 : 1 - Math.exp(-dt * r), air = sim.mode === 'air', spd = sim.speed(), Y = [0, 1, 0];
    const wasIn = cam.tube > .5; cam.tube += ((sim.inTube ? 1 : 0) - cam.tube) * k(3.6); if (wasIn !== cam.tube > .5 && !snap) { fx.wet = 1; fx.wash = Math.max(fx.wash, .5); }
    cam.air += ((air ? 1 : 0) - cam.air) * k(3); cam.yaw += wrap(sim.a - cam.yaw) * k(air ? 2.4 : 4.4); cam.fy += (sim.y - cam.fy) * k(air ? 9 : 11);
    let yaw = cam.yaw; if (state === 'menu') { cam.orbit += dt * .16; yaw += .75 * Math.sin(cam.orbit); }
    cam.n = V.norm(V.mix(cam.n, air ? Y : [0, Math.max(f.ny, .15), f.nz], k(3.5)));
    const D = [Math.cos(yaw), 0, Math.sin(yaw)], F = air ? V.norm([sim.vx, sim.vy * .6, sim.vz]) : sim.fwd(), far = 7.6 + 3.2 * ss(26, 50, spd) + 2.6 * cam.air + (state === 'menu' ? 3 : 0);
    let off = V.add(V.mul(D, -far), V.add(V.mul(cam.n, 2.7), [0, 1.5 - .5 * cam.air, 0])), at = V.add(V.mul(D, 5), V.add(V.mul(F, 3.5), [0, .9, 0]));
    if (cam.tube > .002) { // inside, just behind, looking out at the light
      const s = Math.cos(sim.a) > 0 ? 1 : -1, t = ss(0, 1, cam.tube), z0 = f.zc - sim.z; off = V.mix(off, [-5.4 * s, .43 * f.h - cam.fy, z0 + .40 * f.h], t); at = V.mix(at, [9 * s, .36 * f.h - cam.fy, z0 + .34 * f.h], t);
    }
    cam.o = V.mix(cam.o, off, k(5.5)); cam.l = V.mix(cam.l, at, k(6));
    const focus = [sim.x, cam.fy, sim.z]; let p = V.add(focus, cam.o);
    if (cam.tube < .5) { cam.fix = V.mix(cam.fix, V.sub(dry(p), p), k(12)); p = V.add(p, cam.fix); p = V.mix(p, dry(p), .7); } else cam.fix = V.mul(cam.fix, 1 - k(8));
    fx.shake *= Math.exp(-dt * 4); const sh = calm ? 0 : fx.shake * .2 + (sim.inTube ? .02 : 0) + .012 * ss(36, 52, spd);
    p[1] += Math.sin(time * 31) * sh; p[0] += Math.sin(time * 37 + 1) * sh;
    const d = V.norm(V.sub(V.add(focus, cam.l), p)), roll = calm ? 0 : -who.lean * .06;
    let r = V.norm(V.cross(d, Y)), up = V.cross(r, d); r = spin(r, d, roll); up = spin(up, d, roll);
    const wide = innerWidth / innerHeight < 1 ? 1.25 : 1, q = ss(24, 50, spd);
    cam.fov += ((1.02 + (calm ? 0 : .26 * q) + .22 * cam.tube) * wide - cam.fov) * k(3.5);
    fx.rush += ((calm || state === 'menu' ? 0 : q * .75 + sim.flare * .3 + cam.tube * .2) - fx.rush) * k(4);
    return cam.now = { pos: p, f: d, r, u: up, fov: cam.fov };
  }

  // ---------- events -> feel ----------
  const toasts = $('toasts');
  function toast(name, pts, cls) { const e = document.createElement('div'); e.className = 'toast ' + (cls || ''); e.innerHTML = '<b></b><i></i>'; e.firstChild.textContent = name; e.lastChild.textContent = pts ? '+' + pts.toLocaleString('en') : ''; toasts.prepend(e); while (toasts.children.length > 3) toasts.lastChild.remove(); setTimeout(() => e.remove(), 1900); }
  function handle(e) {
    if (state === 'ride') audio.hit(e);
    const at = [sim.x, sim.y, sim.z];
    switch (e.type) {
      case 'launch': who.off = V.sub(e.from, at); burst(e.from, 16 + 40 * e.power, .5 + e.power * .4, 6 + 14 * e.power); break;
      case 'land': who.off = V.sub(e.from, at); burst(at, e.small ? 24 : 110, .5 + e.power * .6, e.small ? 6 : 30); fx.shake = Math.max(fx.shake, e.small ? .1 : .55 * e.power); break;
      case 'shift': who.off = V.sub(e.from, at); break;
      case 'snap': burst(at, 80, .9 + e.power * .4, 26); fx.shake = .2; break;
      case 'ember': for (let i = 0; i < 12; i++) puff(e.pos[0], e.pos[1], e.pos[2], R(-3, 3) + sim.fwd()[0] * sim.v * .6, R(-1, 5), R(-3, 3) + sim.fwd()[2] * sim.v * .6, R(.08, .2), 0, R(.3, .8), look.c.lamp, 1.6, 1); break;
      case 'tubeOut': if (e.time > .5) { fx.shake = .3; burst(at, 90, 1.1, 20); } break;
      case 'spat': burst(at, 120, 1.2, 20); fx.shake = .6; fx.wash = Math.max(fx.wash, .5); if (state === 'ride') toast('Spat out', 0); break;
      case 'lit': for (let i = 0; i < 90; i++) puff(e.pos[0], e.pos[1], e.pos[2], R(-12, 12), R(-3, 16), R(-12, 12), R(.2, .6), 0, R(.7, 2), look.c.lamp, R(1.5, 3), 1); break;
      case 'bump': burst(at, 60, .8, 6); fx.shake = .6; break;
      case 'fall': burst(at, 130, 1.1, 20); fx.shake = .8; fx.wash = Math.max(fx.wash, .6); if (state === 'ride') toast(e.why, 0, 'bad'); break;
      case 'up': who.off = [0, 0, 0]; fx.wet = Math.max(fx.wet, .7); break;
      case 'trick': if (state === 'ride') toast(e.name, e.pts, e.name === 'Stack lit' ? 'lamp big' : e.pts > 1200 ? 'big' : ''); break;
    }
  }

  // ---------- screens ----------
  const setState = s => { state = s; body.dataset.state = s; };
  function begin(i, auto) {
    sel = i; look = LOOKS[i]; sim = new Sim(i); bot = auto ? new Bot(Date.now() & 1023) : null; P.n = 0; who.scarf = who.lamp = null; who.off = [0, 0, 0]; for (const k in keys) keys[k] = false;
    const c = look.c; mist = [0, 1, 2].map(k => c.mid[k] * .60 + c.hor[k] * .16 + c.moonCol[k] * .20);
    gfx.clearWake(); cam.fy = sim.y; cam.yaw = sim.a; cam.tube = cam.air = 0; cam.fix = [0, 0, 0]; fresh = true; camera(0, true);
    document.documentElement.style.setProperty('--ink', look.css[0]); document.documentElement.style.setProperty('--glow', look.css[1]);
  }
  function ride(i) { bank(); audio.start(); audio.song(i); begin(i, false); store.set('level', i); before = marksOf(LEVELS[i]); bestBefore = store.get('sea.best.' + LEVELS[i].id, 0); fx.wash = 1.1; fx.wet = .8; paused = false; body.classList.remove('paused'); toasts.textContent = ''; setState('ride'); document.activeElement?.blur(); hint(); }
  function menu() { bank(); setState('menu'); paused = false; body.classList.remove('paused'); begin(sel, true); fx.wash = 1; paint(); $('l' + sel).focus({ preventScroll: true }); }
  function choose(i, focus) { if (i !== sel) { begin(i, true); fx.wash = .45; store.set('level', i); } paint(); if (focus) $('l' + i).focus({ preventScroll: true }); }
  function pause(p) { if (state !== 'ride' || paused === p) return; paused = p; body.classList.toggle('paused', p); audio.pause(p); if (p) $('resume').focus(); else document.activeElement?.blur(); }
  function setMute(m) { audio.mute(m); store.set('mute', m); $('mute').textContent = m ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', String(!m)); }
  const got = (l, st) => l.marks.map(([k, v]) => st[k] >= v);
  function paint() {
    LEVELS.forEach((l, i) => { const b = $('l' + i), s = store.get('sea.best.' + l.id, 0), m = marksOf(l); b.setAttribute('aria-current', String(i === sel)); b.querySelector('.best').textContent = s ? s.toLocaleString('en') : ''; b.querySelector('.pips').innerHTML = m.map(q => `<s class="${q ? 'on' : ''}"></s>`).join(''); });
    const l = LEVELS[sel], m = marksOf(l); $('marks').innerHTML = l.marks.map((q, i) => `<li class="${m[i] ? 'on' : ''}">${q[2]}</li>`).join('');
  }
  const marksOf = l => store.get('sea.marks.' + l.id, [0, 0, 0]);
  let before = [0, 0, 0], bestBefore = 0;
  // Keep what was earned, whichever way the ride is left.
  function bank() { if (!sim || bot || (state !== 'ride' && state !== 'over')) return; const l = sim.level, s = Math.round(sim.score); if (s > store.get('sea.best.' + l.id, 0)) store.set('sea.best.' + l.id, s); }
  function checkMarks() { const l = sim.level, had = marksOf(l), g = got(l, sim.stats); if (!g.some((q, i) => q && !had[i])) return; g.forEach((q, i) => { if (q && !had[i]) { had[i] = 1; toast(l.marks[i][2], 0, 'goal'); } }); store.set('sea.marks.' + l.id, had); audio.hit({ type: 'goal' }); }
  function finish() {
    bank(); paused = false; body.classList.remove('paused'); audio.pause(false); setState('over'); const l = LEVELS[sel], s = Math.round(sim.score), now = marksOf(l), t = sim.stats;
    $('why').textContent = l.name; $('final').textContent = s.toLocaleString('en'); $('bestline').textContent = s > bestBefore ? 'Your best here' : 'Best here: ' + bestBefore.toLocaleString('en');
    $('sum').innerHTML = [[t.waves, 'waves crossed'], [t.lit, 'stacks lit'], [(t.dist / 1000).toFixed(1) + ' km', 'ridden'], [Math.round(t.kmh) + ' km/h', 'top speed'], [t.tube.toFixed(1) + ' s', 'longest tube']].map(q => `<div><b>${q[0]}</b><span>${q[1]}</span></div>`).join('');
    $('overMarks').innerHTML = l.marks.map((q, i) => `<li class="${now[i] ? 'on' : ''}">${q[2]}${now[i] && !before[i] ? ' <em>new</em>' : ''}</li>`).join(''); bot = new Bot(5); $('again').focus();
  }
  let hintT = 0; const HINTS = matchMedia('(pointer: coarse)').matches
    ? ['Left thumb steers. Ride up a face to fly off the top.', 'Hold the right side to crouch, let go at the lip to jump higher.', 'Push up to burn your lamp for speed.', 'Follow the marker. Ride close to a dark stack to light it.']
    : ['← → steer. Ride up a face to fly off the top.', 'Hold Space to crouch, let go at the lip to jump higher.', '← → spin and ↑ ↓ tumble in the air. Level out before you land.', 'Hold ↑ on the water to burn your lamp for speed.', 'Follow the marker. Ride close to a dark stack to light it.', '↓ slows you down. Do it beside a breaking wave to get inside.'];
  function hint() { hintT = store.get('rides', 0) < 4 ? .01 : 0; store.set('rides', store.get('rides', 0) + 1); $('hint').textContent = ''; }

  // ---------- HUD ----------
  const hud = { score: $('score'), mult: $('mult'), kmh: $('kmh'), glow: $('glowfill'), gauge: $('gauge'), hint: $('hint'), seek: $('seek'), seekD: $('seekD'), lit: $('litN'), shown: 0, markT: 0 };
  function drawHud(dt) {
    hud.shown += (sim.score - hud.shown) * Math.min(1, dt * 10); if (sim.score < hud.shown - 5) hud.shown = sim.score;
    hud.score.textContent = Math.round(hud.shown).toLocaleString('en'); hud.mult.textContent = sim.mult > 1 ? '×' + sim.mult : ''; hud.mult.style.opacity = sim.chainT > 0 ? .35 + .65 * Math.min(1, sim.chainT / 3) : 0;
    hud.kmh.textContent = Math.round(sim.speed() * 3.6); hud.glow.style.transform = `scaleY(${sim.glow / 100})`; hud.gauge.classList.toggle('hot', sim.flare > .3); hud.lit.textContent = sim.stats.lit;
    const t = sim.nearestDark(), c = cam.now; // point at the nearest unlit stack, on screen or off it
    if (t && c) {
      const p = V.sub(sim.lampPos(t.s), c.pos), z = V.dot(p, c.f), k = 1 / Math.tan(c.fov / 2), asp = innerWidth / innerHeight; let x = V.dot(p, c.r) * k / asp, y = V.dot(p, c.u) * k + z * .05;
      if (z > 1) { x /= z; y /= z; } else { const m = Math.max(Math.abs(x), 1e-3); x = x / m * 2; y = 0; }
      hud.seek.style.transform = `translate(${(clamp(x, -.9, .9) * .5 + .5) * innerWidth}px,${(.5 - clamp(y, -.6, x < -.25 ? .3 : .72) * .5) * innerHeight}px)`; hud.seekD.textContent = Math.round(t.d / 10) * 10 + ' m'; hud.seek.style.opacity = t.d < 40 ? 0 : 1;
    } else hud.seek.style.opacity = 0;
    if ((hud.markT += dt) > .5) { hud.markT = 0; checkMarks(); }
    if (hintT > 0) { hintT += dt; const i = (hintT - 1) / 6 | 0; hud.hint.textContent = hintT > 1 && i < HINTS.length ? HINTS[i] : ''; if (i >= HINTS.length) hintT = 0; }
  }

  // ---------- loop ----------
  let last = performance.now(), prev = [0, 0], fresh = true, lastInput = {}, slowT = 0, fastT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = Math.min(.05, (now - last) / 1000); last = now; gfx.resize();
    if (!paused) advance(raw, true);
    if (raw > .0215) { slowT += raw; fastT = 0; } else { fastT += raw; slowT = Math.max(0, slowT - raw * .5); } // trade resolution for frame rate
    if (slowT > 1.2 && gfx.scale > .55) { gfx.scale *= .86; slowT = 0; } else if (fastT > 12 && gfx.scale < 1 && raw < .0125) { gfx.scale = Math.min(1, gfx.scale * 1.1); fastT = 0; }
  }
  function advance(raw, render) {
    slow += (((sim.mode === 'air' && sim.airT > .5 && Math.abs(sim.vy) < 6) ? .78 : 1) - slow) * Math.min(1, raw * 5);
    const dt = raw * slow, n = Math.max(1, Math.ceil(dt * 120)); time += dt;
    lastInput = bot ? null : readInput();
    for (let i = 0; i < n; i++) { const inp = bot ? bot.input(sim) : lastInput; if (bot) lastInput = inp; sim.step(dt / n, inp); if (sim.events.length) for (const e of sim.events.splice(0)) handle(e); }
    spray(dt); moveSpray(dt);
    fx.wet *= Math.exp(-raw * .75); fx.wash = Math.max(0, fx.wash - raw * (sim.mode === 'down' ? .25 : 1.5)); fx.fade = Math.min(1, fx.fade + raw * 1.2);
    const near = sim.surf.peel ? ss(45, -5, sim.surf.w) * (.35 + .65 * ss(2, 8, sim.surf.h)) : 0, spd = clamp(sim.speed() / 48, 0, 1);
    audio.update({ speed: spd, near, tube: sim.inTube ? 1 : 0, air: sim.mode === 'air' ? 1 : 0, carve: Math.abs(sim.turn), level: state === 'ride' ? clamp(.2 + spd * .4 + near * .15 + sim.mult / 16 + sel * .08, 0, 1) : .2 });
    if (state === 'ride') drawHud(raw);
    if (render) draw(dt);
  }
  function draw(dt) {
    const rider = pose(dt), c = camera(dt), l = look, k = l.c, here = [sim.x, sim.surf.m - sim.drift];
    const jump = fresh || Math.hypot(here[0] - prev[0], here[1] - prev[1]) > 5, on = sim.mode === 'ride' && !jump, seg = jump ? [...here, ...here] : [...prev, ...here]; prev = here; fresh = sim.mode !== 'ride';
    gfx.draw({
      env: { uTime: time, uMoon: l.moonDir, uMoonCol: k.moonCol, uMoonSize: l.size, uZen: k.zen, uMid: k.mid, uHor: k.hor, uDeep: k.deep, uScat: k.scat, uGlow: k.glow, uLamp: k.lamp, uLampI: (.35 + sim.glow / 100 * .9 + sim.flare * .7) * (1 + .06 * Math.sin(time * 13) * Math.sin(time * 7.3)) * (sim.mode === 'down' ? .3 : 1) },
      cam: c, sea: sim.sea, rider, rocks: layRocks(), sprites: fillSprites(),
      ocean: { uRider: [sim.x, sim.mode === 'air' ? -50 : sim.y, sim.z], uLampPos: who.lampPos, uFoamBright: .8 + sim.sea.chop * .25, uDrift: sim.drift, uWakeC: here, uFlare: sim.flare },
      wake: dt > 0 ? { uDt: dt, uSeg: seg, uPower: on ? Math.min(1, .55 + Math.abs(sim.turn) * .4) : 0, uGlowP: on ? 1 : 0 } : null,
      post: { uWet: fx.wet, uWash: Math.min(1.2, fx.wash), uWashCol: V.mul(mist, state === 'menu' ? .8 : 1.7), uRush: fx.rush, uSat: l.sat, uFade: fx.fade, uShadow: k.shadow },
    });
  }

  // ---------- wire up ----------
  $('levels').innerHTML = LEVELS.map((l, i) => `<li><button id="l${i}" type="button"><span class="nm">${l.name}</span><span class="nt">${l.note}</span><span class="pips"></span><span class="best"></span></button></li>`).join('');
  LEVELS.forEach((l, i) => { const b = $('l' + i); b.onclick = () => ride(i); b.onpointerenter = e => e.pointerType === 'mouse' && choose(i); b.onfocus = () => state === 'menu' && choose(i); });
  $('go').onclick = () => ride(sel); $('again').onclick = () => ride(sel); $('back').onclick = menu; $('resume').onclick = () => pause(false); $('restart').onclick = () => { audio.pause(false); ride(sel); }; $('quit').onclick = () => { audio.pause(false); menu(); };
  $('end').onclick = finish; $('mute').onclick = () => setMute(!audio.muted); $('pauseBtn').onclick = () => pause(true);
  setMute(store.get('mute', false)); begin(clamp(sel, 0, 2), true); setState('menu'); paint();
  addEventListener('pagehide', bank);
  window.TIDELAMP = { get sim() { return sim; }, ride, menu, advance, gfx, fx, cam, who, setBot: b => { bot = b; }, freeze: () => { paused = true; }, Bot };
  requestAnimationFrame(t => { last = t; frame(t); });
})();
