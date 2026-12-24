# Tidelamp

A night surfing game on an open sea. You are a lamplighter: ride up the face of one wave, fly off
the top, land on the back, race to the next, and light the dark basalt stacks as you find them.
There is no game over. End the ride when you like.

Raw WebGL2 and Web Audio. No engine, no libraries, no assets, no build step.

**Play:** https://go3lin.github.io/tidelamp/ or open `index.html`.

| | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Steer, spin in the air | ← → or A D | left thumb | left stick |
| Crouch, let go at the lip to jump higher; hold in the air to grab | Space | hold right side | A |
| Burn the lamp for speed | ↑ or W on the water, Shift anywhere | left thumb up | X or RT |
| Tumble in the air | ↑ ↓ or W S | left thumb | left stick |
| Slow down, to let a tube form around you | ↓ or S | left thumb down | B or LT |
| Pause, restart, mute | Esc, R, N | Pause button | |
| Map, full screen | M, F | tap the map, Full screen button | |

Embers, tricks and tube time fill the lamp, and the harder the trick the more it gives. Lighting a stack fills it
completely. Waves change size every time they rise, and about one in ten is huge: bring speed or a full lamp to
fly off the top. The bigger the wave, the longer its tube.

Four seas: Glasswater, Stackyard and Moonpull by night, and Bluewater in plain daylight, with clear water over a
reef and nothing but giants.

## Riding together

Up to eight riders share the sea for five minutes, and the highest score wins. The sea changes every minute, for everybody at
once: Glasswater, Stackyard, Moonpull, Bluewater, and a storm to finish, with the biggest waves of all. **Quick play** drops you in with whoever is
around; a **private room** gives you a link to send. The first rider to reach a stack lights it, and five times a match a
ring opens near the middle of the pack: a beacon that pays more the more riders are in it, a rush for shared embers, or a
contest for the best trick.

It is plain WebRTC between browsers, with no game server. The sea is worked out from a number and a clock, so only riders
and scores are sent. Public WebTorrent trackers introduce browsers to each other, and what they pass on is encrypted. Quick play
runs only through a relay, so strangers cannot see each other's IP address; it needs the small Worker in `worker/`.

## Your rider

Six riders, six boards and six lantern flames, chosen under **Your rider** or beside your name in **Ride together**. Drag to turn
the rider round. The others see what you wear, and your scarf takes your colour in the match. Everything is free for now.

`js/skins.js` is the catalogue. Ids are for ever, because they are what browsers store and send. `owned(kind, id)` is the one
place that decides who may wear what, and today it says yes to everything. It runs in the player's own browser, so it is not
enough to sell with: that needs a purchase record signed by a server, which the other riders' games can check.

## Files

- `js/wave.js` the sea: endless rows of waves whose peaks rise, break both ways and re-form. The physics and the vertex shader share it
- `js/sim.js` riding, flight, scoring, sea stacks, the seas (`LEVELS`) and the demo rider
- `js/shaders.js` sky, water, foam, basalt, particles, post
- `js/skins.js` riders, boards and flames to choose from
- `js/riders.js` how each of them is drawn: one shader per rider, all by formula
- `js/gfx.js` WebGL2 setup, generated textures, the GPU particle ring, levels of detail and frame order
- `js/audio.js` surf, wind and generative music
- `js/match.js` the shared clock, rounds, challenges and the other riders
- `js/net.js` rooms over WebRTC
- `js/map.js` the map
- `worker/` hands out passes for the relay
- `js/main.js` input, camera, pose, spray, HUD, menus

Tests: `node --test test/`
