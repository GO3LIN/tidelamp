# Dynamic waves and trick power

**Why:** a less uniform sea with the odd giant, and a loop: tricks earn lamp power, power gets you up the giants.

## What it does
- Every time a peak rises it gets a new height. Mostly small or medium, some big, about 1 in 10 huge.

  | Sea | Usual | Huge |
  |---|---|---|
  | Glasswater | 4-9 m | ~16 m |
  | Stackyard | 5-12 m | ~20 m |
  | Moonpull | 7-15 m | ~26 m |

- Giants: arrive fast or burn the lamp to fly off the top; arrive slow and you crawl over or slide back.
- Tubes last longer on every wave, and longer again the bigger the wave (added by the user at approval).
- Tricks fill the lamp by difficulty: ~8% top turn, ~20% for a 360, up to 45% for the biggest combos. The score
  multiplier does not affect it. Falls give nothing. Lighting a stack still fills it.
- Landing a trick sends lantern-style sparks into the lamp and the gauge pulses.

## Constraints
- Physics (`js/wave.js`) and the vertex shader (`js/shaders.js`) must describe the same water.
- Rows still join without a seam; the water stays continuous along rows and through time.
- No libraries, no build step. Numbers are tuned with the demo rider and may shift a little.

## Approaches
1. **Keep the row spacing, steepen giants' slopes to fit (chosen).** Keeps the pace between waves.
2. Widen the spacing: gentle giants, but long flat stretches everywhere.
3. Scale everything up: simplest, but giants overlap the neighbouring rows.
