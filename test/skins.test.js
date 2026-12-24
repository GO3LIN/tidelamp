const test = require('node:test'), assert = require('node:assert/strict');
const { SHELF, owned, wear, wearable, packWear, unpackWear, shelfAt } = require('../js/skins.js');

test('ids that players already have never disappear or move to something else', () => { // add to this list, never take from it
  const known = { rider: ['lamplighter', 'diver', 'ember-knight', 'heron', 'jellyfish', 'kintsugi'], board: ['crescent', 'longgrain', 'undertow', 'cinder', 'abalone', 'starchart'], flame: ['amber', 'ice', 'jade', 'violet', 'crimson', 'starlight'] };
  for (const k in known) { const ids = SHELF[k].map(q => q.id); assert.equal(new Set(ids).size, ids.length); for (const id of known[k]) assert.ok(ids.includes(id), id); assert.ok(SHELF[k].every(q => q.name && /^[a-z-]+$/.test(q.id))); }
});
test('everything is free for now', () => { for (const k in SHELF) for (const q of SHELF[k]) assert.ok(owned(k, q.id)); assert.ok(!owned('rider', 'nobody')); });
test('what others say they wear is only ever looked up', () => {
  const plain = { rider: 'lamplighter', board: 'crescent', flame: 'amber' };
  for (const junk of [null, undefined, 5, 'x', [], {}, [1, 2, 3], ['<b>', {}, null], { length: 3 }, ['__proto__', 'constructor', 'toString']]) assert.deepEqual(unpackWear(junk), plain);
  const w = { rider: 'heron', board: 'cinder', flame: 'ice' }; assert.deepEqual(unpackWear(packWear(w)), w); assert.deepEqual(wear({ ...w, extra: 1, board: 'gone' }), { ...w, board: 'crescent' }); assert.deepEqual(wearable(w), w); assert.equal(shelfAt('rider', 'heron'), 3); assert.equal(shelfAt('rider', '?'), 0);
});
