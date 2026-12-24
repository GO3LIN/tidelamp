# A new sea every minute, and skins

**Why:** a match should keep changing, and players should be able to make the rider theirs. Skins will be sold later;
until Stripe is set up everything is free.

## A new sea every minute
- A match goes Glasswater, Stackyard, Moonpull, Bluewater, then Unchained for the last minute: 5 x 60 s = 300 s.
- Changes: sky, light, water, weather, music, chop, and the size of the waves born in that minute. Always huge; the last are the biggest.
- Stays: rows, stacks, everybody's place. Rows are 105 to 250 m apart in the solo seas, so changing those would throw people off their wave.
- The change takes 5 s around the minute, a bank of mist passing through it. It follows the match clock, so everyone sees it
  together, latecomers too. The next sea is named 8 s ahead. Warm-up and the screens before a match go round and round; a match ends in the storm.
- **How:** the look becomes something that can be halfway between two seas, so the shaders mix instead of choosing. Solo seas
  must come out the same as before, pixel for pixel, apart from the rider.

## Skins
- Six riders, each a shape and materials of its own: Lamplighter (the present one, remade), Diver, Ember Knight, Heron,
  Jellyfish, Kintsugi. Six boards. Six flames. The scarf keeps the match colour.
- Chosen beside the name, on a large live rider that can be turned. Kept between visits, worn in solo, seen by the others.
- **How:** drawn by formula like the present rider: sharp at any distance, nothing to download. One shader per skin, compiled in
  the background; the rider worn before (or the Lamplighter) stands in until one is ready, and the picker, lobby and podium prepare them all. (3D model files were the other way: they need an artist and a loader.)
- `js/skins.js` is the catalogue. An id is for ever. `owned(kind, id)` is the one place that says who may wear what, and says yes for now.
- What a peer says it wears is only looked up in the catalogue, never used as it comes.
- **Later, with Stripe:** the browser cannot be trusted to say what was paid for. A Worker should sign what was bought, and the other
  riders' games check the signature. Whether early players keep what they wore for free is the owner's decision.

## Plan
1. `js/wave.js`, `js/sim.js`, `js/match.js`: which sea at which second; waves sized at birth. 2. shaders and `js/main.js`: looks that mix, mist, music, HUD.
3. `js/skins.js`, `js/net.js`: catalogue, sent with the name. 4. the rider shaders. 5. the picker. 6. pictures of every skin in every light, speed
with eight different skins, solo unchanged, phone layouts, real browsers in one match, review. 7. publish on the owner's word.

Rooms get a new version number, so an old cached page and a new one never share a sea they would see differently.
