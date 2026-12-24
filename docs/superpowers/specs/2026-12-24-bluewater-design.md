# Bluewater: a realistic daylight sea

**Why:** a sea to enjoy for the water itself: real light, crystal clear, no pink and no fantasy glow, giants only.

- **Light:** late-morning sun, blue sky, soft white clouds. No stars, moon, aurora, glowing water, glowfish or purple haze.
- **Water:** clear turquoise where thin, deep blue where thick; sun through the wave faces; pale sand and reef with
  moving caustics visible between waves. Plain white foam and spray.
- **Waves:** all 15-25 m, about 1 in 10 near 32 m, rows further apart. The sea carries a rider up them.
- **Kept:** rider, lamp, tricks, embers, stacks, all in daylight. Stacks are natural grey rock.
- **Goals:** light 5 stacks, 15 s in the tube, score 100,000.
- The three night seas look and play exactly as before.

**Approaches:** (1) *chosen:* a daylight branch (`uDay`) in the existing sky, water, rock and post shaders; (2) recolour
only: still the night sea behind a blue filter; (3) a separate renderer: the waves would have to be kept in step twice.

**Plan:** 1. level data and rules, with tests. 2. daylight in the shaders and `LOOKS`. 3. menu fits four seas on small
screens. 4. compare the night seas before and after, check speed, review, deploy.
