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
| Pause, restart, mute | Esc, R, M | Pause button | |

Embers, tricks and tube time fill the lamp, and the harder the trick the more it gives. Lighting a stack fills it
completely. Waves change size every time they rise, and about one in ten is huge: bring speed or a full lamp to
fly off the top. The bigger the wave, the longer its tube.

Four seas: Glasswater, Stackyard and Moonpull by night, and Bluewater in plain daylight, with clear water over a
reef and nothing but giants.

## Files

- `js/wave.js` the sea: endless rows of waves whose peaks rise, break both ways and re-form. The physics and the vertex shader share it
- `js/sim.js` riding, flight, scoring, sea stacks, the four seas (`LEVELS`) and the demo rider
- `js/shaders.js` sky, water, foam, basalt, lamplighter, particles, post
- `js/gfx.js` WebGL2 setup, generated textures, the GPU particle ring, levels of detail and frame order
- `js/audio.js` surf, wind and generative music
- `js/main.js` input, camera, pose, spray, HUD, menus

Tests: `node --test test/`
