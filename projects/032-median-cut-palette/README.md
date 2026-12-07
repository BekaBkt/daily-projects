# 032 · Median Cut Palette

**Type:** Algorithm · **Stack:** TypeScript (strict), Vitest · **Date:** 2026-12-07

Music players tint the screen with the album cover's colors, image grids show a colored placeholder before the photo loads, and theme generators pull an accent color out of a logo. All of these need the same thing: the handful of colors that best describe an image. This project implements median cut color quantization with no dependencies. `extractPalette` takes the RGBA bytes from `ImageData.data` and returns up to k swatches with hex, population and share, largest first; `nearestIndex` and `remap` map any color or whole image onto that palette, which is how you preview what k colors actually capture.

```
RGB cube, one box          split the longest side        keep splitting the box
holding every pixel        near the median pixel          that matters most

 ┌──────────────┐           ┌───────┬──────┐              ┌───┬───┬──────┐
 │ ·  ·· ·   ·  │           │ ·  ·· │ ·  · │              │ · │·· │ ·  · │
 │  ·· ·    · · │    →      │  ·· · │  · · │      →       ├───┴───┤  · · │
 │ ·   ··  ·    │           │ ·   ··│ ·    │              │ ·   ··│ ·    │
 └──────────────┘           └───────┴──────┘              └───────┴──────┘
                                                          one swatch per box
```

## Approach

1. **Histogram.** Drop each opaque pixel into a 32 × 32 × 32 grid of bins (5 bits per channel), counting pixels and summing their real 8-bit values per bin. After this pass the image is never read again.
2. **Start** with one box: the tightest bounds around every populated bin.
3. **Split** the chosen box along its longest side. Walk that axis slice by slice until the running pixel count reaches half, then cut between that median and the far end of the longer half. Shrink both halves to their populated bins.
4. **Choose** which box to split next: by pixel count for the first 75% of the target, then by count × volume for the rest.
5. **Average** each box's pixel sums into one color, and sort the swatches by population.

## Key points

- **Two phases of splitting.** Splitting by population alone keeps carving up the colors that cover most of the image, so a red logo on a grey photo never gets its own swatch. Weighting the last quarter of the splits by volume favors boxes that span a lot of color space. The test with a grey ramp and 1% red pixels finds the red at k = 6 with the default and misses it with `populationFraction: 1`.
- **Cutting past the median.** A cut exactly at the median keeps populations balanced, but a small, distant cluster stays glued to its large neighbor for several more splits. Moving the cut into the longer half, as Leptonica's MMCQ does, separates it a split or two sooner. Both halves always keep pixels, because a tight box has populated first and last slices and the cut is clamped between them.
- **Real averages, not bin centers.** Each bin keeps the sum of the actual channel values, so two pixels at 10 and 12 that share a bin average to 11, not to the bin's midpoint. Swatches come back as colors that were really in the image.
- **Fewer colors when there are fewer.** A box that is a single bin cannot split. If the image has three distinct colors and you ask for eight, you get three, not five duplicates.
- **Inputs.** Pixels below `alphaThreshold` (default 125) are skipped, so transparent PNG edges do not pull the palette toward black. `quality: n` reads every nth pixel. Fully transparent or empty input returns `[]`; bad lengths and out-of-range options throw a `RangeError` naming the option.
- **Matching colors.** `nearestIndex` uses the "redmean" weighted RGB distance, which is as cheap as Euclidean but tracks perceived difference better. `remap` caches the lookup per distinct color, since photos repeat a lot of them.
- **Tests.** Exact results for flat colors, real averaging inside a bin, alpha and sampling, validation, 50 seeded random images checked for population totals, sort order, valid channels and determinism, and a check that mean error drops as k grows on a noisy three-cluster image.

## Complexity

n = pixels read (`width × height / quality`), k = colors, B = 2^(3·bits) bins (32,768 at the default).

| Step | Time | Space |
| --- | --- | --- |
| Histogram | O(n) | O(B) |
| Splitting | O(k · B) worst case, each split scans its box; boxes shrink fast in practice | O(k) |
| `extractPalette` total | O(n + k · B) | O(B) |
| `remap` | O(n · k), at most once per distinct color | O(distinct colors) |

A 1920 × 1080 frame gives 8 colors in about 40 ms in Node, about 12 ms with `quality: 10`. For thumbnails and covers, drawing the image to a small canvas first is the bigger win.

## What I practiced

- **Turning a per-pixel algorithm into a per-bin one.** Textbook median cut sorts pixels inside every box. Building the histogram once and splitting over bins made the cost of each split independent of image size, and keeping value sums next to counts meant the coarser grid cost no color accuracy.
- **Reading why a tweak exists before copying it.** I first cut exactly at the median, and my outlier test failed: the red stayed merged with the greys even at k = 8. Working through MMCQ's "cut into the longer half" and the population/volume phases showed they solve that exact problem, and the test now checks the difference.
- **Testing a heuristic without snapshotting it.** Exact palettes are only worth asserting for trivial images. For the rest I check what must hold (populations add up, sorted, deterministic, error shrinks with k) so I can tune the splitting rule without rewriting the tests.

## How to run

```bash
npm install
npm test           # vitest run
npm run typecheck  # strict tsc over solution and tests
```

```ts
import { extractPalette } from "./solution";

const img = await createImageBitmap(await (await fetch(coverUrl)).blob());
const canvas = new OffscreenCanvas(64, 64); // a thumbnail is plenty
const ctx = canvas.getContext("2d")!;
ctx.drawImage(img, 0, 0, 64, 64);

const [dominant] = extractPalette(ctx.getImageData(0, 0, 64, 64).data, {
  colorCount: 5,
});
document.body.style.setProperty("--accent", dominant?.hex ?? "#888");
```
