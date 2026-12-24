# Riding together: peer-to-peer matches

**Why:** ride with friends from a link, or with whoever is around, for the best score in five minutes.

## What players get
- **Quick play:** everyone lands in the same open room; the first one in hosts. Full at 8, the next player opens another.
  Alone, you ride at once; a second rider starts a 10 s countdown. Latecomers join the running match; the next starts 20 s after the podium.
- **Private room:** a link to share, the host starts, rematch after the podium.
- **Unchained:** a storm sea, 18-30 m waves with giants near 40 m, rain, rough water, no pink.
- **Match:** 5 minutes, side by side at the start, names, colours, live ranking, podium. Pausing does not stop the clock.
- **Stacks:** the first rider there lights it, in their colour, and takes the points.
- **Challenges:** five per match, announced 20 s ahead, 30 s long, placed near the middle of the pack.
  Beacon: a ring paying 120/s for each rider inside, to each rider inside. Ember rush: 36 shared embers, 400 each, first come.
  Best trick: the biggest single trick in the ring takes 5,000, the second 2,500.
- **Map** in the corner, bigger with M (mute moves to N). **Full screen** button and F. Both in solo too.

## How it works
- The sea is a function of seed and clock, so only those are shared, plus riders, scores, stacks and embers.
- Raw WebRTC, a full mesh, two channels per pair (ordered; fast and lossy). Public WebTorrent trackers pass the first
  offer and answer, sealed with a key made from the room code. After one connection, introductions go through the room.
  Two riders who cannot reach each other talk through a third.
- The host is whoever has been there longest. It only decides rounds and challenges; anyone can take over.
- **IP addresses:** Quick play is relay-only (`iceTransportPolicy: 'relay'`) and is unavailable without the relay: it
  never falls back to direct. Private rooms go direct, with the relay as a backup. A Cloudflare Worker (`worker/`) holds
  the relay key and hands out short-lived passes.
- Scores are what each browser says they are. Fine among friends, not for a public table.

**Approaches:** (1) *chosen:* mesh, trackers for introductions, relay for strangers; (2) everything through the host:
the match dies with them; (3) hand-copied invite codes: no third party, but hopeless for open rooms.

## Plan
1. `js/sim.js` the sea, start anywhere in time, shared embers. 2. `js/match.js` clock, rounds, challenges, ghosts, with tests.
3. `js/net.js` rooms, with tests on fake connections. 4. `worker/`. 5. storm in the shaders. 6. screens, HUD, map, other riders in
`js/main.js`, `js/map.js`, `index.html`. 7. several real browsers in one room; solo seas unchanged; speed; review. 8. relay
key, then publish on the owner's word.

## What must hold (each has a test or a browser check)
- A host who leaves, mid-countdown or mid-match, changes nothing for the others.
- A tab hidden for a minute comes back to the same sea as everyone else.
- Nonsense from a peer (NaN, huge strings, markup in a name) does nothing.
- Quick play never offers a non-relay address. Solo seas play and look as before.
