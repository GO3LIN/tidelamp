// What a rider can wear. An id is for ever: it is what players keep, what others are told, and what will be sold.
// Names, descriptions and order may change; ids may not, and a retired one stays here so that its owners keep it.
(function (root) {
  'use strict';
  const RIDERS = [
    { id: 'lamplighter', name: 'Lamplighter', note: 'Heavy wool and worn brass.' },
    { id: 'diver', name: 'Diver', note: 'A copper helmet with the sea in its glass.' },
    { id: 'ember-knight', name: 'Ember Knight', note: 'Black plate, still burning underneath.' },
    { id: 'heron', name: 'Heron', note: 'A cloak of feathers and a porcelain beak.' },
    { id: 'jellyfish', name: 'Jellyfish', note: 'A clear hood with a pulse of its own.' },
    { id: 'kintsugi', name: 'Kintsugi', note: 'White porcelain, broken once, mended with gold.' },
  ];
  const BOARDS = [
    { id: 'crescent', name: 'Crescent', note: 'Dark lacquer, lit lines.' },
    { id: 'longgrain', name: 'Longgrain', note: 'Oiled cedar and walnut.' },
    { id: 'undertow', name: 'Undertow', note: 'Waves within waves.' },
    { id: 'cinder', name: 'Cinder', note: 'Rock that never cooled.' },
    { id: 'abalone', name: 'Abalone', note: 'Shell that changes as it turns.' },
    { id: 'starchart', name: 'Starchart', note: 'The way home, in gold.' },
  ];
  const FLAMES = [
    { id: 'amber', name: 'Amber', color: '#ffb04a' }, { id: 'ice', name: 'Ice', color: '#63c8ff' }, { id: 'jade', name: 'Jade', color: '#5cf2a0' },
    { id: 'violet', name: 'Violet', color: '#a98bff' }, { id: 'crimson', name: 'Crimson', color: '#ff4a36' }, { id: 'starlight', name: 'Starlight', color: '#f4f1ff' },
  ];
  const SHELF = { rider: RIDERS, board: BOARDS, flame: FLAMES };

  // The one place that says who may wear what. Everything is free for now. When things are sold, this answers from what a
  // server has signed, never from anything this browser could have written down for itself.
  const owned = (kind, id) => SHELF[kind].some(q => q.id === id);

  const at = (kind, id) => Math.max(0, SHELF[kind].findIndex(q => q.id === id)); // where it is on the shelf; the first for anything unknown
  // Any claim about what someone wears, made safe: three ids from the shelves, or the plain ones.
  function wear(w) { const o = {}; for (const kind in SHELF) { const id = w && typeof w === 'object' ? w[kind] : null; o[kind] = typeof id === 'string' && SHELF[kind].some(q => q.id === id) ? id : SHELF[kind][0].id; } return o; }
  const mine = w => { const o = wear(w); for (const kind in o) if (!owned(kind, o[kind])) o[kind] = SHELF[kind][0].id; return o; };
  const pack = w => [w.rider, w.board, w.flame], unpackWear = a => wear(Array.isArray(a) ? { rider: a[0], board: a[1], flame: a[2] } : null);

  const api = { RIDERS, BOARDS, FLAMES, SHELF, owned, shelfAt: at, wear, wearable: mine, packWear: pack, unpackWear };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TL = Object.assign(root.TL || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
