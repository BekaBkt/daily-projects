# 045 · SVG Path Inspector

**Type:** mini-app · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-22

A tool for reading the `d` attribute of an SVG path, the thing every icon export is full of. You paste something like `M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5…` and it splits it into segments, draws the path with the selected segment highlighted (control points, handles, and for arcs the full ellipse the arc is cut from), and rewrites the whole path as all-absolute or all-relative commands with the precision you choose. The parser follows the SVG 2 path grammar by hand, so it copes with minified data like `L10-5.5.5.5` and arc flags with no separators (`a20 20 0 11 0 40`). No dependencies besides React.

## Features

- All ten commands in both cases, implicit linetos after `M`, repeated argument groups without a letter, `z` resetting the current point to the subpath start
- `S` and `T` show the reflected control point (filled handle) and say where it came from
- Arcs: endpoint-to-center conversion draws the source ellipse, and the inspector flags radii that were too small and got scaled up, or a zero-radius arc drawn as a line
- Exact bounding box (Bézier and arc extrema, not sampling), per-segment length, input and output size in characters
- Errors with the position (`C at 5 needs 6 numbers, found 3.`) in a `role="status"` region, `aria-invalid` on the textarea, and the last valid path stays on screen while you type
- Segment list with roving tabindex and Arrow/Home/End keys, click a segment in the preview to select it, fill and fill-rule toggles, copy buttons, light/dark themes, transitions only without `prefers-reduced-motion`

## What I practiced

- **Tokenizing a grammar that barely has separators.** A sticky regex (`/y`) for numbers makes `1.5.5` read as `1.5` and `.5`, and `10-2` as `10` and `-2`, without any lookahead hacks. Arc flags are the exception: they're single characters, so `0140` after the rotation is `0`, `1`, `40`, and they need their own reader.
- **Arc endpoint → center parameterization.** Following the SVG 2 implementation notes step by step: rotate into the ellipse's frame, scale radii by `√Λ` when `Λ > 1`, pick the center sign from `largeArc !== sweep`, then fix `Δθ` by the sweep flag. Once I had the center form, arc points, lengths and extrema were all easy.
- **Exact bounds instead of sampling.** For Béziers I solve the derivative per axis (a quadratic for cubics, linear for quads) and keep roots in `(0, 1)`. For a rotated ellipse, `dx/dθ = 0` at `atan2(-ry·sin φ, rx·cos φ) + kπ`. I checked the box against Chromium's `getBBox()` on six paths, including a scaled arc, and it matched to three decimals; the absolute and relative rewrites render the same box too.

## Run

```bash
npm install
npm run dev
```
