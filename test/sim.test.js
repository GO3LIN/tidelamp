const test = require('node:test');
const assert = require('node:assert');
const { Sea } = require('../js/wave.js');
const { Sim, Bot, LEVELS } = require('../js/sim.js');
const NONE = { steer: 0, pitch: 0, charge: false, stall: false, flare: false };
const DT = 1 / 120;
const drive = (sim, secs, control, each) => { const end = sim.t + secs; while (sim.t < end) { sim.step(DT, control(sim)); const ev = sim.events.splice(0); if (each) each(sim, ev); } return sim; };

test('rows of waves join up without a seam', () => {
  LEVELS.forEach(l => { const sea = new Sea(l, 5); for (sea.t = 0; sea.t < 60; sea.t += 3.7) for (let k = -3; k < 3; k++) for (let x = -900; x < 900; x += 37) {
    const a = sea.at(k, x, 16), b = sea.at(k + 1, x, 0);
    assert.ok(Math.abs(a.y - b.y) < 0.02 && Math.abs(a.z - b.z) < 1e-6 && Math.abs(a.m - b.m) < 1e-6, `row ${k} x ${x}`);
  } });
});

test('the water is continuous along the rows and through time', () => {
  LEVELS.forEach(l => { const sea = new Sea(l, 9); for (let k = 0; k < 6; k++) for (let x = -500; x < 500; x += 1.3) for (const s of [3, 6, 9, 12, 14.5]) {
    sea.t = 20 + k * 5; const a = sea.at(k, x, s), b = sea.at(k, x + 0.05, s); sea.t += 1 / 120; const c = sea.at(k, x, s);
    assert.ok(Math.hypot(a.y - b.y, a.z - b.z) < 0.15, `along ${k},${x},${s}`); assert.ok(Math.hypot(a.y - c.y, a.z - c.z) < 0.45, `time ${k},${x},${s}`);
  } });
});

test('peaks actually break, and tubes open', () => {
  LEVELS.forEach(l => { const sea = new Sea(l, 2); let tubes = 0, foam = 0, n = 0; for (sea.t = 0; sea.t < 60; sea.t += 2) for (let k = 0; k < 8; k++) for (let x = 0; x < 840; x += 6) { const p = sea.local(k, x); n++; if (p.ph > 1.7 && p.ph < 2.4 && p.h > 4) tubes++; if (p.ph > 2.6) foam++; } assert.ok(tubes / n > 0.02, `${l.name} tube ${tubes / n}`); assert.ok(foam / n < 0.4, `${l.name} foam ${foam / n}`); });
});

test('doing nothing never ends the ride or gets stuck, and still crosses waves', () => {
  LEVELS.forEach((l, i) => { let waves = 0, n = 10; for (let q = 0; q < n; q++) { const s = drive(new Sim(i, 4 + q), 60, () => NONE); assert.equal(s.mode === 'over', false); assert.ok(s.stats.dist > 700, `${l.name} sea ${q} moved ${s.stats.dist.toFixed(0)} m`); waves += s.stats.waves; } assert.ok(waves / n >= 4, `${l.name} crossed ${waves / n}`); });
});

test('a rider goes fast, hops wave to wave and stays on top of the water', () => {
  LEVELS.forEach((l, i) => {
    let waves = 0, airs = 0, lit = 0, dist = 0, peak = 0, falls = 0, tall = 0, n = 6;
    for (let q = 1; q <= n; q++) { const bot = new Bot(q), s = drive(new Sim(i, q), 90, z => bot.input(z), (z, ev) => {
      assert.ok(Number.isFinite(z.x + z.y + z.z + z.v + z.score)); falls += ev.filter(e => e.type === 'fall').length; tall = Math.max(tall, z.y);
      if (z.mode === 'air') assert.ok(z.y > z.sea.under(z.x, z.z).y - 1.5, 'under water in the air');
    }); waves += s.stats.waves; airs += s.stats.airs; lit += s.stats.lit; dist += s.stats.dist; peak = Math.max(peak, s.stats.kmh); }
    console.log(`  ${l.name}: per 90 s: ${(waves / n).toFixed(0)} waves, ${(airs / n).toFixed(0)} airs, ${(lit / n).toFixed(1)} stacks, ${(dist / n / 1000).toFixed(2)} km, ${(falls / n).toFixed(1)} falls; top ${peak.toFixed(0)} km/h, highest ${tall.toFixed(0)} m`);
    assert.ok(waves / n > 8); assert.ok(airs / n > 5); assert.ok(lit / n > 2); assert.ok(dist / n / 90 > 18, 'fast'); assert.ok(peak > 120); assert.ok(tall < 70);
  });
});

test('the tube holds a rider who slips into it', () => {
  LEVELS.forEach((l, i) => { let best = 0; for (let q = 0; q < 8 && best < 2; q++) { const s = new Sim(i, 40 + q); find: for (let k = -4; k < 4; k++) for (let x = -400; x < 400; x += 4) { const p = s.sea.local(k, x); if (p.ph > 1.8 && p.ph < 2.0 && p.h > 4 && p.peel) { s.k = k; s.x = x; s.s = 12.2; s.a = p.dx > 0 ? 0 : Math.PI; s.v = p.peel; s.sync(); drive(s, 6, () => NONE); best = Math.max(best, s.stats.tube); break find; } } } assert.ok(best > 2, `${l.name} ${best}`); });
});

test('a fall costs about a second and the ride goes on', () => { const s = new Sim(0, 1); s.fall('test'); drive(s, 1.3, () => NONE); assert.equal(s.mode, 'ride'); assert.ok(s.v > 10); });
