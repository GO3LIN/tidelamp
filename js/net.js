// Rooms over plain WebRTC. Every rider holds a direct line to every other. Public WebTorrent trackers pass the first
// offer and answer, sealed so that only holders of the room's code can read them; after that, riders already in the
// room make the introductions, and carry messages between two who cannot reach each other.
(function (root) {
  'use strict';
  const RELAY = 'https://surfgameclone.tidelamp.workers.dev/'; // the Worker in worker/; without it Quick play stays closed
  const TRACKERS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev'];
  const ABC = '23456789abcdefghjkmnpqrstuvwxyz', ID = /^[\x21-\x7e]{20}$/;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const bytes = n => crypto.getRandomValues(new Uint8Array(n));
  const printable = b => Array.from(b, v => String.fromCharCode(35 + v % 57)).join(''); // no quotes or backslashes
  const newId = () => printable(bytes(20));
  const newCode = () => { let s = ''; while (s.length < 12) for (const v of bytes(16)) if (v < 248 && s.length < 12) s += ABC[v % 31]; return s; };
  const okCode = s => /^[2-9a-hjkmnp-z]{12}$/.test(s);
  const b64 = b => btoa(Array.from(b, v => String.fromCharCode(v)).join('')), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  // What the tracker sees of a room is a hash of its code; what it carries is sealed with a key from the same code.
  async function lockOf(code) {
    const sha = s => crypto.subtle.digest('SHA-256', enc.encode(s)), key = await crypto.subtle.importKey('raw', await sha('tidelamp key ' + code), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { room: printable(new Uint8Array(await sha('tidelamp room ' + code)).slice(0, 20)),
      async seal(o) { const iv = bytes(12), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(o)))), a = new Uint8Array(12 + c.length); a.set(iv); a.set(c, 12); return b64(a); },
      async open(s) { try { if (typeof s !== 'string' || s.length > 60000) return null; const a = un64(s); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12) }, key, a.slice(12)))); } catch { return null; } } };
  }
  // Relay-only means the description must not mention any address of ours, whatever the browser put in it.
  function onlyRelay(sdp) { return sdp.split('\r\n').filter(l => !l.startsWith('a=candidate:') || / typ relay( |$)/.test(l)).map(l => l.startsWith('a=candidate:') ? l.replace(/ raddr \S+ rport \d+/, ' raddr 0.0.0.0 rport 9') : l).join('\r\n'); }

  // One connection and its two channels: safe arrives in order, fast may not arrive.
  class Link {
    constructor(room, ice, tag, mine) {
      this.room = room; this.tag = tag; this.mine = mine; this.id = null; this.open = false; this.dead = false; this.born = room.time(); this.quota = 0;
      const pc = this.pc = new room.RTC({ iceServers: ice.servers, iceTransportPolicy: ice.relay ? 'relay' : 'all' }); this.relay = !!ice.relay;
      this.safe = pc.createDataChannel('safe', { negotiated: true, id: 0 }); this.fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
      this.safe.onopen = () => { this.open = true; room.opened(this); }; this.safe.onclose = () => this.close(); this.safe.onmessage = this.fast.onmessage = e => { if (!this.dead) room.hear(this, e.data); };
      pc.onconnectionstatechange = () => { const s = pc.connectionState; if (s === 'failed' || s === 'closed') this.close(); };
    }
    async described() { // wait for every way in to be listed, since the description travels only once
      const pc = this.pc; if (pc.iceGatheringState !== 'complete') await new Promise(done => { const t = setTimeout(done, this.room.pace.gather); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); } }); });
      const sdp = pc.localDescription.sdp; return this.relay ? onlyRelay(sdp) : sdp;
    }
    async offer() { await this.pc.setLocalDescription(await this.pc.createOffer()); return this.described(); }
    async answer(sdp) { await this.pc.setRemoteDescription({ type: 'offer', sdp }); await this.pc.setLocalDescription(await this.pc.createAnswer()); return this.described(); }
    async accept(sdp) { if (this.pc.signalingState === 'have-local-offer') await this.pc.setRemoteDescription({ type: 'answer', sdp }); }
    send(m, fast) { const c = fast ? this.fast : this.safe; if (this.dead || c.readyState !== 'open' || (fast && c.bufferedAmount > 20000) || c.bufferedAmount > 1e6) return false; try { c.send(typeof m === 'string' ? m : JSON.stringify(m)); return true; } catch { return false; } }
    close() { if (this.dead) return; this.dead = true; this.open = false; try { this.pc.close(); } catch { /* already gone */ } this.room.lost(this); }
  }

  // A tracker thinks we are sharing a file. It hands each offer to somebody else in the room.
  class Tracker {
    constructor(room, url) { this.room = room; this.url = url; this.offers = new Map(); this.wait = 2000; this.up = false; this.tried = false; this.dial(); }
    dial() {
      if (this.room.gone) return; let ws; try { ws = this.ws = new this.room.WS(this.url); } catch { this.tried = true; return; }
      const slow = setTimeout(() => ws.close(), 8000);
      ws.onopen = () => { clearTimeout(slow); this.up = this.tried = true; this.wait = 2000; this.room.heardTracker(); this.announce(this.room.peers.size ? 0 : 3, 'started'); };
      ws.onmessage = e => this.hear(e.data); ws.onerror = () => {};
      ws.onclose = () => { clearTimeout(slow); this.up = false; this.tried = true; if (!this.room.gone) { this.again = setTimeout(() => this.dial(), this.wait); this.wait = Math.min(this.wait * 2, 60000); } };
    }
    say(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ action: 'announce', info_hash: this.room.lock.room, peer_id: this.room.me.id, ...o })); }
    async announce(n, event) {
      this.at = this.room.time(); this.busy = true; const offers = [];
      try { await Promise.all(Array.from({ length: n }, async () => { const l = await this.room.link(newId(), true); if (!l) return; try { const sdp = await l.offer(), id = newId(); this.offers.set(id, l); offers.push({ offer_id: id, offer: { type: 'offer', sdp: await this.room.lock.seal({ from: this.room.me.id, tag: l.tag, sdp }) } }); } catch { l.close(); } })); } finally { this.busy = false; }
      if (!this.room.gone) this.say({ numwant: offers.length, uploaded: 0, downloaded: 0, left: 1, ...(event ? { event } : {}), offers });
    }
    async hear(data) {
      let m; try { m = JSON.parse(data); } catch { return; } if (!m || m.info_hash !== this.room.lock.room) return;
      if (m.offer && typeof m.peer_id === 'string' && m.peer_id !== this.room.me.id) {
        const o = await this.room.lock.open(m.offer.sdp); if (!o || o.from !== m.peer_id) return; const a = await this.room.answerTo(o); if (a) this.say({ to_peer_id: m.peer_id, offer_id: m.offer_id, answer: { type: 'answer', sdp: await this.room.lock.seal(a) } });
      } else if (m.answer && this.offers.has(m.offer_id)) { const l = this.offers.get(m.offer_id); this.offers.delete(m.offer_id); const o = await this.room.lock.open(m.answer.sdp); if (o && ID.test(o.from) && o.tag === l.tag && !this.room.direct(o.from) && !this.room.shunned(o.from)) { l.id = o.from; l.accept(o.sdp).catch(() => l.close()); } else l.close(); }
    }
    tick() {
      const now = this.room.time(), alone = !this.room.peers.size; for (const [id, l] of this.offers) if (l.dead || now - l.born > this.room.pace.offer) { this.offers.delete(id); l.close(); }
      if (this.up && !this.busy && now - this.at > (alone ? this.room.pace.lonely : 60000)) this.announce(alone ? 2 : 0);
    }
    shut() { clearTimeout(this.again); if (this.up) this.say({ event: 'stopped', numwant: 0, offers: [] }); try { this.ws.close(); } catch { /* never opened */ } }
  }

  // on(type, detail): join {id}, leave {id}, msg {from, m}, crew, full, settled, lost (no tracker answers), error
  class Room {
    constructor(o) {
      this.code = o.code; this.max = o.max || 8; this.on = o.on; this.ice = o.ice; this.RTC = o.RTC || root.RTCPeerConnection; this.WS = o.WS || root.WebSocket; this.clean = o.clean || (s => String(s).slice(0, 14)); this.fit = o.fit || (() => null); // fit: what a rider says they wear, made safe
      this.wear = o.wear || null; this.colors = o.colors || 8; this.creates = !!o.create; this.waits = !!o.waits; // invited: never opens the room alone
      this.pace = Object.assign({ tick: 1000, gather: 2500, offer: 25000, lonely: 15000, settle: 5000, mesh: 2000, call: 12000, carry: 5000, silent: 12000, drop: 25000 }, o.pace); this.time = () => performance.now();
      this.me = { id: newId(), name: this.clean(o.name), joined: 0, color: Math.random() * this.colors | 0, wear: this.fit(this.wear) }; this.peers = new Map(); this.links = new Set(); this.wants = new Map(); this.no = new Map(); this.trackers = []; this.gone = false; this.urls = o.trackers || TRACKERS; this.at = this.time();
    }
    async start() {
      this.lock = await lockOf(this.code); if (this.gone) return; if (this.creates) this.settle();
      this.timer = setInterval(() => this.tick(), this.pace.tick); this.trackers = this.urls.map(u => new Tracker(this, u));
    }
    leave() { if (this.gone) return; for (const l of this.links) l.send({ t: 'bye' }); this.gone = true; clearInterval(this.timer); for (const t of this.trackers) t.shut(); const all = [...this.links]; setTimeout(() => { for (const l of all) l.close(); }, 150); this.peers.clear(); }

    // ----- who is here -----
    crew() { return [this.me, ...this.peers.values()].map(p => ({ id: p.id, name: p.name, joined: p.joined, color: p.color, wear: p.wear })).sort((a, b) => (a.joined || 1e9) - (b.joined || 1e9) || (a.id < b.id ? -1 : 1)); }
    direct(id) { const p = this.peers.get(id); return p && p.link ? p.link : null; }
    settle() { // take a place in the order of arrival, and a colour nobody has
      let top = 0; const taken = new Set(); for (const p of this.peers.values()) { top = Math.max(top, p.joined); taken.add(p.color); for (const q of p.links.values()) top = Math.max(top, q.joined); }
      this.me.joined = top + 1; this.since = this.time(); this.recolor(); this.tell(); this.on('settled'); this.on('crew');
    }
    recolor() { const first = q => q.joined && (q.joined < this.me.joined || (q.joined === this.me.joined && q.id < this.me.id)), taken = new Set([...this.peers.values()].map(p => p.color)), clash = [...this.peers.values()].some(p => p.color === this.me.color && (first(p) || !this.me.joined)); if (!clash) return false; for (let c = 0; c < this.colors; c++) if (!taken.has(c)) { this.me.color = c; return true; } return false; }
    get age() { return this.me.joined ? (this.time() - this.since) / 1000 : -1; }
    card(t) { return { t, id: this.me.id, name: this.me.name, joined: this.me.joined, color: this.me.color, wear: this.wear, age: this.age, links: [...this.peers.values()].filter(p => p.link).map(p => [p.id, p.name, p.joined, p.color, p.says]) }; }
    tell() { this.told = this.time(); const s = JSON.stringify(this.card('mesh')); for (const p of this.peers.values()) if (p.link) p.link.send(s); }

    // ----- lines -----
    shunned(id) { const t = this.no.get(id); if (t === undefined) return false; if (this.time() - t < this.pace.call * 5) return true; this.no.delete(id); return false; }
    async link(tag, mine) { let ice; try { ice = await this.ice(); } catch { this.on('error', 'ice'); return null; } if (this.gone) return null; const l = new Link(this, ice, tag, mine); this.links.add(l); return l; }
    async answerTo(o) {
      if (this.gone || !o || !ID.test(o.from) || !ID.test(o.tag) || typeof o.sdp !== 'string' || o.from === this.me.id || this.direct(o.from) || this.shunned(o.from)) return null;
      for (const l of this.links) if (l.id === o.from && !l.mine && !l.dead) return null; // already answering them
      if (this.links.size > 30) return null; const l = await this.link(o.tag, false); if (!l) return null; l.id = o.from; try { return { from: this.me.id, tag: o.tag, sdp: await l.answer(o.sdp) }; } catch { l.close(); return null; }
    }
    opened(l) { l.send(this.card('hi')); }
    lost(l) { this.links.delete(l); if (this.gone) return; const p = l.id && this.peers.get(l.id); if (p && p.link === l) { p.link = null; p.links.clear(); this.reckon(); this.tell(); } }
    drop(id) { const p = this.peers.get(id); if (!p) return; this.peers.delete(id); if (!this.peers.size && !p.bye && this.me.joined) this.since = this.time(); /* cut off: whoever carried on has the older claim */ this.on('leave', { id }); this.on('crew'); }

    // ----- messages -----
    send(id, m, fast) { const p = this.peers.get(id); if (!p) return; if (p.link) p.link.send(m, fast); else { const v = this.direct(p.via); if (v) v.send({ t: 'via', to: id, from: this.me.id, m }, fast); } }
    cast(m, fast) { const s = JSON.stringify(m); for (const p of this.peers.values()) if (p.link) p.link.send(s, fast); else this.send(p.id, m, fast); }
    hear(l, data) {
      if (this.gone || typeof data !== 'string' || data.length > 65536) return; const now = this.time(); if (now - (l.tick || 0) > 1000) { l.tick = now; l.quota = 0; } if (++l.quota > 600) return;
      let m; try { m = JSON.parse(data); } catch { return; } if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (m.t === 'full') { if (l.id) this.no.set(l.id, now); if (!(this.peers.size && this.age > 8)) this.on('full'); return; }
      if (m.t === 'hi') return this.greet(l, m);
      const p = l.id && this.peers.get(l.id); if (!p || p.link !== l) return; p.heard = now;
      if (m.t === 'bye') { p.bye = true; l.close(); }
      else if (m.t === 'mesh') { this.note(p, m); this.reckon(); }
      else if (m.t === 'via') {
        if (m.to === this.me.id) { const q = this.peers.get(m.from); if (q && !q.link && p.links.has(m.from) && m.m && typeof m.m === 'object') { q.heard = now; this.on('msg', { from: m.from, m: m.m }); } }
        else if (m.from === l.id) { const q = this.direct(m.to); if (q) q.send(m, !(m.m && ['round', 'lit', 'grab', 'best', 'final'].includes(m.m.t))); }
      } else if (m.t === 'sig') {
        if (m.to !== this.me.id) { if (m.from === l.id) { const q = this.direct(m.to); if (q) q.send(m); } }
        else if (m.kind === 'offer') this.answerTo(m).then(a => a && this.gone === false && l.send({ t: 'sig', kind: 'answer', to: m.from, ...a }));
        else if (m.kind === 'answer') { for (const q of this.links) if (q.mine && q.tag === m.tag && q.id === m.from) q.accept(m.sdp).catch(() => q.close()); }
      } else this.on('msg', { from: l.id, m });
    }
    greet(l, m) {
      if (!ID.test(m.id) || m.id === this.me.id || (l.id && l.id !== m.id) || l.greeted) return l.close(); l.greeted = true; l.id = m.id; let p = this.peers.get(m.id);
      const theirs = (Array.isArray(m.links) ? m.links.slice(0, this.max) : []).map(q => Array.isArray(q) && q[0]).filter(id => typeof id === 'string' && ID.test(id) && id !== this.me.id);
      const all = new Set([...this.peers.keys(), ...theirs, m.id]); for (const q of this.peers.values()) for (const id of q.links.keys()) if (id !== this.me.id) all.add(id);
      if (!p && all.size >= this.max) { this.no.set(m.id, this.time()); l.send({ t: 'full' }); setTimeout(() => l.close(), 300); return; } // the two groups together would not fit
      if (p && p.link && !p.link.dead) { if (p.link.tag <= l.tag) return l.close(); const old = p.link; p.link = l; old.close(); } // met twice: both ends keep the same line
      const isNew = !p, wasAlone = !this.peers.size; if (isNew) this.peers.set(m.id, p = { id: m.id, name: '', joined: 0, color: 0, wear: this.fit(null), says: null, links: new Map(), link: null, via: null }); p.link = l; p.via = null; p.heard = this.time(); this.wants.delete(m.id); this.note(p, m);
      if (this.me.joined && wasAlone && p.joined && (theirs.length || m.age > this.age)) this.me.joined = 0; // alone, we join them, however long we have been here
      else if (this.me.joined && !wasAlone && isNew && !theirs.length) p.joined = 0; // and they do the same; their new place follows
      if (!this.me.joined && p.joined) this.settle(); else this.recolor();
      if (isNew) this.on('join', { id: m.id }); this.on('crew'); this.reckon(); this.tell();
    }
    note(p, m) {
      const int = (v, hi) => Number.isInteger(v) && v >= 0 && v <= hi ? v : 0, was = p.name + p.joined + p.color; p.name = this.clean(m.name); p.joined = int(m.joined, 1e6); p.color = int(m.color, this.colors - 1); p.wear = this.fit(m.wear); p.says = Array.isArray(m.wear) ? m.wear.slice(0, 3).map(q => typeof q === 'string' ? q.slice(0, 24) : '') : null; p.links.clear();
      if (Array.isArray(m.links)) for (const q of m.links.slice(0, this.max)) if (Array.isArray(q) && typeof q[0] === 'string' && ID.test(q[0]) && q[0] !== this.me.id) p.links.set(q[0], { name: this.clean(q[1]), joined: int(q[2], 1e6), color: int(q[3], this.colors - 1), wear: this.fit(q[4]) });
      if (!this.me.joined && p.joined && this.peers.has(p.id)) this.settle(); if (was !== p.name + p.joined + p.color) { if (this.recolor()) this.tell(); this.on('crew'); }
    }
    // Riders we only know through others: ask to be introduced, and until that works, talk through a friend.
    reckon() {
      const known = new Map(), now = this.time(); for (const p of this.peers.values()) if (p.link) for (const [id, q] of p.links) if (!this.direct(id)) { if (!known.has(id)) known.set(id, { via: p.id, q }); }
      for (const [id, k] of known) {
        let p = this.peers.get(id), w = this.wants.get(id); if (!w) this.wants.set(id, w = { since: now, tried: -1e9 });
        if (!p && this.peers.size >= this.max - 1) continue; if (this.me.id < id && now - w.tried > this.pace.call && !this.shunned(id)) { w.tried = now; this.call(id, k.via); }
        if (p) { p.via = k.via; Object.assign(p, k.q); } else if (now - w.since > this.pace.carry) { this.peers.set(id, p = { id, links: new Map(), link: null, via: k.via, heard: now, ...k.q }); this.on('join', { id }); this.on('crew'); }
      }
      for (const id of this.wants.keys()) if (!known.has(id)) this.wants.delete(id); for (const [id, p] of this.peers) if (!p.link && !known.has(id)) this.drop(id);
    }
    async call(id, via) { const l = await this.link(newId(), true); if (!l) return; l.id = id; try { const sdp = await l.offer(), v = this.direct(via); if (!v || this.direct(id)) return l.close(); v.send({ t: 'sig', kind: 'offer', to: id, from: this.me.id, tag: l.tag, sdp }); } catch { l.close(); } }
    heardTracker() { if (!this.first) this.first = this.time(); this.on('found'); }
    tick() {
      const now = this.time(); for (const t of this.trackers) t.tick();
      for (const p of [...this.peers.values()]) if (p.link && now - p.heard > this.pace.silent) p.link.close();
      for (const l of [...this.links]) if (now - l.born > this.pace.drop && !(l.id && this.direct(l.id) === l) && !this.trackers.some(t => [...t.offers.values()].includes(l))) l.close();
      if (!this.me.joined && this.first && now - this.first > this.pace.settle && (!this.waits || this.peers.size)) this.settle();
      if (!this.first && !this.peers.size && !this.moaned && now - this.at > 12000) { this.moaned = true; this.on('lost'); }
      this.reckon(); if (now - (this.told || 0) > this.pace.mesh) this.tell();
    }
  }

  const api = { Room, lockOf, onlyRelay, newCode, okCode, newId, TRACKERS, RELAY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TL = Object.assign(root.TL || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
