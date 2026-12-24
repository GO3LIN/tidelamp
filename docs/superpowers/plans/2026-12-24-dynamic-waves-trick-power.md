# Dynamic Waves and Trick Power Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Waves that change size each time they rise, with rare giants; tubes that last longer the bigger the wave; tricks that fill the lamp by difficulty.

**Architecture:** Size moves from the row to the peak. `Sea.peak` rolls a height in metres per cycle and derives the peel, tube length and width from it. The vertex shader reads the same four numbers per peak. `Sim.trick` takes lamp power.

**Tech Stack:** Plain JS, WebGL2, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-dynamic-waves-trick-power-design.md`

## Global Constraints
- Physics and shader describe the same water. No libraries, no build step.
- Usual / huge heights: Glasswater 4-9 / ~16, Stackyard 5-12 / ~20, Moonpull 7-15 / ~26 m. About 1 rise in 10 is huge.
- Baseline tube, entered as it opens, hands off: 8-9 s at every size. Target ~12 s small, ~20 s huge.

## Review Focus
- A giant next to a giant: rows must still join without a seam (existing seam test, plus shapes stay inside the row).
- A size change must happen while the peak is flat (existing continuity test, run across cycle ends).
- A hands-off rider must not get stuck under a giant (existing "doing nothing" test).
- A failed landing, or tricks at a high multiplier, must not give extra power.
- Lamp power never passes 100.

### Task 1: Waves and tubes
**Files:** `js/wave.js`, `js/shaders.js` (WAVE), `js/gfx.js` (`rows`), `js/main.js` (`spray`), `js/sim.js` (`LEVELS`), `test/sim.test.js`

**Interfaces:** `LEVELS[i].H = [lo, hi]` usual range, `LEVELS[i].huge` metres. `Sea.peak(k, j) -> [R, rise in metres over row.low, gate, L, peel, size]`; the first four go to `uCells`.

- [x] Failing tests: sizes vary between cycles of one peak; 5-16% of rises are huge; the tallest water is near `huge`; every shape is monotonic and inside its row; a giant's tube outlasts a small one by 1.4x and every tube lasts over 10 s
- [x] Implement; run `node --test test/`; all pass
- [x] Look at a giant in the browser: no creases, holes or overlaps, console clean

### Task 2: Trick power
**Files:** `js/sim.js` (`trick` and its callers), `js/main.js` (`handle`), `index.html` (gauge pulse), `README.md`, `test/sim.test.js`

**Interfaces:** `Sim.trick(name, pts, power)`; the `trick` event carries `power`.

- [x] Failing tests: top turn 8, a 360 about 20, big combos capped at 45, multiplier makes no difference, a fall gives nothing, never past 100
- [x] Implement with sparks and pulse (no pulse under reduced motion); all tests pass
- [x] See it in the browser
