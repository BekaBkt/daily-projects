# 025 · Smooth Shadows

**Type:** mini-app · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-11-29

A generator for layered `box-shadow`s. One shadow with a big blur looks flat because real light falls off gradually, so the usual trick is to stack several shadows that grow in offset and blur. The annoying part is opacity: stacking five shadows at 0.2 each comes out far darker than 0.2. This app takes the opacity you actually want, splits it across the layers so they composite back to that value, and gives you the CSS. A toggle puts a single shadow with the same distance, blur and opacity next to it, so the difference is easy to see.

## Features

- Sliders for layer count, distance, direction, blur, spread and opacity, plus a curve exponent for how offsets bunch up near the box and a falloff for how much the far layers fade
- Four presets (Subtle, Card, Floating, Sharp) shown as toggle buttons with `aria-pressed`, which light up again if you drag back to a preset's values
- Live preview on a surface color you pick, with a hover/focus lift on the cards
- Generated `box-shadow` with modern `rgb(r g b / a)` colors, one layer per line, and a Copy button that reports through a `role="status"` region
- Layer breakdown table with each layer's offset, blur, spread and alpha, and the composite opacity next to the naive sum of alphas
- Settings live in the URL hash (written with `replaceState`, so dragging doesn't spam the history), so a shadow can be shared as a link
- Native range inputs with `aria-valuetext` like "90° (down)" or "22%", visible focus rings, light/dark theme, and no lift animation under `prefers-reduced-motion`

## What I practiced

- **Splitting alpha so it composites back.** Layers stack as `1 - Π(1 - aᵢ)`, not as a sum. If every layer gets `aᵢ = 1 - (1 - target)^(wᵢ / Σw)`, the product collapses to `(1 - target)^(Σw/Σw) = 1 - target` for any weights, so the falloff slider can shift opacity from far layers to near ones without changing the overall darkness. The composite only holds where all layers overlap, which is right at the edge of the box, but that's the part your eye reads as "how dark the shadow is".
- **Easing the geometry instead of the color.** Offset and blur for layer `i` use `(i / n)^curve`, so with a curve of 2 most layers sit close to the box and only the last one reaches the full distance. Spread grows linearly, since a negative spread on the near layers is what keeps a long shadow from peeking out at the sides.
- **Bounded state from the URL.** Everything is a slider, so instead of a draft/parse step like in the type scale app, `stateFromHash` clamps and snaps each value to its range and step (and trims float noise like `0.30000000000000004`), and rejects colors that aren't `#rrggbb`. A hand-edited link can't put the UI into a state the controls can't show.

## Run

```bash
npm install
npm run dev
```
