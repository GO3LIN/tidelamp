const test = require('node:test');
const assert = require('node:assert');
const { Sea, LX } = require('../js/wave.js');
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
  LEVELS.forEach((l, i) => { let waves = 0, n = 10; for (let q = 0; q < n; q++) { const s = drive(new Sim(i, 4 + q), 60, () => NONE); assert.equal(s.mode === 'over', false); assert.ok(s.stats.dist > 700, `${l.name} sea ${q} moved ${s.stats.dist.toFixed(0)} m`); waves += s.stats.waves; } assert.ok(waves / n >= 4 * Math.min(1, 146 / l.gap), `${l.name} crossed ${waves / n}`); });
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

test('waves come in many sizes, and about one rise in ten is huge', () => {
  LEVELS.flatMap(l => l.seas ? l.seas.map((q, i) => ({ name: l.name + ' ' + i, H: [q.lo, q.hi], huge: q.huge, gap: l.gap, chop: q.chop })) : l).forEach(l => { const sea = new Sea(l, 3), sizes = []; let changed = 0;
    for (let k = 0; k < 20; k++) for (let j = 0; j < 10; j++) { const seen = new Set(); for (sea.t = 0; sea.t < 600; sea.t += 45) { const z = sea.peak(k, j)[5]; sizes.push(z); seen.add(z.toFixed(2)); } if (seen.size > 5) changed++; }
    const [lo, hi] = l.H, big = sizes.filter(z => z > hi * 1.2), q = big.length / sizes.length; assert.ok(changed > 190, `${l.name} peaks change size: ${changed}`); assert.ok(q > 0.05 && q < 0.16, `${l.name} huge ${q}`);
    assert.ok(big.every(z => Math.abs(z / l.huge - 1) < 0.11)); assert.ok(sizes.every(z => z >= lo)); assert.ok(sizes.filter(z => z < (lo + hi) / 2).length > sizes.length * 0.4, 'plenty of small ones');
    let tall = 0; for (sea.t = 0; sea.t < 200; sea.t += 3) for (let k = 0; k < 20; k++) for (let x = 0; x < 2000; x += 40) tall = Math.max(tall, sea.at(k, x, 6).y); assert.ok(tall > l.huge * 0.9, `${l.name} tallest ${tall}`);
  });
});

test('even a giant stays inside its own row and never folds back on itself behind', () => {
  LEVELS.forEach(l => { const sea = new Sea(l, 1); for (const h of [l.H[0], l.H[1], l.huge * 1.1]) for (let ph = 0; ph <= 3; ph += 0.1) { let was = -1e9; for (let s = 0; s <= 16; s += 0.05) {
    const z = sea.pt({ ph, h }, s)[0]; assert.ok(Math.abs(z) <= sea.B + 1e-9, `${l.name} h ${h} s ${s} z ${z}`); if (s <= 6 || s > 14.5) assert.ok(z > was, `${l.name} h ${h} ph ${ph} s ${s}`); was = z; } } });
});

// Drop a rider into tubes as they open, with no rocks in the way, and leave it alone.
const tubes = (i, n) => { const out = []; for (let q = 0; q < n; q++) { const s = new Sim(i, 100 + q); s.world = () => {}; s.t = q * 7.3; let found = false;
  for (let t = 0; t < 80 && !found; t++) { s.t += 0.5; s.sea.t = s.t; find: for (let k = -4; k < 4; k++) for (let x = -700; x < 700; x += 3) { const p = s.sea.local(k, x); if (p.ph > 1.8 && p.ph < 2 && p.h > 3 && p.peel && p.w > -8 && Math.abs(p.dx) < 14) { // w: opening, not one that is falling in
    const j = Math.floor((x - p.r.shift) / LX), size = s.sea.peak(k, j)[5]; s.k = k; s.x = x; s.s = 12.2; s.a = p.dx > 0 ? 0 : Math.PI; s.v = p.peel; s.sync(); let was = false, T = 0; const end = s.t + 60;
    while (s.t < end) { s.step(DT, NONE); if (s.inTube) { was = true; T = s.tubeT; } else if (was) break; } out.push([size, T]); found = true; break find; } } } } return out; };

test('tubes last longer than they used to, and longest on the biggest waves', () => {
  LEVELS.forEach((l, i) => { const all = tubes(i, 80), avg = a => a.reduce((q, o) => q + o[1], 0) / a.length, mid = (l.H[0] + l.H[1]) / 2, small = all.filter(o => o[0] < mid), big = all.filter(o => o[0] > l.H[1] * 1.2);
    console.log(`  ${l.name}: tube ${avg(small).toFixed(1)} s small (${small.length}), ${avg(big).toFixed(1)} s huge (${big.length}), shortest ${Math.min(...all.map(o => o[1])).toFixed(1)} s`);
    assert.ok(small.length > 5 && big.length > 2); assert.ok(avg(small) > 10.5); assert.ok(all.every(o => o[1] > 9)); assert.ok(avg(big) > 19); if (l.H[0] < 10) assert.ok(avg(big) > avg(small) * 1.3); else assert.ok(avg(small) > 17, 'where every wave is huge, every tube is long'); });
});

// Land a jump that has already turned this far.
const landing = (yaw, flip, mult) => { const s = new Sim(0, 1); s.glow = 0; s.mult = mult || 1; s.mode = 'air'; s.airT = 1.5; s.yaw = yaw; s.flip = flip; s.y0 = s.y; s.apex = s.y + 6; s.vx = 10; s.vz = -15; s.vy = -8; s.events = []; s.land(); return s; };

test('harder tricks put more in the lamp', () => {
  const T = Math.PI * 2, float = landing(0, 0).glow, spin = landing(T, 0).glow, tumble = landing(0, T).glow, big = landing(T * 2, T * 2).glow;
  assert.ok(float >= 6 && float < 12, `float ${float}`); assert.ok(spin > 17 && spin < 23, `360 ${spin}`); assert.ok(tumble > spin); assert.equal(big, 45);
  assert.equal(landing(T, 0, 10).glow, spin, 'the multiplier is for score only');
  assert.equal(landing(T / 4, 0).glow, 0, 'a fall gives nothing');
  const s = landing(0, 0); s.glow = 0; s.trick('Top turn', 300, 8); assert.equal(s.glow, 8); s.glow = 95; s.trick('360', 900, 20); assert.equal(s.glow, 100); assert.equal(s.events.at(-1).power, 20);
});

// Meet the unbroken shoulder of raised giants head on. Returns how many were flown off, and how hard.
const climb = (i, v, flare) => { let flew = 0, up = 0, n = 0; for (let q = 0; q < 30; q++) { const s = new Sim(i, q); s.world = () => {}; find: for (let t = 0; t < 300; t += 3) { s.t = s.sea.t = t; for (let k = -3; k < 3; k++) for (let j = -3; j < 3; j++) {
  const p = s.sea.peak(k, j); if (p[5] < s.level.H[1] * 1.2 || p[1] < (p[5] - s.sea.row(k).low) * 0.95) continue; n++; s.k = k; s.x = (j + 0.5) * LX + s.sea.row(k).shift + p[0] + 25 * p[3]; s.s = 14.9; s.a = -Math.PI / 2; s.v = v; s.glow = 100; s.sync();
  for (const end = s.t + 12; s.t < end;) { s.step(DT, { ...NONE, flare }); if (s.mode === 'air' && s.vy > 2) { flew++; up += s.vy; break; } if (s.k < k || (s.k === k && s.s < 4)) break; } break find; } } } return { share: flew / n, up: up / flew }; };

test('a giant takes speed or lamp to fly off', () => {
  LEVELS.forEach((l, i) => { const slow = climb(i, 12, false), fast = climb(i, 38, false), lamp = climb(i, 23, true); const more = l.cruise ? 1.4 : 1.8; if (l.cruise) console.log(`  ${l.name} giants: slow ${(slow.share * 100).toFixed(0)}% off the top at ${slow.up.toFixed(1)} m/s, fast ${fast.up.toFixed(1)}, lamp ${lamp.up.toFixed(1)}`);
    assert.equal(fast.share, 1); assert.equal(lamp.share, 1); assert.ok(lamp.up > slow.up * more && fast.up > slow.up * more, l.name); });
  assert.ok(climb(2, 12, false).share < 0.7, 'the tallest turn a slow rider back');
});

test('steering inside a tube does not feed the rider to the foam', () => {
  const run = (i, q, steer) => { const s = new Sim(i, 300 + q); s.world = () => {}; for (let t = 0; t < 80; t++) { s.t += 0.5; s.sea.t = s.t; for (let k = -4; k < 4; k++) for (let x = -700; x < 700; x += 3) { const p = s.sea.local(k, x); if (!(p.ph > 1.8 && p.ph < 2 && p.h > 3 && p.peel && Math.abs(p.dx) < 14)) continue;
    s.k = k; s.x = x; s.s = 12.2; s.a = p.dx > 0 ? 0 : Math.PI; s.v = p.peel; s.sync(); const t0 = s.t, side = p.dx > 0 ? 1 : -1; let was = false; while (s.t < t0 + 40) { s.step(DT, { ...NONE, steer: s.t < t0 + 4 ? 0 : steer(s.t, side) }); if (s.events.splice(0).some(e => e.type === 'spat')) return 1; if (s.inTube) was = true; else if (was) return 0; } return 0; } } return 0; };
  const count = steer => { let n = 0; for (let i = 0; i < 3; i++) for (let q = 0; q < 30; q++) n += run(i, q, steer); return n; };
  const lock = count((t, side) => side), weave = count(t => 0.6 * Math.sin(t * 3)), taps = count((t, side) => t % 1.5 < 0.2 ? side : 0); console.log(`  swallowed of 90: weaving ${weave}, tapping up ${taps}, full lock ${lock}`);
  assert.ok(weave <= 2 && taps <= 2); assert.ok(lock < 30, 'full lock turns right round into the foam, which is fair, but only sometimes');
});

test('a sea joined late is the same sea', () => {
  const i = LEVELS.findIndex(l => l.room), a = new Sim(i, 77), b = new Sim(i, 77, { t: 100, x: 300, k: -2 }); drive(a, 100, () => NONE); a.jump(100);
  for (let k = -3; k < 3; k++) for (let x = -500; x < 500; x += 50) for (const s of [2, 8, 13]) assert.equal(a.sea.at(k, x, s).y, b.sea.at(k, x, s).y);
  assert.equal(b.k, -2); assert.equal(b.x, 300); assert.equal(b.t, 100); a.survey(true); const near = b.stacks.filter(q => a.stacks.some(o => o.id === q.id && o.x === q.x && o.zw === q.zw)); assert.ok(near.length > 20, 'the same stacks');
  a.jump(160); drive(a, 5, () => NONE); assert.ok(Number.isFinite(a.y) && Math.abs(a.t - 165) < 0.1);
  const s = b.stacks[0]; b.light(s.id); assert.equal(s.lit, true); assert.equal(b.score, 0); assert.equal(b.stats.lit, 0);
});

test('a shared ember pays once', () => { const s = new Sim(4, 3); s.rush = [{ x: s.x, k: s.k, s: s.s, lift: 0, seed: 0, gold: 5 }]; s.pickups(); s.pickups(); assert.equal(s.score, 400); assert.equal(s.rush.length, 0); assert.equal(s.events.filter(e => e.gold === 5).length, 1); });

test('Bluewater has only huge waves, and they still carry a rider over', () => {
  const i = LEVELS.findIndex(l => l.id === 'bluewater'), sea = new Sea(LEVELS[i], 4), n = []; for (sea.t = 0; sea.t < 400; sea.t += 20) for (let k = 0; k < 20; k++) for (let j = 0; j < 8; j++) n.push(sea.peak(k, j)[5]);
  assert.ok(Math.min(...n) >= 15); assert.ok(Math.max(...n) > 30 && Math.max(...n) < 35.5);
  const s = new Sim(i, 5); assert.ok(s.stacks.length > 3 && s.stacks.every(q => q.h > 36), 'stacks stand clear of the crests');
  let waves = 0; for (let q = 0; q < 10; q++) waves += drive(new Sim(i, 60 + q), 60, () => NONE).stats.waves; console.log(`  hands off for 60 s: ${waves / 10} giants crossed`); assert.ok(waves / 10 >= 3);
});

const { seaAt, SPAN } = require('../js/wave.js');
const ROOM = LEVELS.findIndex(l => l.room);
test('a match goes through five seas and ends in the storm', () => {
  assert.equal(SPAN * LEVELS[ROOM].seas.length, 300); const at = t => seaAt(t, 5, false);
  for (let i = 0; i < 5; i++) assert.deepEqual(at(i * 60 + 30), { a: i, b: i, m: 0 }); assert.deepEqual(at(-3), { a: 0, b: 0, m: 0 }); assert.deepEqual(at(299), { a: 4, b: 4, m: 0 }); assert.deepEqual(at(900), { a: 4, b: 4, m: 0 });
  const q = at(60); assert.equal(q.a, 0); assert.equal(q.b, 1); assert.ok(Math.abs(q.m - .5) < 1e-9); assert.ok(at(58).m < .2 && at(62).m > .8);
  const r = seaAt(300, 5, true); assert.equal(r.a, 4); assert.equal(r.b, 0); assert.equal(seaAt(330, 5, true).a, 0);
});
test('the sea never jumps when it changes, and the last minute has the biggest waves', () => {
  const s = new Sim(ROOM, 11), top = [0, 0, 0, 0, 0], sum = [0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0]; let worst = 0;
  for (let k = -8; k < 8; k++) for (let j = -6; j < 6; j++) { let was = null, size = 0; for (let t = 0; t < 300; t += .5) { s.sea.t = t; const p = s.sea.peak(k, j), h = p[1]; if (was !== null) worst = Math.max(worst, Math.abs(h - was)); if (size && size !== p[5]) assert.ok(h < 0 && was < 0, 'a wave keeps its size until it is gone'); size = p[5]; was = h; const i = Math.min(4, t / 60 | 0); top[i] = Math.max(top[i], p[5]); sum[i] += p[5]; n[i]++; } }
  assert.ok(worst < 9, 'half a second moves a crest by ' + worst); assert.ok(sum.every((q, i) => q / n[i] > 17), sum.map((q, i) => q / n[i]).join()); assert.equal(top.indexOf(Math.max(...top)), 4); assert.ok(sum[4] / n[4] > sum[0] / n[0] + 2);
  let c = 0; for (let t = 50; t < 70; t += .02) { s.sea.t = t; const q = s.sea.chop; if (c) assert.ok(Math.abs(q - c) < .02); c = q; }
});
test('whoever arrives in the fourth minute finds the same waves', () => { const a = new Sim(ROOM, 5), b = new Sim(ROOM, 5, { t: 200, x: 40, k: 3 }); for (let t = 0; t < 200; t += 7) { a.sea.t = t; a.sea.peak(3, 0); } a.sea.t = 200; for (let k = -4; k < 5; k++) for (let j = -3; j < 3; j++) assert.deepEqual(a.sea.peak(k, j), b.sea.peak(k, j)); });
