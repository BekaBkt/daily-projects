# 028 · Squarified Treemap

**Type:** Algorithm · **Stack:** TypeScript (strict), Vitest · **Date:** 2026-12-02

Bundle analyzers, disk usage views and portfolio breakdowns all draw treemaps, and the hard part is not the drawing but deciding where each rectangle goes. This project implements the squarified layout from Bruls, Huizing and van Wijk (2000) with no dependencies: `squarify` splits a rectangle into tiles whose areas match the input values while keeping them close to square, `sliceAndDice` is the classic strip layout it improves on, and `nestedTreemap` lays out a whole hierarchy with padding so parents stay visible around their children. The output is plain `{ x, y, width, height }` rects, ready for SVG, canvas or absolutely positioned divs.

```
values 6 6 4 3 2 2 1 in a 6 × 4 box

┌─────────┬──────┬────┐
│    6    │  4   │ 3  │
│         │      │    │
├─────────┼────┬─┴──┬─┤
│    6    │ 2  │ 2  │1│
│         │    │    │ │
└─────────┴────┴────┴─┘
```

## Approach

1. Sort the values largest first and scale them so they sum to the container's area.
2. Take the shorter side of the free space. Keep adding the next area to the current row along that side as long as the row's **worst aspect ratio** does not get worse.
3. When adding one more would make it worse, fix the row in place (as a column on the left if the free space is wide, a strip on top if it is tall) and continue in what is left.

The worst ratio of a row with total `s`, largest area `r⁺` and smallest `r⁻` laid along a side `w` is `max(w²·r⁺ / s², s² / (w²·r⁻))`. Because the input is sorted, `r⁺` is the row's first area and `r⁻` the one being added, so each step is O(1) with a running sum.

## Key points

- **Greedy, not optimal.** Finding the layout with the best aspect ratios is NP-hard. The squarified heuristic stops a row at the first local worsening, which is good enough in practice: on 200 random sets of 30 values the mean tile ratio stays under 3, against more than 10× that for slice-and-dice.
- **Input order out, layout order in.** Items are laid out largest first, but `squarify` returns one tile per input item in input order with its original `index`, so callers can zip results with their data. Ties sort by index, which keeps the layout deterministic between renders.
- **No hairline gaps.** Positions are accumulated, and the last tile in each row and the whole final row snap to the container's edge, so float drift never leaves a 0.0000001 px seam in SVG.
- **Edge cases.** Zero values get an empty rect at the origin, a zero-size container yields empty rects, and negative, `NaN` or infinite values throw a `RangeError` naming the index (or the leaf, for trees).
- **Nested layouts.** `nestedTreemap` sums leaf values bottom-up once, then squarifies each level inside its parent inset by `padding` (clamped so tiny tiles never invert). Tiles come back parents first, which is the paint order, with a `path` for labels and keys and an optional `maxDepth` for drill-down views.
- **Tests.** The exact rects from the paper's example, order and offset handling, edge snapping, validation, 500 seeded random layouts checked for containment, proportional area and zero overlap, an aggregate aspect-ratio comparison with slice-and-dice, and the nested invariants.

## Complexity

n = items (or nodes for the nested layout).

| Function | Time | Space |
| --- | --- | --- |
| `squarify` | O(n log n), the sort; the layout pass is O(n) | O(n) |
| `sliceAndDice` | O(n) | O(n) |
| `nestedTreemap` | O(n log k), k = largest number of siblings | O(n) |

100,000 values squarify into a 1920 × 1080 box in about 100 ms in Node.

## What I practiced

- **Reading the paper's invariant instead of its pseudocode.** The pseudocode recomputes the worst ratio over the whole row on every step. Once I saw that only the sum, max and min matter and that sorting fixes max and min for free, the inner check became O(1).
- **Separating layout order from output order.** Returning tiles in layout order would break every caller that zips them with data. Carrying the original index through the sort and writing each rect into its slot keeps input order without a second pass.
- **Property tests for geometry.** Exact coordinates are only worth checking for one known case; for everything else I check what must always hold (inside the box, area ∝ value, no overlap), and the edge-snapping test is what pins down the float seam on the last row.

## How to run

```bash
npm install
npm test           # vitest run
npm run typecheck  # strict tsc over solution and tests
```

```tsx
import { squarify } from "./solution";

const tiles = squarify(files, { x: 0, y: 0, width: 640, height: 400 }, (f) => f.bytes);

<svg viewBox="0 0 640 400" role="img" aria-label="Bundle size by file">
  {tiles.map(({ item, rect }) => (
    <rect key={item.path} {...rect}>
      <title>{`${item.path}: ${item.bytes} bytes`}</title>
    </rect>
  ))}
</svg>;
```
