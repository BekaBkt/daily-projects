# 052 · Sprite Atlas Packing

**Type:** Algorithm · **Stack:** TypeScript (strict), Vitest · **Date:** 2026-12-31

Icons, emoji sheets, game sprites and WebGL glyph caches all end up in the same place: one big texture with every image packed into it, so the page loads one file and the GPU binds one texture. Packing rectangles optimally is NP-hard, so real tools use heuristics. This project is a dependency-free MaxRects packer, the algorithm behind most texture-atlas tools: a `MaxRectsBin` that places one sprite at a time, and `packAtlas()` that sorts the sprites, finds the smallest page that holds them, adds padding against texture bleeding, and spills over into extra pages when they don't fit in `maxSize`.

```
┌──────────────┬───────┐      After placing A, the free space is an L.
│              │       │      MaxRects keeps it as two overlapping
│      A       │   1   │      maximal rectangles:
│              │       │        1 = the full-height strip on the right
├──────────────┘       │        2 = the full-width strip along the bottom
│        2             │      A guillotine split would cut one of them
└──────────────────────┘      short and lose the corner for big sprites.
```

## Approach

1. **Track maximal free rectangles.** The bin keeps every empty rectangle that cannot grow in any direction. They overlap, so any spot where a sprite fits shows up as a free rectangle that contains it.
2. **Score every fit.** For each free rectangle (and its 90° turn when rotation is on) the bin scores the placement and takes the best one at that rectangle's top-left corner. The default, best short side fit, picks the spot that leaves the smallest leftover on the tighter side. Best area fit and bottom-left are there to compare.
3. **Split what the sprite covers.** Every free rectangle the new sprite overlaps is replaced by up to four pieces: the parts left, right, above and below the sprite, each spanning the full other dimension.
4. **Prune only the new pieces.** A piece inside another free rectangle is dropped. The untouched rectangles were already maximal, so they can't sit inside anything new, and only the new pieces need checking.
5. **Search for the page size.** `packAtlas` sorts sprites by longest side, then area. With `powerOfTwo` it tries every power-of-two page from smallest area up, skipping sizes too small by area alone. Without it, it binary-searches the side of a square page and trims the result to the sprites' bounding box.

## Key points

- **Padding goes on one side.** Every sprite is packed `padding` pixels bigger on its right and bottom, and the bin is that much bigger too. Sprites end up `padding` apart, with no wasted gutter along the last column and row.
- **Sorting matters more than the heuristic.** Big sprites go first, while the space is still open. On 200 mixed sprites all three heuristics land within 2 points of each other, at around 93–95 % occupancy.
- **Power-of-two pages cost space.** The same sets average 76 % occupancy as power-of-two pages, because the page rounds up to the next size. Use it only for targets that still need it.
- **The size search finds a small page, not a proven minimum.** Packing isn't strictly monotonic in page size, so a square that fails can sit next to a smaller one that works. The binary search is O(log maxSize) packs and has been tight enough in practice.
- **Nothing loops forever.** Sprites larger than `maxSize` are returned in `oversized`. Every other sprite fits an empty page, so each spill-over page places at least one.
- **Deterministic output.** Ties keep the free list order and sorting is stable, so the same input gives the same atlas. That keeps cache-busting hashes stable between builds.

## Complexity

n = sprites, F = free rectangles (in practice a small multiple of the placed sprites).

| Operation | Time |
| --- | --- |
| `MaxRectsBin.insert` | O(F) to score, O(F + k·F) to split and prune k new pieces |
| One full pack | O(n · k · F); F stays near linear in n on real sprite sets |
| `packAtlas` (free size) | O(log maxSize) packs |
| `packAtlas` (power of two) | at most (log₂ maxSize + 1)² packs, usually a few |
| Memory | O(n + F) |

200 mixed sprites pack into a single trimmed page in about 10–15 ms, binary search included.

## What I practiced

- **Keeping overlapping free rectangles instead of a split tree.** I'd only built guillotine packers before. Here the free space is a set of maximal rectangles, and the work moves into the invariant: after every placement, nothing in the list may sit inside anything else.
- **Pruning only what changed.** Once I noticed the untouched rectangles were already maximal, pruning stopped being "compare everything with everything". I only check the new pieces against the rest, and two equal pieces keep exactly one copy.
- **Testing invariants over random input.** Seeded random sprite sets are packed with every heuristic, rotation, padding and size mode. The tests check bounds, the padding gap between every pair of sprites, rotated sizes, and that the free list stays maximal after each insert.

## How to run

```bash
npm install
npm test           # vitest run
npm run typecheck  # strict tsc over solution and tests
```

```ts
import { packAtlas } from "./solution";

const { pages, oversized } = packAtlas(
  icons.map((icon) => ({ id: icon.name, width: icon.width, height: icon.height })),
  { maxSize: 2048, padding: 2, allowRotation: false },
);

for (const page of pages) {
  const canvas = new OffscreenCanvas(page.width, page.height);
  const ctx = canvas.getContext("2d")!;
  for (const sprite of page.sprites) {
    ctx.drawImage(images.get(sprite.id)!, sprite.x, sprite.y);
  }
  // Write the canvas out, plus a JSON map of id → { x, y, width, height } for CSS or UV lookups.
}
```
