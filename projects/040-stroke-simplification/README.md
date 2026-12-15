# 040 · Stroke Simplification

**Type:** Algorithm · **Stack:** TypeScript (strict), Vitest · **Date:** 2026-12-15

A pen or finger on a canvas fires `pointermove` dozens of times per stroke segment, and with `getCoalescedEvents()` even more. Storing, syncing or rendering every sample makes drawing apps, signature pads and whiteboards heavy for no visible gain. This project implements Ramer–Douglas–Peucker line simplification with no dependencies: `simplifyStroke(points, tolerance)` keeps the fewest points that stay within `tolerance` pixels of the original, and `toPathData` turns the result into a compact SVG `d` attribute.

```
input    ●·•·•·●··•·•··●              tolerance = 1px
          \           /
           •·•·●·•·•·•

1. connect first and last point
2. find the point furthest from that segment
3. further than tolerance? keep it and repeat on both halves
4. otherwise drop everything in between
```

## Approach

1. **Radial pre-pass** (`simplifyRadial`). Walk the stroke once and drop every sample closer than `tolerance` to the last kept one. When the pen moves slowly this removes most of the input for O(n).
2. **Douglas–Peucker** (`simplifyDouglasPeucker`). Start with the span from the first to the last point. Find the point with the largest distance to that segment. If it is within tolerance, the whole span collapses to its two ends. Otherwise mark it as kept and push both halves onto a stack.
3. **Collect** the marked points in input order, so the output is a subsequence of the input made of the same objects.
4. **Serialize** with `toPathData`, rounding to a fixed number of decimals and trimming trailing zeros.

## Key points

- **Distance to the segment, not the line.** The textbook formula measures to the infinite line through both ends. A stroke that goes right and then comes back has every point on that line, so it would collapse to a stub. Clamping the projection to the segment keeps the turn.
- **Stack instead of recursion.** The split tree can get deep on long or awkward strokes. An explicit stack of `[first, last]` pairs plus a `Uint8Array` keep mask means a 200,000-point recording never touches the call stack limit.
- **Squared distances.** All comparisons use `tolerance²` and squared distances, so the inner loop has no `Math.sqrt`.
- **A real error bound.** Every dropped point is within `tolerance` of the output segment that spans it. The tests check this on 40 random strokes at four tolerances. With the radial pre-pass the bound loosens to at most `2 × tolerance`, which is why `highQuality: true` exists.
- **Monotonic in tolerance.** The split point is the arg-max, which does not depend on the tolerance; only the decision to split does. So a larger tolerance always keeps a subset of the points, which makes a "detail" slider behave predictably. There is a test for that too.
- **Small inputs are copied.** Fewer than three points come back as a new array, so callers can mutate the result without touching their source.

## Complexity

n = number of input points, k = number of kept points.

| Step | Time | Space |
| --- | --- | --- |
| Radial pre-pass | O(n) | O(n) output |
| Douglas–Peucker, balanced splits (typical) | O(n log n) | O(n) mask + stack |
| Douglas–Peucker, worst case (one point peeled per split) | O(n²) | O(n) |
| Output collection | O(n) | O(k) |
| `toPathData` | O(k) | O(k) |

A 200,000-point spiral simplifies to about 1,200 points in about 20 ms with plain Douglas–Peucker in Node and about 9 ms with the radial pre-pass.

## What I practiced

- **Turning recursion into an explicit stack.** The recursive version is five lines, but its depth depends on the data. Replacing it with a stack of index pairs and a keep mask was a small change, and it made the function safe on any input without changing its output.
- **Testing a guarantee instead of exact output.** Exact outputs only made sense for an L shape and a straight line. For random strokes I wrote a `maxDeviation` helper that maps the output back to input indices and measures every dropped point against its spanning segment, so the test checks the actual promise of the algorithm.
- **Finding where my mental model was wrong.** I first used the distance to the infinite line, like most write-ups do. The doubling-back test failed straight away, and the fix was clamping the projection to the segment. A later `toFixed` test also failed because `12.345` is stored as `12.3449…` in binary, which I now remember when picking fixtures for rounding.

## How to run

```bash
npm install
npm test           # vitest run
npm run typecheck  # strict tsc over solution and tests
```

```ts
import { simplifyStroke, toPathData, type Point } from "./solution";

const path = document.querySelector<SVGPathElement>("#ink")!;
let stroke: Point[] = [];

canvas.addEventListener("pointermove", (event) => {
  if (event.buttons !== 1) return;
  for (const e of event.getCoalescedEvents()) stroke.push({ x: e.offsetX, y: e.offsetY });
  path.setAttribute("d", toPathData(stroke));
});

canvas.addEventListener("pointerup", () => {
  path.setAttribute("d", toPathData(simplifyStroke(stroke, 1)));
  stroke = [];
});
```
