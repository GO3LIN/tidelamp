const test = require('node:test');
const assert = require('node:assert');
const { Wave } = require('../js/wave.js');
const { Sim, Bot, LEVELS } = require('../js/sim.js');
const NONE = { steer: 0, pitch: 0, charge: false, stall: false };
const DT = 1 / 120;

function run(level, seed, secs, control) {
  const sim = new Sim(level, seed), ev = [];
  while (sim.t < secs && sim.mode !== 'over') { sim.step(DT, control(sim)); ev.push(...sim.events.splice(0)); }
  return { sim, ev };
}

test('the lip overhangs the wall only where the wave is breaking', () => {
  const w = new Wave(9, 0);
  const lead = u => w.at(u, 7).z - w.at(u, 11).z;
  assert.ok(lead(40) < 0.5, 'open face has no overhang');
  assert.ok(lead(-5) > 6, 'tube throws the lip well past the wall');
});

test('the surface has no jumps along or across the wave', () => {
  const w = new Wave(9, 1);
  for (let u = -60; u < 120; u += 0.5) for (let s = 5; s < 15; s += 0.25) {
    const a = w.at(u, s), b = w.at(u + 0.1, s), c = w.at(u, s + 0.02);
    assert.ok(Math.hypot(a.y - b.y, a.z - b.z) < 0.25, `along at ${u},${s}`);
    assert.ok(Math.hypot(a.y - c.y, a.z - c.z) < 0.6, `across at ${u},${s}`);
  }
});

test('standing still on the board is not enough to outrun the wave', () => {
  for (let l = 0; l < LEVELS.length; l++) {
    const { sim } = run(l, 3, 120, () => NONE);
    assert.equal(sim.mode, 'over', LEVELS[l].name);
    assert.ok(sim.t > 5, `${LEVELS[l].name} gives time to react (${sim.t.toFixed(1)}s)`);
  }
});

test('a rider who works the face lasts, scores, and gets airs', () => {
  for (let l = 0; l < LEVELS.length; l++) {
    let secs = 0, airs = 0, embers = 0, n = 12;
    for (let k = 1; k <= n; k++) {
      const bot = new Bot(k), { sim } = run(l, k, 120, s => bot.input(s));
      secs += sim.t; airs += sim.stats.airs; embers += sim.stats.embers;
      assert.ok(Number.isFinite(sim.score) && Number.isFinite(sim.x));
    }
    console.log(`  ${LEVELS[l].name}: mean ${(secs / n).toFixed(1)}s, airs ${(airs / n).toFixed(1)}, embers ${(embers / n).toFixed(1)}`);
    assert.ok(secs / n > 25, `${LEVELS[l].name} mean ride ${(secs / n).toFixed(1)}s`);
    assert.ok(airs > 0, 'some airs landed');
  }
});

test('glow buys a relight, and each one costs more', () => {
  const sim = new Sim(0, 1); sim.safe = 0; sim.glow = 60;
  sim.fall('test'); assert.equal(sim.saved, true);
  while (sim.mode === 'down') sim.step(DT, NONE);
  assert.equal(sim.mode, 'ride'); assert.ok(sim.glow < 20);
  sim.safe = 0; sim.glow = 60; sim.fall('test'); assert.equal(sim.saved, false);
  while (sim.mode === 'down') sim.step(DT, NONE);
  assert.equal(sim.mode, 'over');
});

test('stalling in the pocket reaches the tube', () => {
  const { ev } = run(0, 2, 40, s => ({ ...NONE, stall: s.surf.u > -4, steer: Math.max(-1, Math.min(1, (s.s - 12) * 0.8 - s.th * 1.5)) }));
  assert.ok(ev.some(e => e.type === 'tubeIn'));
});
