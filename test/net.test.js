const test = require('node:test');
const assert = require('node:assert');
const { Room, lockOf, onlyRelay, newCode, okCode } = require('../js/net.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rooms = []; test.afterEach(() => rooms.splice(0).forEach(r => r.leave())); // so a failure does not keep the process alive
const until = async (f, ms = 2000, what) => { for (const end = Date.now() + ms; Date.now() < end;) { if (f()) return; await sleep(5); } assert.fail('waited too long: ' + (what || f)); };

// An internet in a box: a tracker that hands offers round, and connections that open once described on both ends.
class Net {
  constructor() { this.socks = new Set(); this.pcs = new Map(); this.blocked = () => false; this.n = 0; this.seen = []; this.down = false; const net = this;
    this.WS = class { constructor() { this.readyState = 0; setTimeout(() => { if (net.down) return this.onclose && this.onclose(); this.readyState = 1; net.socks.add(this); this.onopen(); }, 2); }
      close() { if (this.readyState === 3) return; this.readyState = 3; net.socks.delete(this); setTimeout(() => this.onclose && this.onclose(), 1); }
      send(s) { net.seen.push(s); const m = JSON.parse(s), to = (w, o) => setTimeout(() => w.readyState === 1 && w.onmessage({ data: JSON.stringify({ action: 'announce', info_hash: m.info_hash, ...o }) }), 3); this.hash = m.info_hash; this.peer = m.peer_id; const rest = [...net.socks].filter(w => w !== this && w.hash === m.info_hash);
        if (m.answer) { const w = rest.find(q => q.peer === m.to_peer_id); if (w) to(w, { answer: m.answer, offer_id: m.offer_id, peer_id: m.peer_id }); } else for (const o of m.offers || []) { if (!rest.length) break; to(rest.splice(Math.random() * rest.length | 0, 1)[0], { offer: o.offer, offer_id: o.offer_id, peer_id: m.peer_id }); } } };
    this.RTC = class extends EventTarget { constructor(cfg) { super(); this.cfg = cfg; this.key = 'pc' + net.n++; net.pcs.set(this.key, this); this.chans = {}; this.signalingState = 'stable'; this.iceGatheringState = 'new'; this.connectionState = 'new'; }
      createDataChannel(l) { const pc = this, c = { readyState: 'connecting', bufferedAmount: 0, send(s) { const o = net.pcs.get(pc.other); if (!o || net.cut && net.cut(pc, o)) return; setTimeout(() => { const d = o.chans[l]; if (d.readyState === 'open') d.onmessage({ data: s }); }, 1 + Math.random() * 3); } }; return this.chans[l] = c; }
      async createOffer() { return { type: 'offer', sdp: this.key }; } async createAnswer() { return { type: 'answer', sdp: this.key }; }
      async setLocalDescription(d) { this.localDescription = d; this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable'; this.iceGatheringState = 'complete'; }
      async setRemoteDescription(d) { this.other = d.sdp; if (d.type === 'answer') { this.signalingState = 'stable'; const o = net.pcs.get(this.other); if (!o || net.blocked(this.owner, o.owner)) return; setTimeout(() => { for (const p of [this, o]) for (const l in p.chans) { p.chans[l].readyState = 'open'; } for (const p of [this, o]) p.chans.safe.onopen(); }, 3); } }
      close() { if (this.connectionState === 'closed') return; this.connectionState = 'closed'; for (const l in this.chans) this.chans[l].readyState = 'closed'; const o = net.pcs.get(this.other); if (o && o.other === this.key && !(net.cut && net.cut(this, o))) setTimeout(() => o.connectionState !== 'closed' && o.chans.safe.onclose(), 2); } };
  }
  join(name, o) { const net = this, log = [], r = new Room({ code: 'abcdefghjkmn', name, trackers: ['ws://one', 'ws://two'], WS: net.WS, RTC: class extends net.RTC { constructor(c) { super(c); this.owner = name; } }, ice: async () => ({ servers: [], relay: false }), on: (t, d) => log.push([t, d]), pace: { tick: 10, gather: 50, offer: 400, lonely: 80, settle: 60, mesh: 40, call: 120, carry: 60, silent: 400, drop: 500 }, ...o }); r.log = log; rooms.push(r); r.start(); return r; }
}
const meshed = (rs, how) => rs.every(r => r.peers.size === rs.length - 1 && (!how || [...r.peers.values()].every(p => p.link)));
const agree = rs => new Set(rs.map(r => r.crew().map(p => p.id + p.joined + p.color).join())).size === 1;

test('eight riders arriving all at once end up in one full room with one order and eight colours', async () => {
  const net = new Net(), rs = Array.from({ length: 8 }, (_, i) => net.join('r' + i)); await until(() => meshed(rs, true) && agree(rs), 4000, 'mesh');
  assert.equal(new Set(rs.map(r => r.me.color)).size, 8); assert.ok(rs.every(r => r.me.joined > 0)); for (const r of rs) r.on = (t, d) => t === 'msg' && (r.got = (r.got || 0) + 1); rs[3].cast({ t: 'x' }); await sleep(30); assert.equal(rs.filter(r => r.got === 1).length, 7, 'heard once each');
  const late = net.join('late'); await until(() => late.log.some(l => l[0] === 'full'), 2000, 'told it is full'); assert.ok(rs.every(r => r.peers.size === 7)); [...rs, late].forEach(r => r.leave());
});

test('the first to arrive hosts, and arrival order survives people leaving', async () => {
  const net = new Net(), a = net.join('a'); await until(() => a.me.joined === 1, 500); await sleep(50); const b = net.join('b'); await until(() => meshed([a, b])); const c = net.join('c'); await until(() => meshed([a, b, c], true) && agree([a, b, c]), 2000);
  assert.deepEqual(a.crew().map(p => p.name), ['a', 'b', 'c']); a.leave(); await until(() => meshed([b, c], true), 1000); assert.equal(c.crew()[0].name, 'b'); assert.ok(b.log.some(l => l[0] === 'leave' && l[1].id === a.me.id)); b.leave(); c.leave();
});

test('two who cannot connect talk through a third, and part when the third goes', async () => {
  const net = new Net(); net.blocked = (x, y) => [x, y].sort().join('') === 'ab'; const c = net.join('c'); await until(() => c.me.joined); const a = net.join('a'), b = net.join('b'); await until(() => meshed([a, b, c]) && agree([a, b, c]), 3000, 'carried');
  assert.equal(a.direct(b.me.id), null); const got = []; b.on = (t, d) => t === 'msg' && got.push([d.from, d.m.t]); a.cast({ t: 'lit' }); a.send(b.me.id, { t: 's' }, true); await sleep(30); assert.deepEqual(got.map(q => q[0]), [a.me.id, a.me.id]); c.leave(); await until(() => a.peers.size === 0 && b.peers.size === 0, 1500); a.leave(); b.leave();
});

test('a rider who vanishes without a word is dropped', async () => { const net = new Net(), a = net.join('a'), b = net.join('b'); await until(() => meshed([a, b]), 2000); clearInterval(b.timer); net.cut = pc => pc.owner === 'b'; await until(() => a.peers.size === 0, 1500, 'dropped'); a.leave(); b.leave(); });

test('a different code is a different room, and the tracker can read nothing', async () => {
  const net = new Net(), a = net.join('a'), b = net.join('b', { code: 'zzzzzzzzzzzz' }); await sleep(250); assert.equal(a.peers.size + b.peers.size, 0); assert.ok(net.seen.length > 2); assert.ok(net.seen.every(s => !s.includes('abcdefghjkmn') && !/"sdp":"pc\d/.test(s))); a.leave(); b.leave();
  const l = await lockOf('one'), m = await lockOf('two'), s = await l.seal({ x: 1 }); assert.deepEqual(await l.open(s), { x: 1 }); assert.equal(await m.open(s), null); assert.equal(await l.open('junk!'), null); assert.equal(l.room.length, 20); for (let i = 0; i < 50; i++) assert.ok(okCode(newCode()));
});

test('trackers down: it says so, and joins when one comes back', async () => { const net = new Net(); net.down = true; const a = net.join('a'); a.at -= 12000; await until(() => a.log.some(l => l[0] === 'lost'), 500); net.down = false; a.trackers.forEach(t => { clearTimeout(t.again); t.dial(); }); await until(() => a.me.joined === 1, 1000); a.leave(); });

test('relay-only descriptions carry no address of ours', () => {
  const sdp = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 'c=IN IP4 104.30.1.1', 'a=candidate:1 1 udp 2122 192.168.1.20 5000 typ host generation 0', 'a=candidate:2 1 udp 1686 81.2.3.4 5000 typ srflx raddr 192.168.1.20 rport 5000', 'a=candidate:3 1 udp 41 104.30.1.1 6000 typ relay raddr 81.2.3.4 rport 5000 generation 0', 'a=end-of-candidates', ''].join('\r\n'), out = onlyRelay(sdp);
  assert.ok(!/192\.168|81\.2\.3\.4/.test(out)); assert.match(out, /typ relay raddr 0\.0\.0\.0 rport 9 generation 0/); assert.ok(out.endsWith('\r\n'));
});

test('no ice, no connection: a relay that is down never turns into a direct line', async () => { const net = new Net(), a = net.join('a', { ice: async () => { throw new Error('down'); } }), b = net.join('b'); await until(() => a.log.some(l => l[0] === 'error'), 1000); await sleep(150); assert.equal(a.links.size, 0); assert.equal(b.peers.size, 0); a.leave(); b.leave(); });

test('junk on the line is ignored', async () => {
  const net = new Net(), a = net.join('a'), b = net.join('b'); await until(() => meshed([a, b]), 2000); const l = a.direct(b.me.id); for (const j of ['', '{', 'null', '[]', '1', '{"t":1}', '{"t":"mesh","links":[[1],["x"],null]}', '{"t":"mesh","links":7,"joined":-4,"color":99,"name":{}}', '{"t":"via","to":null}', '{"t":"via","to":"' + a.me.id + '","from":"nobody","m":{}}', '{"t":"sig","to":"' + a.me.id + '","kind":"offer","from":"x"}', 'x'.repeat(70000)]) a.hear(l, j);
  await sleep(80); assert.ok(meshed([a, b], true)); assert.equal(a.peers.get(b.me.id).name, 'b'); assert.ok(!a.log.some(q => q[0] === 'msg')); a.leave(); b.leave();
});

test('a host who sleeps and wakes comes back as a guest', async () => {
  const net = new Net(), a = net.join('a'); await until(() => a.me.joined); const b = net.join('b'), c = net.join('c'); await until(() => meshed([a, b, c], true) && agree([a, b, c])); net.cut = (p, o) => p.owner === 'a' || o.owner === 'a'; await until(() => a.peers.size === 0 && b.peers.size === 1 && c.peers.size === 1, 2500, 'split'); await sleep(100); const old = b.crew()[0].name; net.cut = null; await until(() => meshed([a, b, c]) && agree([a, b, c]), 4000, 'back'); assert.equal(a.crew()[0].name, old); assert.equal(a.crew()[2].name, 'a'); });

test('with two riders, the one who carried on keeps the lead', async () => { const net = new Net(), a = net.join('a'); await until(() => a.me.joined); const b = net.join('b'); await until(() => meshed([a, b]) && agree([a, b])); clearInterval(a.timer); net.cut = () => true; await until(() => b.peers.size === 0, 2000); await sleep(150); net.cut = null; a.timer = setInterval(() => a.tick(), 10); for (const p of a.peers.values()) p.heard = -1e9; await until(() => meshed([a, b]) && agree([a, b]), 4000); assert.equal(a.crew()[0].name, 'b'); });

test('an invited friend waits for somebody, and then the group outranks a creator who was away', async () => {
  const net = new Net(), b = net.join('b', { waits: true }); await sleep(250); assert.equal(b.me.joined, 0, 'alone, not a host'); const c = net.join('c', { waits: true }); await until(() => meshed([b, c]) && b.me.joined && c.me.joined && agree([b, c])); const lead = b.crew()[0].name, a = net.join('a', { create: true }); await until(() => meshed([a, b, c]) && agree([a, b, c]), 3000); assert.equal(a.crew()[0].name, lead); });

test('two groups too big for one room stay two rooms', async () => {
  const net = new Net(), side = n => 'abcde'.includes(n[0]) ? 1 : 2; net.blocked = (x, y) => side(x) !== side(y); const one = [], two = []; for (const n of 'abcde') one.push(net.join(n)); await until(() => meshed(one, true) && agree(one), 3000); for (const r of one) r.trackers.forEach(t => t.shut()); for (const n of 'vwxyz') two.push(net.join(n)); await until(() => meshed(two, true) && agree(two), 3000);
  for (const r of one) for (const t of r.trackers) t.dial(); net.blocked = () => false; const n = net.join('newcomer'); await sleep(900); for (const g of [one, two]) { const all = n.peers.size && g.some(r => r.peers.has(n.me.id)) ? [...g, n] : g; assert.ok(meshed(all), all.map(r => r.peers.size).join()); assert.ok(agree(all)); } assert.equal(n.peers.size, 5); });

test('what each rider wears reaches everybody, also through a third, and junk becomes the plain set', async () => {
  const { unpackWear, packWear } = require('../js/skins.js'), fit = unpackWear, look = (...a) => ({ wear: a, fit }), plain = JSON.stringify(unpackWear(null));
  const net = new Net(); net.blocked = (x, y) => [x, y].sort().join('') === 'ab'; const c = net.join('c', look('diver', 'cinder', 'ice')); await until(() => c.me.joined);
  const a = net.join('a', look('heron', 'abalone', 'jade')), b = net.join('b', look('kintsugi', 'starchart', 'violet')); await until(() => meshed([a, b, c]) && agree([a, b, c]), 3000, 'carried');
  const worn = (r, who) => JSON.stringify(r.crew().find(p => p.name === who).wear); await until(() => [a, b, c].every(r => ['a', 'b', 'c'].every(n => worn(r, n) === worn(a, n))), 1500, 'same looks');
  assert.equal(a.direct(b.me.id), null); assert.equal(worn(a, 'b'), JSON.stringify(unpackWear(['kintsugi', 'starchart', 'violet']))); assert.notEqual(worn(a, 'b'), plain); assert.deepEqual(packWear(a.me.wear), ['heron', 'abalone', 'jade']);
  const p = c.peers.get(a.me.id), card = w => ({ ...a.card('hi'), wear: w });
  for (const w of [null, 7, 'heron', {}, [], ['__proto__', 'constructor', 'toString'], [{}, [], null], Array(5000).fill('x'.repeat(5000))]) { c.note(p, card(w)); assert.equal(JSON.stringify(p.wear), plain, 'junk: ' + String(JSON.stringify(w)).slice(0, 40)); assert.ok(JSON.stringify(p.says || '').length < 120, 'what is passed on stays short'); }
});
