const test = require('node:test');
const assert = require('node:assert');
const M = require('../js/match.js');
const { Sim, Bot, LEVELS } = require('../js/sim.js');
const SEA = LEVELS.findIndex(l => l.room), GAP = LEVELS[SEA].gap;

// A room of riders in one process: a common real time, each with a clock of its own, and wires with a delay.
class World {
  constructor(o) { this.t = 1000; this.o = o || {}; this.riders = []; this.wire = []; this.seed = 1; }
  add(id, o) {
    const w = this, r = { id, log: [], skew: (o && o.skew) || 0, joined: w.riders.length + 1, name: id, color: 0, sim: null }; const crew = () => w.riders.map(q => ({ id: q.id, name: q.name, joined: q.joined, color: 0 })).sort((a, b) => a.joined - b.joined);
    const post = (to, m) => w.wire.push({ at: w.t + 0.04, from: id, to, m: JSON.parse(JSON.stringify(m)) });
    r.room = { get me() { return { id, joined: r.joined }; }, crew, send: post, cast: m => { for (const q of w.riders) if (q !== r) post(q.id, m); } };
    let s = w.seed++; r.m = new M.Match({ room: r.room, quick: w.o.quick !== false, local: () => w.t + r.skew, gap: GAP, rand: () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, on: (type, d) => { r.log.push([type, d, w.t]); if (type === 'round' && d) { r.sim = new Sim(SEA, d.seed, r.m.spawn()); r.bot = new Bot(7); } if (type === 'won' && d.prize) r.sim.score += d.prize; } });
    w.riders.push(r); for (const q of w.riders) if (q !== r) { q.m.joined(id); } return r;
  }
  drop(r) { this.riders = this.riders.filter(q => q !== r); for (const q of this.riders) q.m.parted(r.id); }
  run(secs, ride) {
    for (const end = this.t + secs; this.t < end;) { this.t += 1 / 30; for (const p of this.wire.filter(q => q.at <= this.t)) { const to = this.riders.find(q => q.id === p.to); if (to && this.riders.some(q => q.id === p.from)) to.m.hear(p.from, p.m); } this.wire = this.wire.filter(q => q.at > this.t);
      for (const r of this.riders) { r.m.tick(); if (!r.sim || !r.m.round) continue; if (ride) for (let i = 0; i < 4; i++) r.sim.step(1 / 120, r.bot.input(r.sim)); else { r.sim.t = r.m.seaT; } if (!r.m.over) { for (const e of r.sim.events.splice(0)) r.m.did(e, r.sim); r.m.play(r.sim, 1 / 30); } } }
  }
}

test('riders with clocks minutes apart agree on the time, the sea and the start', () => {
  const w = new World(), a = w.add('a'); w.run(3); assert.equal(a.m.round.warm, true, 'alone you ride at once');
  const b = w.add('b', { skew: 500 }), c = w.add('c', { skew: -90 }); w.run(3);
  for (const r of [b, c]) { assert.ok(Math.abs(r.m.now() - a.m.now()) < 0.03, 'one time'); assert.equal(r.m.round.seed, a.m.round.seed); assert.equal(r.m.next.start, a.m.next.start); }
  w.run(9); assert.equal(a.m.round.warm, false); assert.ok(a.m.round.seed === b.m.round.seed && b.m.round.seed === c.m.round.seed); assert.ok(Math.abs(b.m.left - a.m.left) < 0.05);
  const xs = w.riders.map(r => r.log.filter(l => l[0] === 'round').at(-1)).length; assert.equal(xs, 3);
});

test('a whole match: five challenges, one winner, and the next one follows by itself', () => {
  const w = new World(), a = w.add('a'), b = w.add('b'), seen = new Set(); let called = 0; w.run(12);
  const start = a.m.round.start; for (let i = 0; i < 296; i++) { w.run(1, true); for (const r of [a, b]) if (r.m.chal) { seen.add(r.id + r.m.chal.n); if (r === a) { called = r.m.chal.n + 1; if (b.m.chal && b.m.chal.n === a.m.chal.n) assert.deepEqual(a.m.chal, b.m.chal); const ring = a.m.ring(); assert.ok(Math.abs(ring.z / GAP - Math.round(ring.z / GAP)) < 1e-9); } } }
  assert.equal(called, 5); assert.equal(seen.size, 10, 'both saw all five'); w.run(8); assert.ok(a.m.over && b.m.over); a.m.finish(a.sim.score); b.m.finish(b.sim.score); w.run(1);
  const T = a.m.table(); assert.deepEqual(T.map(q => [q.id, q.score]), b.m.table().map(q => [q.id, q.score]), 'the same table for both'); assert.ok(T[0].score > 1000);
  w.run(20); assert.ok(a.m.round.start > start + 300); assert.equal(a.m.round.seed, b.m.round.seed); assert.equal(a.m.round.warm, false); assert.equal(a.m.lit.size < 5, true, 'a new sea has its own stacks');
});

test('a host who leaves changes nothing, in the countdown or in the match', () => {
  const w = new World(), a = w.add('a'), b = w.add('b', { skew: 77 }), c = w.add('c', { skew: 3 }); w.run(4); const next = { ...b.m.next }; assert.ok(next.start);
  w.drop(a); w.run(1); assert.deepEqual(b.m.next, next); w.run(8); assert.equal(b.m.round.seed, next.seed); assert.equal(c.m.round.seed, next.seed);
  w.run(100); const n = c.m.chal.n, before = c.m.left; w.drop(b); w.run(60); assert.equal(c.m.round.seed, next.seed); assert.ok(Math.abs(before - 60 - c.m.left) < 0.1); assert.ok(c.m.chal.n > n, 'challenges go on');
});

test('second rider gone before the start: no match, keep riding', () => { const w = new World(), a = w.add('a'), b = w.add('b'); w.run(5); assert.ok(a.m.next); const warm = a.m.round.seed; w.drop(b); w.run(12); assert.equal(a.m.next, null); assert.equal(a.m.round.seed, warm); assert.equal(a.m.round.warm, true); });

test('a private room waits for its host, then for a rematch', () => {
  const w = new World({ quick: false }), a = w.add('a'), b = w.add('b'); w.run(5); assert.equal(a.m.round, null); assert.equal(b.m.round, null); b.m.start(); w.run(1); assert.equal(a.m.next, null, 'only the host starts');
  a.m.start(); w.run(5); assert.equal(b.m.round.warm, false); a.m.start(); assert.equal(a.m.next, null, 'not twice'); w.run(330); assert.equal(a.m.next, null, 'no match by itself'); const was = a.m.round.seed; a.m.start(); w.run(5); assert.notEqual(b.m.round.seed, was);
});

test('a latecomer lands beside the others with the stacks already lit', () => {
  const w = new World(), a = w.add('a'); w.add('b'); w.run(12); w.run(60, true); assert.ok(a.m.lit.size > 0); const c = w.add('c', { skew: 40 }); w.run(3);
  assert.equal(c.m.round.seed, a.m.round.seed); assert.ok(Math.abs(c.m.seaT - a.m.seaT) < 0.05); assert.equal(c.m.lit.size, a.m.lit.size); w.run(1); const s = c.m.spawn(); assert.ok(Math.min(...[...c.m.ghosts.values()].map(g => Math.abs(g.snaps.at(-1).x + 7 - s.x))) < 1);
});

test('another rider is drawn where it was a moment ago, on the water', () => {
  const s = new Sim(SEA, 5), bot = new Bot(3), g = new M.Ghost(), was = []; let worst = 0, n = 0;
  for (let i = 0; i < 120 * 60; i++) { s.step(1 / 120, bot.input(s)); was.push([s.t, s.x, s.y, s.z, s.mode]); if (i % 8 === 0) g.push(M.unpack(JSON.parse(JSON.stringify(M.pack(s, s.t))))); if (i > 60 && i % 2 === 0) { assert.ok(g.at(s.t, s.sea)); assert.ok(Number.isFinite(g.x + g.y + g.z + g.a)); const p = was[was.length - 19]; if (p[4] === g.mode && was[was.length - 30][4] === s.mode) { worst = Math.max(worst, Math.hypot(p[1] - g.x, p[2] - g.y, p[3] - g.z)); n++; } } }
  console.log(`  ghost at most ${worst.toFixed(2)} m off over ${n} looks`); assert.ok(n > 1500 && worst < 3); assert.equal(g.at(s.t + 10, s.sea), false, 'gone when it stops talking');
});

test('riding a beacon together pays more, and the best trick pays the winner', () => {
  const w = new World(), a = w.add('a'), b = w.add('b'); w.run(12); const put = (r, dx) => { const c = r.m.ring(); r.sim.x = c.x + dx; r.sim.k = c.k; r.sim.s = 14; r.sim.mode = 'ride'; r.sim.sync(); }, t = a.m.now();
  const force = (kind, n) => { const c = { n, kind, x: 100, k: 1, at: a.m.now(), seed: 4 }; a.m.chal = { ...c }; b.m.chal = { ...c }; a.m.paid = b.m.paid = n - 1; };
  a.m.direct = b.m.direct = () => {}; force('beacon', 0); put(a, 0); put(b, 500); a.sim.score = b.sim.score = 0; w.run(2); const one = a.sim.score; assert.ok(one > 200 && one < 260, `alone ${one}`); assert.equal(b.sim.score, 0); put(b, 20); w.run(0.3); a.sim.score = 0; w.run(2); assert.ok(a.sim.score > one * 1.8, 'together');
  force('trick', 1); put(a, 0); put(b, 0); a.sim.score = b.sim.score = 0; a.m.did({ type: 'trick', name: '720', pts: 4000, mult: 4 }, a.sim); b.m.did({ type: 'trick', name: 'Tumble', pts: 1500, mult: 1 }, b.sim); b.m.did({ type: 'trick', name: 'Stack lit', pts: 9999, mult: 1 }, b.sim); w.run(32);
  assert.equal(b.sim.score, M.FIRST, 'the multiplier does not count'); assert.equal(a.sim.score, M.SECOND); void t;
  force('rush', 2); put(a, 900); put(b, 900); w.run(1); assert.equal(a.sim.rush.length, M.RUSH); assert.deepEqual(a.sim.rush, b.sim.rush); a.m.did({ type: 'ember', gold: 3 }, a.sim); w.run(0.2); assert.ok(b.m.gone.has('2:3')); assert.ok(b.log.some(l => l[0] === 'grab' && l[1] === 3));
});

test('nonsense from a peer does nothing', () => {
  const w = new World(), a = w.add('a'), b = w.add('b'); w.run(13); const keep = JSON.stringify([b.m.round, b.m.next, b.m.chal]), good = M.pack(a.sim, b.m.seaT);
  const junk = [null, NaN, Infinity, -1, 1e99, 'x'.repeat(9999), {}, [], [[]], true, '__proto__']; for (const from of ['a', 'zz']) for (const j of junk) for (const t of ['ping', 'pong', 'round', 's', 'lit', 'grab', 'best', 'final', 'nope', '__proto__']) if (t !== 'round' || j !== null) b.m.hear(from, { t, a: j, b: j, round: j, next: j, chal: j, lit: j, gone: j, r: b.m.round.seed, p: j, id: j, n: j, i: j, pts: j, score: j });
  b.m.hear('a', { t: 'round', round: { seed: 1, start: 0, warm: 'yes' }, next: null, chal: null }); b.m.hear('b2', { t: 'round', round: null, next: null, chal: null }); b.m.hear('a', { t: 'round', round: b.m.round, next: null, chal: { n: 0, kind: 'constructor', x: 0, k: 0, at: 0, seed: 0 } });
  good.forEach((v, i) => { for (const j of junk) if (j !== -1) { const p = good.slice(); p[i] = j; assert.equal(M.unpack(p), null, `slot ${i} ${j}`); } }); assert.ok(M.unpack(good));
  assert.equal(JSON.stringify([b.m.round, b.m.next, b.m.chal]), keep); w.run(2); assert.ok(b.m.table().every(q => Number.isFinite(q.score)));
  assert.equal(M.cleanName('<img src=x onerror=alert(1)>').includes('<'), false); assert.equal(M.cleanName('  Léa   du 29 '), 'Léa du 29'); assert.equal(M.cleanName('\u202Eevil\u0000'), 'evil'); assert.equal(M.cleanName({}), 'Rider'); assert.equal(M.cleanName('é'.repeat(99)).length, 14);
});

test('challenge kinds never repeat back to back, and all three come up', () => { for (let s = 0; s < 500; s++) { const k = M.kindsOf(s); assert.equal(k.length, 5); assert.equal(new Set(k).size, 3); assert.ok(k.every((q, i) => q !== k[i - 1])); } assert.ok(Array.from({ length: 200 }, (_, i) => M.someName(() => (i * 0.37) % 1)).every(n => M.cleanName(n) === n)); });

test('no two files give the page different things under one name', () => { const seen = new Map(); for (const f of ['wave', 'sim', 'match', 'net']) for (const k of Object.keys(require(`../js/${f}.js`))) { assert.ok(!seen.has(k), `${k} is in ${seen.get(k)} and ${f}`); seen.set(k, f); } });

test('every challenge has closed and paid before the next is called, and the last before time', () => { M.CALLS.forEach((c, i) => assert.ok(c + M.LEAD + M.LAST + 1.5 < (M.CALLS[i + 1] ?? M.RIDE), `call ${i}`)); });

test('a real best-trick ring pays, whichever slot it falls in', () => {
  for (let slot = 0; slot < 5; slot++) { const w = new World(), a = w.add('a'), b = w.add('b'); w.run(12); let seed = 0; while (M.kindsOf(seed)[slot] !== 'trick') seed++; for (const r of [a, b]) r.m.round = { seed, start: r.m.now() - M.CALLS[slot] + 1, warm: false }; a.m.fresh(); b.m.fresh(); if (slot) a.m.chal = b.m.chal = { n: slot - 1, kind: 'rush', x: 0, k: 0, at: 0, seed: 1 }; a.m.paid = b.m.paid = slot - 1;
    w.run(24); const c = a.m.ring(); assert.equal(c.kind, 'trick'); a.sim.x = c.x; a.sim.k = c.k; a.sim.s = 8; a.sim.sync(); a.m.did({ type: 'trick', name: '360', pts: 900, mult: 1 }, a.sim); w.run(30); assert.ok(a.log.some(l => l[0] === 'won' && l[1].prize === M.FIRST), `slot ${slot}`); }
});

test('a latecomer is put beside the host at the very moment the sea opens', () => { const w = new World(), a = w.add('a'); w.add('b'); w.run(12); w.run(60, true); const c = w.add('c'); w.run(2); assert.ok(c.sim, 'riding'); assert.ok(Math.abs(c.sim.x - a.sim.x) < 120 && Math.abs(c.sim.z - a.sim.z) < 400, `${c.sim.x - a.sim.x} ${c.sim.z - a.sim.z}`); });

test('someone who arrives at the podium sees the real scores, and nobody looks absent', () => {
  const w = new World(), a = w.add('a'), b = w.add('b'); w.run(12); for (const r of [a, b]) r.m.round.start -= 295; w.run(6); assert.ok(a.m.over); a.m.finish(5000); b.m.finish(7000); w.run(6); const c = w.add('c'); w.run(3);
  const T = c.m.table(); assert.deepEqual(T.slice(0, 2).map(q => [q.id, q.score]), [['b', 7000], ['a', 5000]]); assert.ok(a.m.table().filter(q => q.id !== 'c').every(q => !q.away)); });

test('a host with no round of its own does not take ours away', () => { const w = new World(), a = w.add('a'), b = w.add('b'); w.run(12); const key = b.m.round.seed; b.m.hear('a', { t: 'round', round: null, next: null, chal: null, lit: [], gone: [] }); assert.equal(b.m.round.seed, key); });

test('a hostile host or rider cannot flood the others', () => {
  const w = new World(), a = w.add('a'), b = w.add('b'); w.run(14); const n = b.log.filter(l => l[0] === 'round').length; for (let i = 0; i < 300; i++) b.m.hear('a', { t: 'round', round: { seed: i, start: 0, warm: true }, next: null, chal: null, lit: Array.from({ length: 400 }, (_, j) => [i + ',' + j, 'a']), gone: Array.from({ length: 400 }, (_, j) => j + ':' + i) });
  assert.ok(b.log.filter(l => l[0] === 'round').length <= n + 1); assert.ok(b.m.lit.size <= 400 && b.m.gone.size <= 200); for (let i = 0; i < 3000; i++) a.m.hear('b', { t: 'lit', id: i + ',7' }); assert.ok(a.m.lit.size <= 400); let big = 0; a.room.cast = m => { big = Math.max(big, JSON.stringify(m).length); }; a.m.tell(); assert.ok(big > 0 && big < 40000, `${big}`);
  const good = M.unpack(M.pack(a.sim, a.m.seaT)); for (const id of ['x', 'y', 'z']) { const g = new M.Ghost(); g.push({ ...good, x: id === 'x' ? 900000 : 50, z: 0, t: a.m.seaT }); a.m.ghosts.set(id, g); } assert.ok(Math.abs(a.m.call(0, a.m.round).x) < 2000, 'one far-off rider does not drag the ring');
});
