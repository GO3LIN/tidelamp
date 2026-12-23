# Tidelamp

A night surfing game. You are a lamplighter on a sea the moon has pulled upright: work the face,
get under the curtain, fly off the top, and keep the lamp lit.

Raw WebGL2 and Web Audio. No engine, no libraries, no assets, no build step.

**Play:** open `index.html`.

| | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Climb / drop, spin in the air | ← → or A D | left thumb | left stick |
| Crouch, release to spring; hold in the air to grab | Space | hold right side | A |
| Tumble in the air | ↑ ↓ or W S | left thumb | left stick |
| Stall, to let the tube reach you | ↓ or Shift | left thumb down | B or LT |
| Pause, restart, mute | Esc, R, M | Pause button | |

Embers and tube time fill the lamp. If it is above the dashed line when you fall, it relights you;
each relight costs more, and there are three at most.

## Files

- `js/wave.js` the wave's shape: one folded curve, shared by the physics and the vertex shader
- `js/sim.js` rules, physics, scoring, the three swells (`LEVELS`) and the demo rider
- `js/shaders.js` sky, water, lamplighter, spray, post
- `js/gfx.js` WebGL2 setup and frame order
- `js/audio.js` surf, wind and generative music
- `js/main.js` input, camera, pose, HUD, menus

Tests: `node --test test/`
