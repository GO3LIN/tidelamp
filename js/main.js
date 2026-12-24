// The loop: input -> sim -> camera, pose, spray -> frame. Plus menus and HUD.
(function () {
  'use strict';
  const { Sim, Bot, LEVELS, Gfx, V, Audio, LX, wrap, ss, lerp, clamp, seaAt, SPAN, Room, Match, KINDS, COLORS, drawMap, cleanName, someName, newCode, okCode, SHELF, FLAMES, shelfAt, wearable, packWear, unpackWear } = window.TL;
  const SEAS = LEVELS.filter(l => !l.room), STORM = LEVELS.findIndex(l => l.room);
  const $ = id => document.getElementById(id), body = document.body;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- look of each swell ----------
  const lin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
  const LOOKS = [
    { zen: '#080d30', mid: '#2b3a80', hor: '#d97f78', moonCol: '#fff0d8', deep: '#051d38', scat: '#1fb39c', glow: '#5dffd0', lamp: '#ffb04a', size: 0.105, moon: [0.86, 0.20, -0.36], sat: 1.06, shadow: '#070b1c', css: ['#ffd9a8', '#5dffd0'] },
    { zen: '#07091f', mid: '#34256b', hor: '#a764b4', moonCol: '#e6e4ff', deep: '#12174a', scat: '#7a62f2', glow: '#ffb45e', lamp: '#ffa23c', size: 0.085, moon: [0.90, 0.27, -0.20], sat: 1.05, shadow: '#0a0718', css: ['#e6dcff', '#ffb45e'] },
    { zen: '#09040f', mid: '#3a1030', hor: '#c9503a', moonCol: '#ffa070', deep: '#1a0b26', scat: '#b02c5c', glow: '#ff8a5e', lamp: '#ffd27a', size: 0.17, moon: [0.88, 0.23, -0.30], sat: 0.98, shadow: '#10050d', css: ['#ffdccb', '#ffd676'] },
    // broad daylight: the moon is the sun here, and nothing glows but the lamp
    { day: 1, zen: '#0f5c9e', mid: '#55a5d9', hor: '#cce4ee', moonCol: '#fffaf0', deep: '#04395e', scat: '#22b3b8', glow: '#000000', lamp: '#ffb04a', size: 0.022, moon: [0.50, 0.60, -0.62], sat: 1.04, shadow: '#03101a', css: ['#ffffff', '#ffe04d'], shade: .75 },
    // the storm: daylight with the lid on. Cold greys and bottle green, so that lamps and riders carry the colour
    { day: 1, storm: 1, zen: '#26323c', mid: '#50616b', hor: '#a3b3b5', moonCol: '#aebfc2', deep: '#0a2a33', scat: '#2f8f82', glow: '#000000', lamp: '#ffb04a', size: 0.022, moon: [0.62, 0.42, -0.60], sat: 1.0, shadow: '#040d12', css: ['#ffffff', '#ffe04d'], shade: .9 },
  ].map((l, i) => {
    const c = Object.fromEntries(['zen', 'mid', 'hor', 'moonCol', 'deep', 'scat', 'glow', 'lamp', 'shadow'].map(k => [k, lin(l[k])])), day = l.day || 0, storm = l.storm || 0, mix3 = f => [0, 1, 2].map(f);
    const mist = mix3(k => day ? c.hor[k] * .74 + c.scat[k] * .16 : c.mid[k] * .52 + c.hor[k] * .15 + c.moonCol[k] * .24), white = storm ? [.62, .73, .77] : day ? [.84, .97, 1.02] : mix3(k => c.mid[k] * .35 + c.hor[k] * .15 + c.moonCol[k] * .62);
    return { i, name: LEVELS[i].name, css: l.css, lamp: l.lamp, shade: l.shade || 1, day, storm, veil: 0, size: l.size, sat: l.sat, moonDir: V.norm(l.moon), c, mist, white, gleam: day ? white : c.glow,
      lampI: storm ? .55 : day ? .2 : 1, rough: day && !storm ? .50 : .75, knee: day ? [1.3, 4] : [.55, 1.5], bloomK: day ? .22 : .58, rayK: day ? .10 : .42, vig: day ? .35 : .80, loud: storm ? .2 : day ? 0 : i * .08 };
  });
  // Somewhere between two seas: every number of one on its way to the other.
  const between = (a, b, m) => typeof a === 'number' ? a + (b - a) * m : Array.isArray(a) ? typeof a[0] === 'number' ? a.map((v, i) => v + (b[i] - v) * m) : m < .5 ? a : b : typeof a === 'object' ? Object.fromEntries(Object.keys(a).map(k => [k, between(a[k], b[k], m)])) : m < .5 ? a : b;

  let gfx; try { gfx = new Gfx($('view')); } catch (e) { $('fail').hidden = false; $('failWhy').textContent = e.message; body.dataset.state = 'fail'; console.error(e); return; }
  const audio = new Audio();
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('tidelamp.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('tidelamp.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

  let state = 'menu', sel = clamp(store.get('level', 0) | 0, 0, SEAS.length - 1), sim, bot, look, time = 0, paused = false, slow = 1;
  const fx = { wet: 0, wash: 0, rush: 0, shake: 0, fade: 0, flash: 0, bolt: 6, boom: 0 };

  // ---------- what we wear ----------
  let mine = wearable(store.get('wear', null)), lastSkin = 0; // the last one that was ready: it stays on until the next is
  const FIRES = FLAMES.map((f, i) => { const c = lin(f.color), l = c[0] * .3 + c[1] * .59 + c[2] * .11; return i ? c.map(v => v * Math.sqrt(.6 / l)) : null; }); // the first burns in the colour the sea gives it
  const fire = w => FIRES[shelfAt('flame', w.flame)] || look.c.lamp;
  const clothe = (u, w) => { u.skin = shelfAt('rider', w.rider); u.uBoard = shelfAt('board', w.board); u.uFlame = fire(w); return u; };

  // ---------- input ----------
  const keys = {}, touch = { stick: null, x: 0, y: 0, hold: null };
  const MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'c', ShiftLeft: 'f', ShiftRight: 'f' };
  const STILL = { steer: 0, pitch: 0, charge: false, stall: false, flare: false };
  function readInput() {
    if (paused) return STILL; // in a room the sea does not wait for a menu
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
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') { if (e.code === 'Escape') e.target.blur(); return; }
    if (e.code === 'KeyN' && !e.repeat) return setMute(!audio.muted);
    if (e.code === 'KeyF' && !e.repeat) return fullscreen();
    if (state === 'ride') {
      if (MAP[e.code]) { keys[MAP[e.code]] = true; e.preventDefault(); }
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') pause(!paused);
      if (e.code === 'KeyM') bigMap(!mapBig);
      if (e.code === 'KeyR' && !paused && !net.match) ride(sel);
    } else if (state === 'menu') {
      const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.code];
      if (d) { e.preventDefault(); choose((sel + d + SEAS.length) % SEAS.length, true); }
    } else if (state === 'over') { if (e.code === 'KeyR' && !net.match) ride(sel); if (e.code === 'Escape' && !(net.match && performance.now() - net.endAt < 1200)) menu(); } else if ((state === 'together' || state === 'lobby') && e.code === 'Escape') menu();
  });
  addEventListener('keyup', e => { if (MAP[e.code]) keys[MAP[e.code]] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (state === 'ride' && !net.match) pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'ride' && !net.match) pause(true); });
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
  const R = (a, b) => a + Math.random() * (b - a), MIST = 0, MOTE = 1, EMBER = 2, DROP = 3, FLECK = 4, SPARK = 5, RISE = 6;
  let mist = [1, 1, 1], white = [1, 1, 1], gleam = white, density = 1, dressed = -1; // gleam: the drops that glow, where the sea does
  const puff = (x, y, z, vx, vy, vz, size, grow, life, c, a, type) => gfx.emit(x, y, z, time, vx, vy, vz, life, size, grow, type || 0, c, a);
  const owed = {}; const due = (k, rate, dt) => { owed[k] = (owed[k] || 0) + rate * dt * density; const n = owed[k] | 0; owed[k] -= n; return n; };
  const rings = [0, 1, 2, 3].map(() => ({ x: 0, m: 0, t: -1, p: 0 })); let ringAt = 0;
  const ripple = p => { const q = rings[ringAt = (ringAt + 1) % 4]; q.x = sim.x; q.m = sim.surf.m - sim.drift; q.t = 0; q.p = p; };
  // A splash: a crown of droplets thrown outwards, flecks of foam, a body of mist and sparks of living light.
  function burst(p, n, pw, glow) {
    const F = sim.fwd(), v = sim.v * .4; n = n * density | 0;
    for (let i = 0; i < n * 2.2; i++) { const a = R(0, 6.283), r = R(.5, 1), up = R(3, 11) * pw; puff(p[0] + Math.cos(a) * .5, p[1] + .1, p[2] + Math.sin(a) * .5, Math.cos(a) * r * 8 * pw + F[0] * v, up, Math.sin(a) * r * 8 * pw + F[2] * v, R(.018, .055), 0, R(.5, 1.5), white, R(.5, 1), DROP); }
    for (let i = 0; i < n * .8; i++) { const a = R(0, 6.283), r = Math.sqrt(Math.random()); puff(p[0], p[1] + .1, p[2], Math.cos(a) * r * 7 * pw + F[0] * v, R(2, 8) * pw, Math.sin(a) * r * 7 * pw + F[2] * v, R(.04, .13), 0, R(.5, 1.2), white, R(.5, .95), FLECK); }
    for (let i = 0; i < n * .8; i++) { const a = R(0, 6.283), r = Math.sqrt(Math.random()); puff(p[0] + R(-.6, .6), p[1] + .1, p[2] + R(-.6, .6), Math.cos(a) * r * 6 * pw + F[0] * v, R(1.5, 7) * pw, Math.sin(a) * r * 6 * pw + F[2] * v, R(.2, .55), R(1.4, 3), R(.6, 1.5), mist, R(.14, .36)); }
    for (let i = 0; i < glow * density; i++) puff(p[0], p[1] + .2, p[2], R(-6, 6) + F[0] * v, R(2, 10) * pw, R(-6, 6) + F[2] * v, R(.07, .18), 0, R(.6, 1.6), look.c.glow, R(.8, 1.8), MOTE);
  }
  function spray(dt) {
    const sea = sim.sea, k0 = sea.rowAt(sim.z), x = sim.x, clear = sim.inTube ? 0 : 1;
    // spindrift combed off every steep crest nearby, streaming back over the top
    for (let n = due('crest', 2600, dt); n--;) {
      const k = k0 + (Math.random() < .75 ? R(-1.99, 1.99) | 0 : R(-2.99, 2.99) | 0), px = x + R(-170, 170), l = sea.local(k, px), h = l.h; if (Math.random() > ss(.5, 1.05, l.ph) * (1 - ss(2.3, 2.8, l.ph)) * ss(2, 5.5, h)) continue;
      const f = sea.at(k, px, l.ph > 1.4 ? R(6, 6.7) : 6), L = h / 9, o = Math.random();
      if (o < .5) puff(px, f.y + .1, f.z, R(-2, 2), R(2.5, 7), R(-13, -5), R(.25, .8) * L, R(1.3, 3.6), R(.8, 2.2), mist, R(.12, .36)); else puff(px, f.y + .1, f.z, R(-2, 2), R(1.5, 8), R(-11, -3), R(.018, .05), 0, R(.7, 1.7), white, R(.45, 1), DROP);
    }
    // every breaking lip in sight: its falling edge, the burst where it lands, the foam it leaves
    for (let k = k0 - 2; k <= k0 + 2; k++) {
      const r = sea.row(k), j0 = Math.floor((x - r.shift) / LX);
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const p = sea.peak(k, j); if (p[2] < .9 || p[1] < 1 || !p[4]) continue;
        for (let side = -1; side <= 1; side += 2) {
          const c0 = (j + .5) * LX + r.shift + side * p[0], far = Math.hypot(c0 - x, r.z - sim.z); if (far > 280) continue; const near = ss(280, 60, far), id = 'lip' + (k & 7) + (j & 7) + side, at = d => c0 + side * d * p[3];
          for (let n = due(id + 'a', 420 * near * clear + 30, dt); n--;) { const px = at(R(-22, 7)), f = sea.at(k, px, 7.2); if (f.ph < 1.3 || f.ph > 2.4) continue; const o = Math.random() < .25; puff(px, f.y, f.z, R(-1, 1), R(-3, 1.5), R(0, 4), o ? R(.2, .5) : R(.018, .055), o ? R(.8, 1.8) : 0, R(.4, 1.1), o ? mist : white, o ? R(.12, .3) : R(.5, 1), o ? MIST : DROP); }
          for (let n = due(id + 'b', 620 * near * clear + 40, dt); n--;) {
            const d = -R(3, 44), px = at(d), f = sea.at(k, px, 14.6), L = f.h / 9, q = Math.sqrt(L), o = Math.random(); if (f.ph < 1.88) continue; const edge = ss(-44, -8, d);
            if (o < .36) puff(px, f.y + .3, f.z + R(-.5, 1.5) * L, R(-2, 2) + side * 2, R(3, 6 + 9 * edge) * q, R(-1, 6), R(.5, 1.5) * L, R(1.6, 4.4), R(.9, 2.1), mist, R(.14, .46));
            else if (o < .88) puff(px, f.y + .3, f.z, R(-5, 5) + side * 2, R(4, 8 + 9 * edge) * q, R(-1, 9), R(.022, .07), 0, R(.8, 1.8), white, R(.5, 1), DROP); else if (o < .96) puff(px, f.y + .3, f.z, R(-4, 4), R(3, 10) * q, R(-1, 8), R(.05, .15), 0, R(.6, 1.4), white, R(.5, .95), FLECK);
            else puff(px, f.y + .5, f.z, R(-4, 4), R(4, 12), R(0, 6), R(.06, .16), 0, R(.7, 1.6), look.c.glow, R(.5, 1.3), MOTE);
          }
          for (let n = due(id + 'c', 150 * near, dt); n--;) { const px = c0 - side * R(30 * p[3], Math.max(31 * p[3], p[0])), f = sea.at(k, px, R(4.5, 9)), L = f.h / 9; if (f.ph < 2.1) continue; if (Math.random() < .6) puff(px, f.y, f.z, R(-2, 2), R(1, 6), R(-3, 6), R(.8, 1.9) * L, R(1.6, 3.2), R(1, 2.4), mist, R(.10, .28)); else puff(px, f.y + .3, f.z, R(-4, 4), R(3, 8), R(-2, 7), R(.05, .15), 0, R(.6, 1.2), white, R(.5, .9), FLECK); }
        }
      }
    }
    if (sim.mode === 'ride') {
      const f = sim.surf, q = Math.abs(sim.turn), F = sim.fwd(), N = [0, f.ny, f.nz], O = V.mul(V.cross(F, N), sim.turn > 0 ? 1 : -1), v = sim.v, fast = ss(20, 46, v);
      const throwIt = (o, out, up, c, b) => [x + F[0] * b, sim.y + F[1] * b + .08, sim.z + F[2] * b, F[0] * c + N[0] * up + O[0] * out, F[1] * c + N[1] * up + O[1] * out + .4, F[2] * c + N[2] * up + O[2] * out];
      for (let n = due('fan', v * (2.5 + 7 * fast) + q * v * 26, dt); n--;) { const o = Math.random(), t = throwIt(o, q * 9 * o + R(-1.6, 1.6) * (1 + fast), (1.2 + q * 5 + fast * 4) * R(.3, 1), v * R(.25, .75), R(-1.3, .2)); puff(...t, R(.014, .042), 0, R(.35, 1), white, R(.45, 1), DROP); }
      for (let n = due('fleck', v * .8 + q * v * 5, dt); n--;) { const o = Math.random(), t = throwIt(o, q * 6 * o + R(-1.4, 1.4), (1 + q * 3.5 + fast * 2) * R(.3, 1), v * R(.1, .5), R(-1.3, 0)); puff(...t, R(.03, .09), 0, R(.3, .8), white, R(.4, .85), FLECK); }
      for (let n = due('rail', v * (1.1 + 2 * fast) + q * v * 7, dt); n--;) { const o = R(.2, 1), t = throwIt(o, q * 7 * o + R(-1.5, 1.5), (1.3 + q * 4 + fast * 3) * o, v * R(.1, .45), R(-1.2, -.2)); puff(...t, R(.10, .30), R(.8, 2.1), R(.45, 1.15), mist, R(.10, .30) * (.45 + q * .7 + fast * .3)); }
      for (let n = due('mote', 12 + q * 46, dt); n--;) puff(x, sim.y + .1, sim.z, F[0] * v * .4 + R(-2, 2), F[1] * v * .4 + R(1, 5), F[2] * v * .4 + R(-2, 2), R(.05, .11), 0, R(.5, 1.2), look.c.glow, R(.6, 1.5), MOTE);
    } else if (sim.mode === 'air') { // water still running off the board
      const p = who.pos; for (let n = due('drip', 130 * Math.max(0, 1.1 - sim.airT), dt); n--;) puff(p[0] + R(-.8, .8), p[1] - .05, p[2] + R(-.8, .8), sim.vx * .8 + R(-1, 1), sim.vy * .6 + R(-1.5, .5), sim.vz * .8 + R(-1, 1), R(.014, .04), 0, R(.4, 1), Math.random() < .3 ? gleam : white, R(.5, 1), DROP);
    } else for (let n = due('tumble', 260, dt); n--;) { const k = Math.random() < .5; puff(x + R(-2, 2), sim.y + R(0, 1), sim.z + R(-2, 2), R(-4, 4), R(2, 8), R(-4, 4), k ? R(.5, 1.2) : R(.02, .06), k ? R(1.5, 3) : 0, R(.6, 1.5), k ? mist : white, k ? R(.15, .35) : R(.5, 1), k ? MIST : DROP); }
    if (sim.flare > .1 && who.lampPos) { const p = who.lampPos, F = sim.mode === 'air' ? [sim.vx, sim.vy, sim.vz] : V.mul(sim.fwd(), sim.v); // the lamp streams like a comet
      for (let n = due('flare', 170 * sim.flare, dt); n--;) puff(p[0] + R(-.08, .08), p[1] + R(-.1, .1), p[2] + R(-.08, .08), F[0] * R(.10, .50) + R(-1.8, 1.8), F[1] * .5 + R(-.4, 2.6), F[2] * R(.10, .50) + R(-1.8, 1.8), R(.014, .036), 0, R(.3, .9), fire(mine), R(.6, 1.5), SPARK);
      for (let n = due('glowtrail', 26 * sim.flare, dt); n--;) puff(p[0], p[1], p[2], F[0] * .35 + R(-.5, .5), F[1] * .4 + R(0, 1), F[2] * .35 + R(-.5, .5), R(.12, .3), .3, R(.3, .7), fire(mine), R(.25, .55), MOTE); }
    if (sim.inTube) for (let n = due('rain', 220, dt); n--;) { const px = x + R(-14, 14), f = sea.at(sim.k, px, R(8.2, 10)); if (f.ph < 1.5) continue; puff(px, f.y, f.z, R(-3, 3), R(-3, 0), R(-1, 1), R(.015, .04), 0, R(.4, 1), Math.random() < .4 ? gleam : white, R(.5, 1), DROP); }
    // lit stacks breathe embers; waves break against every foot
    for (const s of near8) {
      if (!s) continue; const z = s.zw - sim.drift;
      if (s.lit) for (let n = due('breath' + s.id, 9, dt); n--;) puff(s.x + R(-1.2, 1.2), s.h + R(1.5, 3), z + R(-1.2, 1.2), R(-1.4, 1.4), R(.4, 2.2), R(-1.4, 1.4), R(.10, .26), 0, R(3, 7), look.c.lamp, R(.8, 1.7), RISE);
      if (Math.hypot(s.x - x, z - sim.z) < 170) for (let n = due('foot' + s.id, 26, dt); n--;) { const a = R(-1.9, 1.9) - Math.PI / 2, X = s.x + Math.cos(a) * s.r, Z = z + Math.sin(a) * s.r, y = sea.under(X, Z).y, m = Math.random() < .4; puff(X, y + .2, Z, Math.cos(a) * R(0, 3), R(2, 9), Math.sin(a) * R(0, 3), m ? R(.4, 1) : R(.02, .06), m ? R(1, 2.2) : 0, R(.6, 1.5), m ? mist : white, m ? R(.08, .22) : R(.5, 1), m ? MIST : DROP); }
    }
    if (look.day < .5) leap(dt);
  }
  // Glowfish: small schools that break the surface alongside and arc back in.
  const fish = { t: 3, n: 0, x: 0, z: 0, a: 0 };
  function leap(dt) {
    fish.t -= dt; if (fish.t < 0) { fish.t = R(3.5, 8); fish.n = R(5, 12) | 0; const side = Math.random() < .5 ? -1 : 1, d = R(14, 34), a = sim.a; fish.a = a + R(-.3, .3); fish.x = sim.x + Math.cos(a) * 34 - Math.sin(a) * side * d; fish.z = sim.z + Math.sin(a) * 34 + Math.cos(a) * side * d; fish.v = Math.min(sim.speed(), 34) * .75; }
    if (fish.n > 0 && Math.random() < dt * 11) {
      fish.n--; const X = fish.x + R(-4, 4), Z = fish.z + R(-4, 4), y = sim.sea.under(X, Z).y, vx = Math.cos(fish.a) * fish.v, vz = Math.sin(fish.a) * fish.v, up = R(5, 8);
      puff(X, y, Z, vx, up, vz, .085, 0, 1.35, look.c.glow, 2.6, SPARK); puff(X, y, Z, vx, up, vz, .34, 0, 1.35, look.c.glow, .8, 7); for (let i = 0; i < 7; i++) puff(X, y, Z, vx * .3 + R(-1.5, 1.5), R(2, 5), vz * .3 + R(-1.5, 1.5), R(.02, .04), 0, R(.4, .8), white, .8, DROP);
    }
  }
  // things placed by hand each frame: lamps and embers
  function fillSprites() {
    const s = gfx.hand.data; let n = 0;
    const put = (x, y, z, size, c, a, type, seed) => { if (n >= 900) return; const o = n++ * 16; s[o] = x; s[o + 1] = y; s[o + 2] = z; s[o + 3] = 0; s[o + 4] = s[o + 5] = s[o + 6] = s[o + 7] = 0; s[o + 8] = size; s[o + 9] = 0; s[o + 10] = type; s[o + 11] = seed; s[o + 12] = c[0]; s[o + 13] = c[1]; s[o + 14] = c[2]; s[o + 15] = a; };
    const beam = (x, y, z, a, far) => { put(x, y, z, 1, look.c.lamp, .30 * ss(1100, 700, far), 8, 0); const o = (n - 1) * 16; s[o + 4] = Math.cos(a) * 190; s[o + 5] = -Math.min(14, y * .45); s[o + 6] = Math.sin(a) * 190; };
    for (const q of sim.stacks) {
      const y = q.h + 2.1, z = q.zw - sim.drift, far = Math.hypot(q.x - sim.x, z - sim.z); if (far > 1500) continue; const big = 1 + far / 260, fl = 1 + .14 * Math.sin(time * 9 + q.x) * Math.sin(time * 5.3);
      if (q.lit) { const by = net.match && net.match.lit.get(q.id), hue = by ? LIGHT[hueI(by)] : look.c.lamp; put(q.x, y, z, 7.5 * big, hue, 1.15 * fl, 1, 0); if (by) put(q.x, y + 3, z, 3.4 * big, hue, 1.5, 1, 0); put(q.x, y, z, 1.5 * big, FIRE, 3 * fl, 1, 0); if (far < 1100 && look.day < .5) { const a = time * .45 + q.x; beam(q.x, y, z, a, far); beam(q.x, y, z, a + Math.PI, far); } } else put(q.x, y, z, 1.9 * big, look.c.glow, .30 + .55 * Math.pow(.5 + .5 * Math.sin(time * 2.2 + q.x), 3), 1, 0);
    }
    if (sim.flare > .02 && who.lampPos) put(who.lampPos[0], who.lampPos[1], who.lampPos[2], 1.1 + sim.flare * 1.1, fire(mine), sim.flare * .62, 1, 0);
    for (const e of sim.embers) { const far = Math.hypot(e.x - sim.x, e.k * 2 * sim.sea.B - sim.z), a = ss(330, 230, far); if (a < .01) continue; const p = sim.emberPos(e); put(p[0], p[1], p[2], 1.5, look.c.lamp, a * (.9 + .1 * Math.sin(time * 5 + e.seed)), EMBER, e.seed); }
    if (net.match) ringLights(put);
    return n;
  }
  const FIRE = [1, .86, .6];

  // ---------- basalt ----------
  const near8 = new Array(8).fill(null), stk = new Float32Array(32), stkY = new Float32Array(8), ringU = new Float32Array(16);
  function layRocks() {
    const d = gfx.rData; let n = 0; near8.fill(null);
    const put = (x, y, z, r, h, lit, top, kind) => { if (n >= 5200) return; const o = n++ * 8; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = r; d[o + 4] = h; d[o + 5] = lit; d[o + 6] = top; d[o + 7] = kind; };
    for (const s of sim.stacks) {
      const z = s.zw - sim.drift, far = Math.hypot(s.x - sim.x, z - sim.z), lit = s.lit ? 1 : 0; s.far = far; if (far > 1600) continue; for (const c of s.cols) put(s.x + c[0], -5, z + c[1], c[2], c[3] + 5, lit, 1, 0);
      if (far < 700) { put(s.x, s.h, z, 1.45, .5, lit, .92, 1); for (let i = 0; i < 6; i++) put(s.x + Math.cos(i * 1.0472) * 1.0, s.h + .5, z + Math.sin(i * 1.0472) * 1.0, .10, 2.9, lit, 1, 1); put(s.x, s.h + 3.4, z, 1.65, 1.5, lit, .06, 1); } // the lamp house
      let i = 7; if (near8[7] && near8[7].far <= far) continue; while (i > 0 && (!near8[i - 1] || near8[i - 1].far > far)) { near8[i] = near8[i - 1]; i--; } near8[i] = s;
    }
    for (let i = 0; i < 8; i++) { const s = near8[i]; stk[i * 4 + 2] = 0; if (s) { stk[i * 4] = s.x; stk[i * 4 + 1] = s.zw - sim.drift; stk[i * 4 + 2] = s.r; stk[i * 4 + 3] = s.lit ? 1 : 0; stkY[i] = s.h + 2.1; } }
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
  const SC = 1.32, body0 = () => ({ q: [0, 0, 0, 1], off: [0, 0, 0], crouch: 0, lean: 0, arms: 0, grab: 0, reach: 0, scarf: null, lamp: null, pos: [0, 0, 0] }), who = body0(), RED = [.62, .040, .018];
  function pose(dt, sim, who, held, grabs) { // us, or anyone else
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
    who.crouch += ((sim.charge > 0 ? .55 + .45 * sim.charge : tube ? .85 : air ? (held ? 1 : .55) : .22 + .35 * Math.abs(sim.turn) + .3 * ss(28, 48, sim.v)) - who.crouch) * k * (sim.popT > 0 ? 2 : 1);
    who.arms += ((air ? 1 : Math.abs(sim.turn) * .7) - who.arms) * k; who.grab += ((air && sim.grab > 0 && grabs ? 1 : 0) - who.grab) * k; who.reach += ((tube ? 1 : 0) - who.reach) * k;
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
    const behind = Q.rot(who.q, [-10, 1, 9]); let an = W([ch[0] - .09, ch[1] + .10, ch[2] + .09]); [.40, .42, .42].forEach((l, i) => { an = hang(who.scarf[i], an, l * SC, 7, sim.mode === 'air' ? 1.2 : 3.4, 5, behind); J[13 + i] = Lc(an); });
    J[16] = Lc(hang(who.scarf[3], W([hip[0] - .02, hip[1], hip[2] + .01]), .38 * SC, 13, .95, 6)); J[16][1] = Math.max(J[16][1], .20);
    const tip = [ch[0] - .22, ch[1] + .93, ch[2] + .14]; J[17] = tip; J[20] = [ch[0] - .40, ch[1] + .74, ch[2] + .15]; J[21] = [hip[0] + .02, hip[1] - .02, ch[2] + .20]; const lampW = hang(who.lamp, W(tip), .34 * SC, 16, .55, 2.2); J[18] = Lc(lampW); J[19] = face;
    who.lampPos = lampW;
    const F = Q.rot(who.q, [1, 0, 0]), U = Q.rot(who.q, [0, 1, 0]), Rr = Q.rot(who.q, [0, 0, 1]);
    return { uPos: who.pos, uRot: [...F, ...U, ...Rr], uBox: 3.1, uScale: SC, uFlare: sim.flare, uCloth: RED, J: new Float32Array(J.flat()) };
  }

  // ---------- camera: a chase that can look any way the rider does ----------
  const cam = { o: [0, 4, 10], l: [0, 0, -6], n: [0, 1, 0], fix: [0, 0, 0], yaw: -1.2, fy: 0, tube: 0, air: 0, fov: 1.05, orbit: 0, cut: 0, now: null };
  // Push a point out of the water, unless it is in the air under a lip.
  function dry(p) {
    const sea = sim.sea, u = sea.under(p[0], p[2]), top = u.y + 1.2; if (p[1] >= top) return p;
    const l = sea.local(u.k, p[0]), zl = p[2] - l.r.z, o = [0, 0, 0, 0]; let zf = -1e9;
    for (let s = 15.2; s > 9.6; s -= .3) { sea.pt(l, s, o); if (o[1] > p[1] - .7) { zf = o[0]; break; } }
    if (l.ph > 1.25 && l.ph < 2.45 && zl > zf + 1) return p;
    const dz = zf + 1.4 - zl; return zl > -1 && dz > 0 && dz < (top - p[1]) * 1.3 && l.ph < 2.45 ? [p[0], p[1], p[2] + dz] : [p[0], top, p[2]];
  }
  // The wardrobe: the rider cruises along flat water between two rows, and the camera goes round.
  const turn = { yaw: 1.2, v: .22, held: null, x: 0, y: 0 };
  function parade(dt) { sim.t += dt; sim.sea.t = sim.t; sim.mode = 'ride'; sim.a = 0; sim.v = 13; sim.turn = .22 * Math.sin(time * .5); sim.x += sim.v * dt; sim.s = 15.97; sim.sync(); }
  function circle(dt) {
    if (turn.held === null) { turn.yaw += turn.v * dt; turn.v += ((calm ? 0 : .22) - turn.v) * Math.min(1, dt * 1.5); }
    const asp = innerWidth / innerHeight, tall = asp < .8, fov = .5, far = tall ? 13 : innerHeight < 480 ? 7.4 : 7.0, pitch = .13, D = [-Math.cos(turn.yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.sin(turn.yaw) * Math.cos(pitch)], r = V.norm(V.cross(D, [0, 1, 0])), up = V.cross(r, D), h = Math.tan(fov / 2) * far; turn.y = Math.abs(sim.y - turn.y) > 2 ? sim.y : turn.y + (sim.y - turn.y) * (1 - Math.exp(-dt * 6));
    const mid = V.add([sim.x, turn.y + 1.36, sim.z], V.add(V.mul(r, tall ? 0 : -.42 * h * asp), V.mul(up, tall ? -.56 * h : 0))), pos = V.sub(mid, V.mul(D, far)); pos[1] = Math.max(pos[1], sim.y + .5);
    const lp = cam.last || pos; cam.last = pos; cam.v = dt > 0 && V.len(V.sub(pos, lp)) < 4 ? V.mul(V.sub(pos, lp), 1 / dt) : [0, 0, 0]; cam.cut = cam.tube = 0; fx.rush = 0; cam.fov = fov; return cam.now = { pos, f: D, r, u: up, fov, v: cam.v };
  }
  function camera(dt, snap) {
    if (state === 'together' && !snap) return circle(dt);
    const f = sim.surf, k = r => snap ? 1 : 1 - Math.exp(-dt * r), air = sim.mode === 'air', spd = sim.speed(), Y = [0, 1, 0];
    const wasIn = cam.tube > .5; cam.tube += ((sim.inTube ? 1 : 0) - cam.tube) * k(3.6); if (wasIn !== cam.tube > .5 && !snap) { fx.wet = 1; fx.wash = Math.max(fx.wash, .5); }
    cam.air += ((air ? 1 : 0) - cam.air) * k(3); cam.yaw += wrap(sim.a - cam.yaw) * k(air ? 2.4 : 4.4); cam.fy += (sim.y - cam.fy) * k(air ? 9 : 11);
    let yaw = cam.yaw; if (state === 'menu') { cam.orbit += dt * .16; yaw += .75 * Math.sin(cam.orbit); }
    cam.n = V.norm(V.mix(cam.n, air ? Y : [0, Math.max(f.ny, .15), f.nz], k(3.5)));
    const D = [Math.cos(yaw), 0, Math.sin(yaw)], F = air ? V.norm([sim.vx, sim.vy * .6, sim.vz]) : sim.fwd(), far = 7.6 + 3.2 * ss(26, 50, spd) + 2.6 * cam.air + (state === 'menu' ? 3 : 0);
    let off = V.add(V.mul(D, -far), V.add(V.mul(cam.n, 2.7), [0, 1.5 - .5 * cam.air, 0])), at = V.add(V.mul(D, 5), V.add(V.mul(F, 3.5), [0, .9, 0]));
    if (state === 'menu' && innerWidth < innerHeight) at = V.add(at, [0, 3.4, 0]); // on a tall screen the rider sits below the list
    if (cam.tube > .002) { // inside, just behind, looking out at the light
      const s = Math.cos(sim.a) > 0 ? 1 : -1, t = ss(0, 1, cam.tube), z0 = f.zc - sim.z, near = Math.min(1, 11 / f.h); // in a giant, stay by the rider rather than out in the middle of the room
      off = V.mix(off, [-5.4 * s, (.43 * f.h - cam.fy) * near, (z0 + .40 * f.h) * near], t); at = V.mix(at, [9 * s, (.36 * f.h - cam.fy) * near, (z0 + .34 * f.h) * near], t);
    }
    cam.o = V.mix(cam.o, off, k(5.5)); cam.l = V.mix(cam.l, at, k(6));
    const focus = [sim.x, cam.fy, sim.z]; let p = V.add(focus, cam.o);
    if (cam.tube < .5) { cam.fix = V.mix(cam.fix, V.sub(dry(p), p), k(12)); p = V.add(p, cam.fix); p = V.mix(p, dry(p), .7); } else cam.fix = V.mul(cam.fix, 1 - k(8));
    fx.shake *= Math.exp(-dt * 4); const sh = calm ? 0 : fx.shake * .2 + (sim.inTube ? .02 : 0) + .012 * ss(36, 52, spd);
    p[1] += Math.sin(time * 31) * sh; p[0] += Math.sin(time * 37 + 1) * sh;
    const d = V.norm(V.sub(V.add(focus, cam.l), p)), roll = calm ? 0 : -who.lean * .06;
    let r = V.norm(V.cross(d, Y)), up = V.cross(r, d); r = spin(r, d, roll); up = spin(up, d, roll);
    const wide = innerWidth / innerHeight < 1 ? 1.25 : 1, q = ss(24, 50, spd);
    cam.fov += ((.98 + (calm ? 0 : .22 * q) + .22 * cam.tube) * wide - cam.fov) * k(3.5);
    fx.rush += ((calm || state === 'menu' ? 0 : q * .75 + sim.flare * .3 + cam.tube * .2) - fx.rush) * k(4);
    const lp = cam.last || p, h = Math.max(dt, 1e-3), vel = snap || Math.hypot(p[0] - lp[0], p[2] - lp[2]) > 6 ? [0, 0, 0] : V.mul(V.sub(p, lp), 1 / h); cam.last = p; cam.v = V.mix(cam.v || vel, vel, k(14)); cam.cut += ((state !== 'menu' && cam.tube < .2 ? 1 : 0) - (cam.cut || 0)) * k(8) || 0;
    return cam.now = { pos: p, f: d, r, u: up, fov: cam.fov, v: cam.v };
  }

  // ---------- events -> feel ----------
  const toasts = $('toasts');
  function toast(name, pts, cls) { const e = document.createElement('div'); e.className = 'toast ' + (cls || ''); e.innerHTML = '<b></b><i></i>'; e.firstChild.textContent = name; e.lastChild.textContent = pts ? '+' + pts.toLocaleString('en') : ''; toasts.prepend(e); while (toasts.children.length > 3) toasts.lastChild.remove(); setTimeout(() => e.remove(), 1900); }
  function handle(e) {
    if (state === 'ride') audio.hit(e);
    const at = [sim.x, sim.y, sim.z];
    switch (e.type) {
      case 'launch': who.off = V.sub(e.from, at); if (e.power > .4) ripple(e.power * .6); burst(e.from, 16 + 40 * e.power, .5 + e.power * .4, 6 + 14 * e.power); break;
      case 'land': who.off = V.sub(e.from, at); if (!e.small) ripple(.5 + e.power * .7); burst(at, e.small ? 24 : 110, .5 + e.power * .6, e.small ? 6 : 30); fx.shake = Math.max(fx.shake, e.small ? .1 : .55 * e.power); break;
      case 'shift': who.off = V.sub(e.from, at); break;
      case 'snap': burst(at, 80, .9 + e.power * .4, 26); fx.shake = .2; break;
      case 'ember': for (let i = 0; i < 26; i++) puff(e.pos[0], e.pos[1], e.pos[2], R(-5, 5) + sim.fwd()[0] * sim.v * .8, R(-2, 7), R(-5, 5) + sim.fwd()[2] * sim.v * .8, R(.02, .05), 0, R(.3, .9), look.c.lamp, 2, SPARK); puff(e.pos[0], e.pos[1], e.pos[2], sim.fwd()[0] * sim.v * .7, 1, sim.fwd()[2] * sim.v * .7, .9, 2.4, .35, look.c.lamp, 1.1, MOTE); break;
      case 'tubeOut': if (e.time > .5) { fx.shake = .3; burst(at, 90, 1.1, 20); } break;
      case 'spat': burst(at, 120, 1.2, 20); fx.shake = .6; fx.wash = Math.max(fx.wash, .5); if (state === 'ride') toast('Spat out', 0); break;
      case 'lit': for (let i = 0; i < 260; i++) { const a = R(0, 6.283), b = R(-.4, 1.4), v = R(6, 24); puff(e.pos[0], e.pos[1], e.pos[2], Math.cos(a) * Math.cos(b) * v, Math.sin(b) * v + 3, Math.sin(a) * Math.cos(b) * v, R(.05, .14), 0, R(.8, 2.4), look.c.lamp, R(1.4, 3), SPARK); } for (let i = 0; i < 60; i++) puff(e.pos[0] + R(-3, 3), e.pos[1] + R(-2, 2), e.pos[2] + R(-3, 3), R(-3, 3), R(1, 6), R(-3, 3), R(.2, .5), 0, R(3, 8), look.c.lamp, R(1, 2.2), RISE); break;
      case 'bump': burst(at, 60, .8, 6); fx.shake = .6; break;
      case 'fall': ripple(1.2); burst(at, 130, 1.1, 20); fx.shake = .8; fx.wash = Math.max(fx.wash, .6); if (state === 'ride') toast(e.why, 0, 'bad'); break;
      case 'up': who.off = [0, 0, 0]; fx.wet = Math.max(fx.wet, .7); break;
      case 'trick': if (e.name !== 'Stack lit' && who.lampPos) { // what a trick earns flies into the lamp, allowing for a mote's drag (.7) and fall (5.5)
        const p = who.lampPos, F = sim.mode === 'air' ? [sim.vx, sim.vy, sim.vz] : V.mul(sim.fwd(), sim.v);
        for (let i = 0; i < 10 + e.power * 2; i++) { const a = R(0, 6.283), b = R(-.5, 1.4), r = R(1.4, 3.2), t = R(.25, .55), q = (1 - Math.exp(-.7 * t)) / .7, d = [Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r]; puff(p[0] + d[0], p[1] + d[1], p[2] + d[2], (F[0] * t - d[0]) / q, (F[1] * t - d[1] + 5.5 / .7 * (t - q)) / q, (F[2] * t - d[2]) / q, R(.03, .07), 0, t, fire(mine), R(1.4, 2.6), MOTE); }
      }
      if (state === 'ride') { // the gauge kicks and glows, harder for more
        hud.gauge.style.setProperty('--fed', (1 + Math.min(e.power, 45) / 150).toFixed(2)); hud.gauge.classList.remove('fed'); void hud.gauge.getBoundingClientRect(); hud.gauge.classList.add('fed'); toast(e.name, e.pts, e.name === 'Stack lit' ? 'lamp big' : e.pts > 1200 ? 'big' : '');
      } break;
    }
  }

  // ---------- screens ----------
  const setState = s => { state = s; body.dataset.state = s; };
  // What the sea looks like now. In a room it turns with the clock.
  function dress() {
    const l = sim.level, n = l.seas ? l.seas.length : 0, q = n ? seaAt(sim.t, n, sim.sea.loop) : null; if (!q) look = LOOKS[sim.levelIndex];
    else if (q.a === q.b) look = LOOKS[q.a]; else { look = between(LOOKS[q.a], LOOKS[q.b], q.m); look.moonDir = V.norm(look.moonDir); look.veil = Math.pow(4 * q.m * (1 - q.m), .7); }
    ({ mist, white, gleam } = look); const i = q ? (q.m < .5 ? q.a : q.b) : sim.levelIndex; if (i === dressed) return; const E = document.documentElement, L = LOOKS[i], turned = dressed >= 0 && !!q; dressed = i;
    E.style.setProperty('--ink', L.css[0]); E.style.setProperty('--glow', L.css[1]); E.style.setProperty('--shade', L.shade); E.classList.toggle('day', L.day > .5); if (sim.level.room) audio.song(i); return turned;
  }
  function begin(i, auto, seed, at) {
    if (!LEVELS[i].room) sel = i; sim = new Sim(i, seed, at); bot = auto ? new Bot(Date.now() & 1023) : null; gfx.clearParticles(); fish.n = 0; for (const q of rings) q.t = -1; who.scarf = who.lamp = null; who.off = [0, 0, 0]; for (const k in keys) keys[k] = false;
    dressed = -1; dress();
    gfx.clearWake(); cam.fy = sim.y; cam.yaw = sim.a; cam.tube = cam.air = 0; cam.fix = [0, 0, 0]; fresh = true; camera(0, true);
  }
  function ride(i) { leaveRoom(); bank(); audio.start(); audio.song(i); begin(i, false); store.set('level', i); before = marksOf(LEVELS[i]); bestBefore = store.get('sea.best.' + LEVELS[i].id, 0); fx.wash = 1.1; fx.wet = .8; paused = false; body.classList.remove('paused'); toasts.textContent = ''; setState('ride'); document.activeElement?.blur(); hint(); }
  function menu() { leaveRoom(); bank(); setState('menu'); paused = false; body.classList.remove('paused'); begin(sel, true); fx.wash = 1; paint(); $('l' + sel).focus({ preventScroll: true }); }
  function choose(i, focus) { if (i !== sel) { begin(i, true); fx.wash = .45; store.set('level', i); } paint(); if (focus) $('l' + i).focus({ preventScroll: true }); }
  function pause(p) { if (state !== 'ride' || paused === p) return; paused = p; body.classList.toggle('paused', p); if (!net.match) audio.pause(p); $('pausedH').textContent = net.match ? 'The match goes on without you' : 'Paused'; if (p) $('resume').focus(); else document.activeElement?.blur(); }
  function setMute(m) { audio.mute(m); store.set('mute', m); $('mute').textContent = m ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', String(!m)); }
  const tally = t => [[t.waves, 'waves crossed'], [t.lit, 'stacks lit'], [(t.dist / 1000).toFixed(1) + ' km', 'ridden'], [Math.round(t.kmh) + ' km/h', 'top speed'], [t.tube.toFixed(1) + ' s', 'longest tube']].map(q => `<div><b>${q[0]}</b><span>${q[1]}</span></div>`).join('');
  const got = (l, st) => l.marks.map(([k, v]) => st[k] >= v);
  function paint() {
    SEAS.forEach((l, i) => { const b = $('l' + i), s = store.get('sea.best.' + l.id, 0), m = marksOf(l); b.setAttribute('aria-current', String(i === sel)); b.querySelector('.best').textContent = s ? s.toLocaleString('en') : ''; b.querySelector('.pips').innerHTML = m.map(q => `<s class="${q ? 'on' : ''}"></s>`).join(''); });
    const l = LEVELS[sel], m = marksOf(l); $('marks').innerHTML = l.marks.map((q, i) => `<li class="${m[i] ? 'on' : ''}">${q[2]}</li>`).join('');
  }
  const marksOf = l => store.get('sea.marks.' + l.id, [0, 0, 0]);
  let before = [0, 0, 0], bestBefore = 0;
  // Keep what was earned, whichever way the ride is left.
  function bank() { if (!sim || bot || sim.level.room || (state !== 'ride' && state !== 'over')) return; const l = sim.level, s = Math.round(sim.score); if (s > store.get('sea.best.' + l.id, 0)) store.set('sea.best.' + l.id, s); }
  function checkMarks() { const l = sim.level, had = marksOf(l), g = got(l, sim.stats); if (!g.some((q, i) => q && !had[i])) return; g.forEach((q, i) => { if (q && !had[i]) { had[i] = 1; toast(l.marks[i][2], 0, 'goal'); } }); store.set('sea.marks.' + l.id, had); audio.hit({ type: 'goal' }); }
  function finish() {
    if (net.match) return podium();
    $('back').textContent = 'Choose a swell'; bank(); paused = false; body.classList.remove('paused'); audio.pause(false); setState('over'); const l = LEVELS[sel], s = Math.round(sim.score), now = marksOf(l), t = sim.stats;
    $('why').textContent = l.name; $('final').textContent = s.toLocaleString('en'); $('bestline').textContent = s > bestBefore ? 'Your best here' : 'Best here: ' + bestBefore.toLocaleString('en');
    $('sum').innerHTML = tally(t);
    $('overMarks').innerHTML = l.marks.map((q, i) => `<li class="${now[i] ? 'on' : ''}">${q[2]}${now[i] && !before[i] ? ' <em>new</em>' : ''}</li>`).join(''); bot = new Bot(5); $('again').focus();
  }
  let hintT = 0; const HINTS = matchMedia('(pointer: coarse)').matches
    ? ['Left thumb steers. Ride up a face to fly off the top.', 'Hold the right side to crouch, let go at the lip to jump higher.', 'Push up to burn your lamp for speed.', 'Follow the marker. Ride close to a dark stack to light it.']
    : ['← → steer. Ride up a face to fly off the top.', 'Hold Space to crouch, let go at the lip to jump higher.', '← → spin and ↑ ↓ tumble in the air. Level out before you land.', 'Hold ↑ on the water to burn your lamp for speed.', 'Follow the marker. Ride close to a dark stack to light it.', '↓ slows you down. Do it beside a breaking wave to get inside.'];
  function hint() { hintT = store.get('rides', 0) < 4 ? .01 : 0; store.set('rides', store.get('rides', 0) + 1); $('hint').classList.remove('on'); }

  // ---------- HUD ----------
  const hud = { score: $('score'), mult: $('mult'), kmh: $('kmh'), glow: $('glowfill'), gauge: $('gauge'), hint: $('hint'), seek: $('seek'), seekD: $('seekD'), lit: $('litN'), goal: $('goal'), goalD: $('goalD'), shown: 0, markT: 0, was: 1, tip: -1 };
  // Put a marker where p is on the screen, or at the edge nearest to it.
  function point(el, p) {
    const c = cam.now, d = V.sub(p, c.pos), z = V.dot(d, c.f), k = 1 / Math.tan(c.fov / 2), asp = innerWidth / innerHeight; let x = V.dot(d, c.r) * k / asp, y = V.dot(d, c.u) * k + z * .05;
    if (z > 1) { x /= z; y /= z; } else { const m = Math.max(Math.abs(x), 1e-3); x = x / m * 2; y = 0; }
    el.style.transform = `translate(${(clamp(x, -.9, net.match ? .62 : y > 0 ? .7 : .9) * .5 + .5) * innerWidth}px,${(.5 - clamp(y, -.6, x < -.25 ? .3 : net.match ? .42 : .72) * .5) * innerHeight}px)`; // clear of the score, the map and the call
  }
  let mapT = 1, mapBig = false; const mapC = $('mapC');
  function bigMap(b) { mapBig = b; body.classList.toggle('bigmap', b); $('map').setAttribute('aria-pressed', String(b)); mapT = 1; }
  function paintMap() {
    const m = net.match, riders = []; if (m) for (const [id, g] of m.ghosts) if (g.snaps.length && m.seaT - g.t < 4 && g.x !== undefined) riders.push({ x: g.x, z: g.z, color: hueOf(id) });
    drawMap(mapC, { sim, yaw: cam.yaw, span: mapBig ? 1450 : 620, ink: look.css[0], glow: look.css[1], ring: m && ringNow(), riders, mine: m && COLORS[net.room.me.color], hue: id => (m && m.lit.has(id) && hueOf(m.lit.get(id))) || look.lamp });
  }
  function drawHud(dt) {
    hud.shown += (sim.score - hud.shown) * Math.min(1, dt * 10); if (sim.score < hud.shown - 5) hud.shown = sim.score;
    hud.score.textContent = Math.round(hud.shown).toLocaleString('en'); if (sim.mult !== hud.was) { hud.mult.textContent = sim.mult > 1 ? '×' + sim.mult : ''; hud.mult.classList.remove('up'); if (sim.mult > hud.was) { void hud.mult.offsetWidth; hud.mult.classList.add('up'); } hud.was = sim.mult; } hud.mult.style.opacity = sim.chainT > 0 ? 1 : 0; hud.mult.style.setProperty('--left', Math.min(1, sim.chainT / 6).toFixed(3));
    hud.kmh.textContent = Math.round(sim.speed() * 3.6); hud.glow.style.transform = `scaleY(${sim.glow / 100})`; hud.gauge.classList.toggle('hot', sim.flare > .3); hud.lit.textContent = sim.stats.lit;
    const t = sim.nearestDark(); // point at the nearest unlit stack, on screen or off it
    if (t && cam.now) { point(hud.seek, sim.lampPos(t.s)); hud.seekD.textContent = Math.round(t.d / 10) * 10 + ' m'; hud.seek.style.opacity = t.d < 40 ? 0 : 1; } else hud.seek.style.opacity = 0;
    if (net.match) roomHud(dt); if ((mapT += dt) > .09) { mapT = 0; paintMap(); }
    if (!net.match && (hud.markT += dt) > .5) { hud.markT = 0; checkMarks(); }
    if (hintT > 0) { hintT += dt; const i = hintT < 1 ? -1 : (hintT - 1) / 6 | 0, on = i >= 0 && i < HINTS.length && (hintT - 1) % 6 < 5.4; if (on && hud.tip !== i) { hud.tip = i; hud.hint.innerHTML = HINTS[i].replace(/[←→↑↓]|Space/g, '<kbd>$&</kbd>'); } hud.hint.classList.toggle('on', on); if (i >= HINTS.length) hintT = 0; }
  }


  // ---------- riding with others ----------
  const NET = Object.assign({ relay: window.TL.RELAY }, window.TIDELAMP_NET); // the second is for tests
  const VERSION = ' v2'; // part of what a room is found by: pages that would see different seas never meet. Raise it when the sea, the scoring or the messages change
  const net = { room: null, match: null, quick: false, n: 1, code: '', note: '', since: 0, seen: new Map(), bodies: new Map(), called: -1, count: 0 };
  const LOOP = { loop: true }; // behind the screens the seas go round and round
  const LIGHT = COLORS.map(lin), hueI = id => { const m = net.room; if (m) { const q = m.me.id === id ? m.me : m.peers.get(id); if (q) net.seen.set(id, q.color); } return net.seen.get(id) || 0; }, hueOf = id => COLORS[hueI(id)];
  const nameOf = id => net.room && (net.room.me.id === id ? 'You' : (net.room.peers.get(id) || {}).name) || 'Someone';
  // A pass for the relay. Quick play has no other way in, so that strangers never learn each other's address.
  let pass = null;
  function relayPass() {
    if (!NET.relay) return Promise.reject(new Error('no relay')); const age = pass ? Date.now() - pass.at : Infinity; if (pass && (age < 3.6e6 || (age < 1.2e7 && Date.now() - pass.tried < 60000))) return pass.p;
    const old = age < 1.2e7 ? pass : null, p = fetch(NET.relay, { method: 'POST', signal: AbortSignal.timeout(6000) }).then(r => { if (!r.ok) throw new Error('relay ' + r.status); return r.json(); }).then(j => { const s = j.iceServers.map(q => ({ ...q, urls: [].concat(q.urls).filter(u => /^turns?:/.test(u) && !/:53(\?|$)/.test(u)) })).filter(q => q.urls.length); /* browsers refuse port 53 */ if (!s.length) throw new Error('relay empty'); return s; }); if (old) { old.tried = Date.now(); return p.then(s => { pass = { at: Date.now(), tried: 0, p }; return s; }, () => old.p); } // passes last four hours: a failed renewal changes nothing yet
    const mine = pass = { at: Date.now(), tried: 0, p }; p.catch(() => { if (pass === mine) pass = null; }); return p;
  }
  async function iceFor(quick) { if (NET.ice) return NET.ice(quick); if (quick) return { servers: await relayPass(), relay: true }; return { servers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }, ...await relayPass().catch(() => [])], relay: false }; }

  function enter(quick, code, create, n) {
    leaveRoom(); bank(); const name = cleanName($('name').value); $('name').value = name; store.set('name', name); audio.start(); audio.pause(false);
    Object.assign(net, { quick, n: n || 1, code: code || '', note: '', since: performance.now(), called: -1, count: 0 }); net.seen.clear(); net.bodies.clear(); paused = false; body.classList.remove('paused');
    const room = net.room = new Room({ code: (quick ? 'tidelamp open sea ' + net.n : code) + VERSION, name, wear: packWear(mine), fit: unpackWear, create, waits: !quick && !create, clean: cleanName, colors: COLORS.length, trackers: NET.trackers, ice: () => iceFor(quick), on: (t, d) => { if (net.room === room) heard(t, d); } });
    net.match = new Match({ room, quick, local: () => performance.now() / 1000, gap: LEVELS[STORM].gap, on: happened });
    begin(STORM, true, undefined, LOOP); fx.wash = .6; body.classList.add('room'); setState('lobby'); lobby(); if (!quick) history.replaceState(null, '', '#ride=' + code); room.start().catch(e => { console.error(e); refuse('This browser cannot open a room here.'); });
  }
  function leaveRoom() { if (!net.room) return; const r = net.room; net.room = net.match = null; r.leave(); for (const t of tags.values()) t.remove(); tags.clear(); net.bodies.clear(); body.classList.remove('room', 'counting'); hud.goal.style.opacity = 0; audio.pause(false); if (location.hash) history.replaceState(null, '', location.pathname + location.search); }
  function refuse(why) { leaveRoom(); together(); $('tNote').textContent = why; }
  function heard(t, d) {
    const m = net.match;
    if (t === 'msg') m.hear(d.from, d.m);
    else if (t === 'join') { net.tries = 0; m.joined(d.id); setTimeout(() => net.match === m && state === 'ride' && toast(nameOf(d.id) + ' is here', 0), 400); }
    else if (t === 'leave') { m.parted(d.id); net.bodies.delete(d.id); const g = tags.get(d.id); if (g) { g.remove(); tags.delete(d.id); } }
    else if (t === 'full') { if (net.quick && net.n < 30) enter(true, '', false, net.n + 1); else refuse('That room is full. Eight riders is the most a room holds.'); }
    else if (t === 'lost') net.note = "Can't reach the meeting point yet. Still trying.";
    else if (t === 'error') { if (net.quick && !m.round && !net.room.peers.size) refuse("Quick play isn't available right now. You can still ride with friends in a private room."); }
    else if (t === 'found' || t === 'settled') net.note = '';
    if (state === 'lobby') lobby(); if (state === 'over') ranks();
  }
  function happened(t, d) {
    const m = net.match; if (!m) return;
    if (t === 'round' && d) { // a new sea for everybody
      begin(STORM, false, d.seed, m.spawn()); for (const id of m.lit.keys()) sim.lit.add(id); sim.survey(true); net.called = -1; net.bodies.clear(); fx.wash = 1.1; fx.wet = .8; toasts.textContent = ''; hud.shown = 0; if (state !== 'ride') { setState('ride'); document.activeElement?.blur(); hint(); } if (!d.warm) audio.hit({ type: 'count', last: true });
      if (d.warm) toast('Warming up until someone joins', 0);
    } else if (t === 'next') { if (state === 'lobby') lobby(); }
    else if (t === 'lit' && sim.level.room) { const s = sim.light(d.id); if (s && !d.quiet) { const p = sim.lampPos(s); if (Math.hypot(p[0] - sim.x, p[2] - sim.z) < 700) handle({ type: 'lit', pos: p }); } }
    else if (t === 'grab') sim.rush = sim.rush.filter(e => e.gold !== d);
    else if (t === 'best') toast('Your best in the ring: ' + d.toLocaleString('en'), 0);
    else if (t === 'won' && state === 'ride') { if (d.prize) sim.score += d.prize; toast(!d.id ? 'Nobody landed a trick' : d.id === net.room.me.id ? 'Best trick is yours' : nameOf(d.id) + ' took best trick', d.prize, d.prize ? 'big' : ''); }
  }
  // Runs every frame. Says whether the sea under us is the shared one.
  function roomTick() {
    const m = net.match; if (!m) return false; m.tick(); if (!net.match || net.match !== m) return false; if (state === 'ride' && m.over) podium(); if (state === 'over' || state === 'lobby') { if ((net.beat = (net.beat || 0) + 1) % 15 === 0) state === 'over' ? ranks() : lobby(); }
    return state === 'ride' && !!m.round;
  }
  setInterval(() => { // what must go on when the tab is hidden, and a lonely rider's way back to where people arrive
    const m = net.match; if (!m) return; if (document.hidden) { m.tick(); if (net.match === m && state === 'ride' && m.over) podium(); }
    if (net.quick && net.n > 1 && !net.room.peers.size && m.round && m.round.warm && performance.now() - net.since > [25, 60, 120, 240][Math.min(3, net.tries || 0)] * 1000) { net.tries = (net.tries || 0) + 1; enter(true, '', false, 1); }
  }, 1000);
  // How far to move our sea so that it keeps up with everyone's. A long absence is skipped, not replayed.
  function inStep(raw) { const gap = net.match.seaT - sim.t; if (Math.abs(gap) > .6) { sim.jump(net.match.seaT); fresh = true; return .001; } return clamp(raw + (gap - raw) * .08, .001, .1); }

  const cloth = i => LIGHT[i].map(q => q * .72 + .006);
  // the others, in our water
  function pals(dt) {
    const m = net.match, out = []; if (!m || state !== 'ride') return out;
    for (const [id, g] of m.ghosts) {
      const p = net.room.peers.get(id); if (!p || !g.at(sim.t, sim.sea)) { g.shown = false; continue; } const far = Math.hypot(g.x - sim.x, g.z - sim.z); g.far = far; let b = net.bodies.get(id); if (!b) net.bodies.set(id, b = body0());
      const v = g.speed(), was = b.at, hop = was ? Math.hypot(g.x - was[0], g.y - was[1], g.z - was[2]) : 99; if (hop > 1.2 + v * dt * 1.6) b.off = hop < 9 ? V.add(b.off, V.sub(was, [g.x, g.y, g.z])) : [0, 0, 0]; b.at = [g.x, g.y, g.z]; g.shown = true;
      if (far > 900) { b.pos = b.at; b.lampPos = null; continue; } const u = pose(dt, g, b, g.charge > 0 || g.grab, g.grab); u.uCloth = cloth(p.color); clothe(u, p.wear); u.uLampI = .55 * (.35 + g.glow / 100 * .9 + g.flare * .7); out.push(u); if (far > 170) continue;
      if (g.mode === 'ride') { const F = g.fwd(), q = Math.abs(g.turn), fast = ss(20, 46, v); for (let n = due('pal' + id, v * (1.5 + 3 * fast) + q * v * 12, dt); n--;) { const o = R(.2, 1), k = v * R(.15, .6), w = Math.random() < .25; puff(g.x + F[0] * R(-1.2, 0), g.y + .1, g.z + F[2] * R(-1.2, 0), F[0] * k + R(-2, 2), F[1] * k + (1 + q * 5 + fast * 3) * o, F[2] * k + R(-2, 2), w ? R(.1, .3) : R(.016, .045), w ? R(.8, 1.8) : 0, R(.35, 1), w ? mist : white, w ? R(.1, .28) : R(.45, 1), w ? MIST : DROP); } }
      else if (g.mode === 'down') for (let n = due('pal' + id, 160, dt); n--;) puff(g.x + R(-2, 2), g.y + R(0, 1), g.z + R(-2, 2), R(-4, 4), R(2, 8), R(-4, 4), R(.02, .06), 0, R(.6, 1.4), white, R(.5, 1), DROP);
    }
    return out;
  }
  const ringNow = () => { const c = net.match && net.match.ring(); return c && !c.done && state === 'ride' ? c : null; };
  function ringLights(put) { // lamps afloat around the ring, and a pillar of light over its middle
    const c = ringNow(); if (!c || Math.hypot(c.x - sim.x, c.z - sim.z) > 1600) return; const hue = LIGHT[0], n = 44, on = c.open ? 1 : .45 + .35 * Math.sin(time * 5);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + time * .03, x = c.x + Math.cos(a) * c.r, z = c.z + Math.sin(a) * c.r; put(x, sim.sea.under(x, z).y + 1.4, z, 3.2, hue, 1.3 * on, 1, 0); }
    const y = sim.sea.under(c.x, c.z).y, big = 1 + Math.hypot(c.x - sim.x, c.z - sim.z) / 300; for (let i = 0; i < 14; i++) put(c.x, y + 6 + i * 7, c.z, 5 * big, hue, on * (1 - i / 15) * .8, 1, 0);
  }

  // clock, call, table, names
  const tags = new Map(), secs = s => Math.floor(Math.max(0, s) / 60) + ':' + String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0'); let slowHud = 1;
  function roomHud(dt) {
    if (!net.match.round) return; const m = net.match, c = ringNow(), me = net.room.me.id;
    for (const [id, g] of m.ghosts) { let t = tags.get(id); if (!t) { t = document.createElement('div'); t.className = 'label'; $('tags').append(t); tags.set(id, t); } const p = net.room.peers.get(id), b = net.bodies.get(id); let on = !!(p && b && g.shown && g.far < 1400); if (on) { on = place(t, V.add(b.pos && g.far < 900 ? b.pos : [g.x, g.y, g.z], [0, 3.2 + g.far * .012, 0])); if (t.textContent !== p.name) t.textContent = p.name; t.style.setProperty('--c', COLORS[p.color]); } t.style.opacity = on ? 1 : 0; }
    if (c) { const far = Math.hypot(c.x - sim.x, c.z - sim.z); point(hud.goal, [c.x, 22, c.z]); hud.goalD.textContent = far > c.r ? Math.round((far - c.r) / 10) * 10 + ' m' : ''; } hud.goal.style.opacity = c && Math.hypot(c.x - sim.x, c.z - sim.z) > c.r ? 1 : 0;
    const wait = m.next ? m.next.start - m.now() : Infinity, tick = wait < 4 ? Math.ceil(wait) : m.left < 5 ? Math.ceil(m.left) : 0; if (tick !== net.count) { net.count = tick; if (tick > 0) audio.hit({ type: 'count' }); }
    if ((slowHud += dt) < .2) return; slowHud = 0;
    $('clock').textContent = m.round.warm ? (m.next ? 'Match starts in ' + Math.max(1, Math.ceil(wait)) : 'Warm-up') : secs(Math.ceil(m.left)); $('clock').classList.toggle('low', m.left < 30);
    { const L = sim.level.seas.length, to = SPAN - sim.t % SPAN, i = seaAt(sim.t, L, sim.sea.loop), k = seaAt(sim.t + to + SPAN / 2, L, sim.sea.loop).a, s = to < 8 && k !== i.a ? `${LOOKS[k].name} in ${Math.ceil(to)}` : LOOKS[dressed].name; if ($('seaN').textContent !== s) $('seaN').textContent = s; $('seaN').classList.toggle('soon', to < 8 && k !== i.a); }
    let h = '', p = ''; if (c) { h = c.name; p = !c.open ? `Opens in ${Math.ceil(c.wait)} s. ${c.how}.` : c.kind === 'beacon' ? (m.inside ? `${m.inside} inside, +${120 * m.inside} a second. ` : '') + `${Math.ceil(c.left)} s left` : c.kind === 'rush' ? `${sim.rush.length} left, ${Math.ceil(c.left)} s` : (m.bests.has(me) ? `Your best ${m.bests.get(me).toLocaleString('en')}. ` : c.how + '. ') + `${Math.ceil(c.left)} s left`; if (net.called !== c.n) { net.called = c.n; audio.hit({ type: 'call' }); } }
    $('callN').textContent = h; $('callT').textContent = p; $('call').classList.toggle('on', !!c); $('call').classList.toggle('open', !!(c && c.open)); rows($('board'), m.table());
  }
  // Exactly where p is, or not at all.
  function place(el, p) { const c = cam.now, d = V.sub(p, c.pos), z = V.dot(d, c.f); if (z < 1) return false; const k = 1 / Math.tan(c.fov / 2), x = V.dot(d, c.r) * k * innerHeight / innerWidth / z, y = V.dot(d, c.u) * k / z; if (Math.abs(x) > 1 || Math.abs(y) > 1) return false; el.style.transform = `translate(${(x * .5 + .5) * innerWidth}px,${(.5 - y * .5) * innerHeight}px) translate(-50%,-100%)`; return true; }
  function rows(ul, T, big) { // one line for each rider, only touched where something changed
    while (ul.children.length > T.length) ul.lastChild.remove(); while (ul.children.length < T.length) { const li = document.createElement('li'); li.innerHTML = '<i></i><span></span><b></b>'; ul.append(li); }
    T.forEach((q, i) => { const li = ul.children[i], [dot, n, s] = li.children, name = q.me ? (big ? q.name + ' (you)' : 'You') : q.name, sc = q.score === undefined ? '' : q.score.toLocaleString('en'); dot.style.background = COLORS[q.color]; if (n.textContent !== name) n.textContent = name; if (s.textContent !== sc) s.textContent = sc; li.className = (q.me ? 'me' : '') + (q.away ? ' away' : ''); });
  }

  // ---------- room screens ----------
  function together(invite, alone) { bank(); paused = false; body.classList.remove('paused'); audio.pause(false); net.code = invite || ''; setState('together'); begin(STORM, true, undefined, { loop: true, t: 188 }); sim.stacks = []; sim.embers = []; fx.wash = .5; body.classList.toggle('alone', !!alone); $('tH').textContent = alone ? 'Your rider' : invite ? "You're invited to ride" : 'Ride together'; $('tBack').textContent = alone ? 'Done' : 'Back'; $('tBack').className = alone ? 'go' : 'link'; for (const q of document.querySelectorAll('.pick input:checked')) q.parentNode.scrollIntoView({ block: 'nearest', inline: 'center' }); $('tNote').textContent = !NET.relay && !NET.ice && !invite ? 'Quick play is closed for now. Private rooms are open.' : ''; $('quick').hidden = !!invite; $('make').hidden = !!invite; $('join').hidden = !invite; $('ipQuick').hidden = !!invite; $('quick').disabled = !NET.relay && !NET.ice; $(alone ? 'tBack' : invite ? 'join' : $('quick').disabled ? 'make' : 'quick').focus({ preventScroll: true }); $('together').scrollTop = 0; }
  const leaderName = () => { const h = net.match.host; return h ? h.id === net.room.me.id ? 'you' : h.name : ''; };
  function lobby() {
    const m = net.match, r = net.room; if (!m) return; const lead = m.leads, wait = m.next ? Math.max(1, Math.ceil(m.next.start - m.now())) : 0; $('lH').textContent = net.quick ? 'Finding riders' : 'Your room'; $('share').hidden = $('crew').hidden = net.quick; if (!net.quick) { const u = location.href.split('#')[0] + '#ride=' + net.code; if ($('link').value !== u) $('link').value = u; rows($('crew'), r.crew().map(q => ({ ...q, me: q.id === r.me.id })), true); }
    $('start').hidden = net.quick || !lead || !!wait; $('lNote').textContent = net.note || (wait ? `Starting in ${wait}` : net.quick ? 'You ride as soon as the room answers.' : !r.me.joined ? (performance.now() - net.since > 9000 ? 'Nobody is here yet. Keep this open, and you join as soon as someone arrives.' : 'Looking for the others.') : lead ? (r.peers.size ? 'Start when everyone is here. Friends can still join later.' : 'Send the link to your friends. Seven can join you.') : `Waiting for ${leaderName()} to start.`);
  }
  function podium() { const m = net.match; m.finish(sim.score); m.mine.score = Math.round(sim.score); paused = false; body.classList.remove('paused'); setState('over'); $('why').textContent = "Time's up"; $('back').textContent = 'Leave'; $('sum').innerHTML = tally(sim.stats); $('overMarks').innerHTML = ''; bot = new Bot(5); audio.hit({ type: 'goal' }); ranks(); net.endAt = performance.now(); $('why').focus({ preventScroll: true }); } // not a button: a thumb is probably still on Space
  function ranks() {
    const m = net.match; if (!m) return; const T = m.table(), i = T.findIndex(q => q.me), wait = m.next ? Math.max(0, Math.ceil(m.next.start - m.now())) : 0; $('final').textContent = T[i].score.toLocaleString('en');
    $('bestline').textContent = T.length < 2 ? 'You rode alone this time' : i === 0 ? 'You won' : ['', 'Second', 'Third'][i] ? `${['', 'Second', 'Third'][i]} of ${T.length}` : `${i + 1}th of ${T.length}`; rows($('ranks'), T, true); $('again').hidden = net.quick || !m.leads || !!m.next; $('nextline').textContent = wait ? `Next match in ${wait} s` : net.quick ? '' : m.leads ? '' : `Waiting for ${leaderName()} to start the next one.`;
  }
  const FULL = document.documentElement, canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled), isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  function fullscreen() { if (!canFull) return; const p = isFull() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : (FULL.requestFullscreen || FULL.webkitRequestFullscreen).call(FULL); if (p && p.catch) p.catch(() => {}); }
  function wardrobe() {
    const say = q => { $('wearNote').textContent = q.note ? `${q.name}. ${q.note}` : q.name + ' flame.'; };
    for (const kind in SHELF) { const box = $('pick-' + kind); for (const q of SHELF[kind]) {
      const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span'); i.type = 'radio'; i.name = kind; i.value = q.id; i.checked = mine[kind] === q.id; s.textContent = q.name; if (q.color) { s.className = 'fire'; s.style.setProperty('--c', q.color); }
      i.onchange = () => { mine = wearable({ ...mine, [kind]: q.id }); store.set('wear', mine); say(q); l.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' }); }; l.append(i, s); box.append(l); } }
    say(SHELF.rider[shelfAt('rider', mine.rider)]); const T = $('together');
    T.addEventListener('pointerdown', e => { if (e.target !== T) return; turn.held = e.pointerId; turn.x = e.clientX; T.setPointerCapture(e.pointerId); });
    T.addEventListener('pointermove', e => { if (e.pointerId !== turn.held) return; const d = (e.clientX - turn.x) * .009; turn.x = e.clientX; turn.yaw += d; turn.v = clamp(d * 45, -5, 5); }); for (const t of ['pointerup', 'pointercancel']) T.addEventListener(t, e => { if (e.pointerId === turn.held) turn.held = null; });
  }
  function wireRoom() {
    wardrobe(); $('wearBtn').onclick = () => together('', true);
    $('name').value = store.get('name', '') || someName(Math.random); $('togetherBtn').onclick = () => together(); $('quick').onclick = () => { net.tries = 0; enter(true); }; $('make').onclick = () => { const c = newCode(); store.set('made', c); enter(false, c, true); }; $('join').onclick = () => enter(false, net.code, net.code === store.get('made', '')); $('start').onclick = () => net.match && net.match.start(); $('tBack').onclick = $('lBack').onclick = menu; $('leave').onclick = menu; $('map').onclick = e => { bigMap(!mapBig); e.currentTarget.blur(); };
    $('copy').onclick = async () => { const f = $('link'); try { await navigator.clipboard.writeText(f.value); } catch { f.select(); document.execCommand('copy'); } $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1600); };
    for (const b of document.querySelectorAll('.full')) { b.hidden = !canFull; b.onclick = () => { fullscreen(); b.blur(); }; } for (const t of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(t, () => { for (const b of document.querySelectorAll('.full')) b.textContent = isFull() ? 'Exit full screen' : 'Full screen'; });
    const invited = () => { const c = (location.hash.match(/^#ride=(.+)$/) || [])[1]; if (c && okCode(c) && !(net.room && net.code === c)) { leaveRoom(); history.replaceState(null, '', '#ride=' + c); together(c); } }; addEventListener('hashchange', invited); invited(); addEventListener('pagehide', leaveRoom);
  }

  // Distant lightning, as a slow bloom rather than a strobe, and its thunder after it. None for those who asked for less motion.
  function weather(dt) {
    if (look.storm < .5) { fx.flash = 0; return; } fx.bolt -= dt; if (fx.bolt < 0) { fx.bolt = R(11, 26); fx.lit = calm ? 0 : R(.25, .55); fx.boom = R(1.2, 3); } fx.flash += ((fx.lit || 0) - fx.flash) * Math.min(1, dt * 14); fx.lit = Math.max(0, (fx.lit || 0) - dt * 1.1);
    if (fx.boom > 0 && (fx.boom -= dt) <= 0 && state === 'ride') audio.hit({ type: 'thunder', power: R(.5, 1) });
  }

  // ---------- loop ----------
  let last = performance.now(), prev = [0, 0], fresh = true, lastInput = {}, slowT = 0, fastT = 0, beat = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = Math.min(.05, (now - last) / 1000); last = now; gfx.resize(); beat += (raw - beat) * .12;
    if (!paused || net.match) advance(Math.abs(raw - beat) < .004 ? beat : raw, true);
    if (raw > .0215) { slowT += raw; fastT = 0; } else { fastT += raw; slowT = Math.max(0, slowT - raw * .5); } // trade resolution for frame rate
    if (slowT > 1.2 && gfx.scale > .55) { gfx.scale *= .86; slowT = 0; } else if (fastT > 12 && gfx.scale < 1 && raw < .0125) { gfx.scale = Math.min(1, gfx.scale * 1.1); fastT = 0; }
  }
  function advance(raw, render) {
    slow += (((sim.mode === 'air' && sim.airT > .5 && Math.abs(sim.vy) < 6) ? .78 : 1) - slow) * Math.min(1, raw * 5);
    const live = roomTick(raw); // true while we ride a sea that others are riding too: its clock is not ours to slow down
    if (live) slow = 1; const dt = live ? inStep(raw) : raw * slow, n = Math.max(1, Math.ceil(dt * 120)); time += dt;
    lastInput = bot ? null : readInput();
    if (state === 'together') { lastInput = STILL; parade(dt); } else for (let i = 0; i < n; i++) { const inp = bot ? bot.input(sim) : lastInput; if (bot) lastInput = inp; sim.step(dt / n, inp); if (sim.events.length) for (const e of sim.events.splice(0)) { handle(e); if (live) net.match.did(e, sim); } }
    if (live) net.match.play(sim, dt); if (sim.level.seas && dress() && state === 'ride') { audio.hit({ type: 'turn' }); toast(LOOKS[dressed].name, 0, 'big'); } weather(raw);
    density = .45 + .55 * gfx.scale; for (const q of rings) if (q.t >= 0) { q.t += dt; if (q.t > 2.6) q.t = -1; } spray(dt);
    fx.wet *= Math.exp(-raw * .75); fx.wash = Math.max(0, fx.wash - raw * (sim.mode === 'down' ? .25 : 1.5)); fx.fade = Math.min(1, fx.fade + raw * 1.2);
    const near = sim.surf.peel ? ss(45, -5, sim.surf.w) * (.35 + .65 * ss(2, 8, sim.surf.h)) : 0, spd = clamp(sim.speed() / 48, 0, 1);
    audio.update({ speed: spd, near, tube: sim.inTube ? 1 : 0, air: sim.mode === 'air' ? 1 : 0, carve: Math.abs(sim.turn), level: state === 'ride' ? clamp(.2 + spd * .4 + near * .15 + sim.mult / 16 + look.loud, 0, 1) : .2 });
    if (state === 'ride') drawHud(raw);
    if (render) draw(dt);
  }
  function ringData() { rings.forEach((q, i) => { ringU[i * 4] = q.x; ringU[i * 4 + 1] = q.m; ringU[i * 4 + 2] = q.t; ringU[i * 4 + 3] = q.p; }); return ringU; }
  function draw(dt) {
    const rider = pose(dt, sim, who, keys.c, lastInput.charge), c = camera(dt), l = look, fl = 1 + fx.flash, k = fx.flash > .01 ? { ...l.c, zen: V.mul(l.c.zen, fl * fl), mid: V.mul(l.c.mid, fl * fl), hor: V.mul(l.c.hor, fl), moonCol: V.mul(l.c.moonCol, fl) } : l.c, riders = [rider, ...pals(dt)], here = [sim.x, sim.surf.m - sim.drift];
    if (net.room && sim.level.room) rider.uCloth = cloth(net.room.me.color); clothe(rider, mine); if (gfx.cast[rider.skin]?.drawn) lastSkin = rider.skin; rider.last = lastSkin;
    const jump = fresh || Math.hypot(here[0] - prev[0], here[1] - prev[1]) > 5, on = sim.mode === 'ride' && !jump, seg = jump ? [...here, ...here] : [...prev, ...here]; prev = here; fresh = sim.mode !== 'ride';
    gfx.draw({
      env: { uTime: time, uSeaT: sim.sea.t, uMoon: l.moonDir, uMoonCol: k.moonCol, uMoonSize: l.size, uZen: k.zen, uMid: k.mid, uHor: k.hor, uDeep: k.deep, uScat: k.scat, uGlow: k.glow, uLamp: k.lamp, uFlame: fire(mine), uDay: l.day, uStorm: l.storm, uVeil: l.veil, uLampI: l.lampI * (.35 + sim.glow / 100 * .9 + sim.flare * .7) * (1 + .06 * Math.sin(time * 13) * Math.sin(time * 7.3)) * (sim.mode === 'down' ? .3 : 1) },
      cam: c, sea: sim.sea, riders, warm: state === 'together' || state === 'lobby' || state === 'over' ? SHELF.rider.length : 0, rocks: layRocks(), sprites: fillSprites(),
      ocean: { uRider: [sim.x, sim.mode === 'air' ? -50 : sim.y, sim.z], uLampPos: who.lampPos, uRough: l.rough + sim.sea.chop * .35, uDrift: sim.drift, uWakeC: here, uFlare: sim.flare, uFocus: [who.pos[0], who.pos[1] + .9, who.pos[2]], uCut: cam.cut, uRing: ringData(), uStk: stk, uStkY: stkY }, dust: (1 - l.day) * (state === 'menu' ? .8 : 1), rain: l.storm * (1 - cam.tube),
      wake: dt > 0 ? { uDt: dt, uSeg: seg, uPower: on ? Math.min(1, .55 + Math.abs(sim.turn) * .4) : 0, uGlowP: on ? 1 : 0 } : null,
      post: { uWet: fx.wet, uWash: Math.min(1.2, fx.wash), uWashCol: V.mul(mist, lerp(state === 'menu' ? .8 : 1.7, 1, l.day)), uRush: fx.rush, uSat: l.sat, uFade: fx.fade, uShadow: k.shadow, uKnee: l.knee, uBloomK: l.bloomK, uRayK: l.rayK, uVig: l.vig },
    });
  }

  // ---------- wire up ----------
  $('levels').innerHTML = SEAS.map((l, i) => `<li><button id="l${i}" type="button"><span class="nm">${l.name}</span><span class="nt">${l.note}</span><span class="pips"></span><span class="best"></span></button></li>`).join('');
  SEAS.forEach((l, i) => { const b = $('l' + i); b.onclick = () => ride(i); b.onpointerenter = e => e.pointerType === 'mouse' && choose(i); b.onfocus = () => state === 'menu' && choose(i); });
  $('go').onclick = () => ride(sel); $('again').onclick = () => net.match ? net.match.start() : ride(sel); $('back').onclick = menu; $('resume').onclick = () => pause(false); $('restart').onclick = () => { audio.pause(false); ride(sel); }; $('quit').onclick = () => { audio.pause(false); menu(); };
  $('end').onclick = finish; $('mute').onclick = () => setMute(!audio.muted); $('pauseBtn').onclick = () => pause(true);
  setMute(store.get('mute', false)); begin(sel, true); setState('menu'); paint(); wireRoom();
  addEventListener('pagehide', bank);
  window.TIDELAMP = { get sim() { return sim; }, ride, menu, advance, gfx, fx, cam, who, net, enter, setBot: b => { bot = b; }, turn, look: () => look, wears: w => { mine = wearable({ ...mine, ...w }); }, wardrobe: t => { together('', true); if (t !== undefined) { sim.t = sim.sea.t = t; } }, beginAt: t => { setState('ride'); begin(STORM, true, 11, { t: t - 5 }); }, freeze: () => { paused = true; }, Bot };
  requestAnimationFrame(t => { last = t; frame(t); });
})();
