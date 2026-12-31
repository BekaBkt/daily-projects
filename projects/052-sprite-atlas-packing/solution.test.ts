import { describe, expect, it } from "vitest";
import {
  containsRect,
  MaxRectsBin,
  overlaps,
  packAtlas,
  type AtlasItem,
  type AtlasPage,
  type Heuristic,
  type Rect,
} from "./solution";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Icon-ish sprites: mostly small squares, some wide banners, a few tall ones. */
function randomSprites(seed: number, count: number): AtlasItem[] {
  const rand = mulberry32(seed);
  const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  return Array.from({ length: count }, (_, i) => {
    const roll = rand();
    const [width, height] =
      roll < 0.6 ? [int(8, 64), int(8, 64)] : roll < 0.85 ? [int(64, 200), int(10, 40)] : [int(10, 40), int(64, 160)];
    return { id: `sprite-${i}`, width, height };
  });
}

/** Sprites stay inside the page and keep `padding` empty pixels between each other. */
function expectValidPage<Id>(page: AtlasPage<Id>, padding = 0) {
  for (const s of page.sprites) {
    expect(s.x).toBeGreaterThanOrEqual(0);
    expect(s.y).toBeGreaterThanOrEqual(0);
    expect(s.x + s.width).toBeLessThanOrEqual(page.width);
    expect(s.y + s.height).toBeLessThanOrEqual(page.height);
  }
  const grown = page.sprites.map((s) => ({ ...s, width: s.width + padding, height: s.height + padding }));
  for (let i = 0; i < grown.length; i++) {
    for (let j = i + 1; j < grown.length; j++) {
      const a = grown[i]!;
      const b = grown[j]!;
      if (overlaps(a, b)) {
        throw new Error(`${String(page.sprites[i]!.id)} and ${String(page.sprites[j]!.id)} are closer than ${padding}px`);
      }
    }
  }
}

function placedSizesMatch(items: readonly AtlasItem[], pages: readonly AtlasPage[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const page of pages) {
    for (const s of page.sprites) {
      const item = byId.get(s.id)!;
      const expected = s.rotated ? [item.height, item.width] : [item.width, item.height];
      expect([s.width, s.height]).toEqual(expected);
    }
  }
}

describe("MaxRectsBin", () => {
  it("fills a bin exactly and then refuses more", () => {
    const bin = new MaxRectsBin(100, 100);
    const placed = [1, 2, 3, 4].map(() => bin.insert(50, 50));
    expect(placed.every(Boolean)).toBe(true);
    expect(new Set(placed.map((p) => `${p!.x},${p!.y}`)).size).toBe(4);
    expect(bin.freeRects).toEqual([]);
    expect(bin.insert(1, 1)).toBeNull();
  });

  it("uses an L-shaped gap that a guillotine split would cut in two", () => {
    const bin = new MaxRectsBin(100, 100);
    bin.insert(60, 60);
    // The free space is an L. MaxRects keeps both arms at full length,
    // so a 40 × 100 strip still fits along the right edge.
    expect(bin.insert(40, 100)).toMatchObject({ x: 60, y: 0, width: 40, height: 100 });
    expect(bin.insert(60, 40)).toMatchObject({ x: 0, y: 60 });
  });

  it("turns a sprite only when allowed", () => {
    expect(new MaxRectsBin(20, 100).insert(100, 20)).toBeNull();
    expect(new MaxRectsBin(20, 100, { allowRotation: true }).insert(100, 20)).toEqual({
      x: 0,
      y: 0,
      width: 20,
      height: 100,
      rotated: true,
    });
  });

  it("keeps padding between sprites but not at the far edges", () => {
    const bin = new MaxRectsBin(100, 48, { padding: 4 });
    expect(bin.insert(48, 48)).toMatchObject({ x: 0, y: 0 });
    expect(bin.insert(48, 48)).toMatchObject({ x: 52, y: 0 });
    expect(bin.insert(1, 1)).toBeNull();
  });

  it("keeps the free list maximal: nothing inside anything else, nothing over a sprite", () => {
    for (const heuristic of ["best-short-side", "best-area", "bottom-left"] as Heuristic[]) {
      const bin = new MaxRectsBin(512, 512, { heuristic, allowRotation: true });
      const used: Rect[] = [];
      for (const item of randomSprites(7, 120)) {
        const p = bin.insert(item.width, item.height);
        if (p) used.push(p);
        const free = bin.freeRects;
        const nested = free.some((a, i) => free.some((b, j) => i !== j && containsRect(a, b)));
        const covered = free.some((a) => used.some((u) => overlaps(a, u)));
        if (nested || covered) throw new Error(`free list broke after ${used.length} sprites (${heuristic})`);
      }
      expect(used.length).toBeGreaterThan(50);
    }
  });

  it("rejects sizes that are not positive integers", () => {
    expect(() => new MaxRectsBin(0, 10)).toThrow(RangeError);
    expect(() => new MaxRectsBin(10, 10, { padding: -1 })).toThrow(RangeError);
    expect(() => new MaxRectsBin(10, 10).insert(2.5, 2)).toThrow(RangeError);
  });
});

describe("packAtlas", () => {
  it("packs equal tiles into a perfectly full power-of-two page", () => {
    const tiles = Array.from({ length: 16 }, (_, i) => ({ id: `tile-${i}`, width: 16, height: 16 }));
    const { pages, oversized } = packAtlas(tiles, { powerOfTwo: true });
    expect(oversized).toEqual([]);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ width: 64, height: 64, occupancy: 1 });
    expectValidPage(pages[0]!);
  });

  it("produces valid pages for every heuristic, with and without rotation and padding", () => {
    const items = randomSprites(42, 150);
    for (const heuristic of ["best-short-side", "best-area", "bottom-left"] as Heuristic[]) {
      for (const allowRotation of [false, true]) {
        for (const padding of [0, 2]) {
          for (const powerOfTwo of [false, true]) {
            const { pages, oversized } = packAtlas(items, { heuristic, allowRotation, padding, powerOfTwo });
            expect(oversized).toEqual([]);
            expect(pages).toHaveLength(1);
            const page = pages[0]!;
            expect(page.sprites).toHaveLength(items.length);
            expectValidPage(page, padding);
            placedSizesMatch(items, pages);
            if (powerOfTwo) {
              expect(Math.log2(page.width) % 1).toBe(0);
              expect(Math.log2(page.height) % 1).toBe(0);
            }
          }
        }
      }
    }
  });

  it("packs real-looking sprite sets densely", () => {
    for (const seed of [1, 2, 3]) {
      const { pages } = packAtlas(randomSprites(seed, 200), { allowRotation: true });
      expect(pages[0]!.occupancy).toBeGreaterThan(0.85);
    }
  });

  it("trims a non-power-of-two page to the sprites it holds", () => {
    const { pages } = packAtlas([{ id: "banner", width: 300, height: 20 }, { id: "icon", width: 20, height: 20 }]);
    const page = pages[0]!;
    const right = Math.max(...page.sprites.map((s) => s.x + s.width));
    const bottom = Math.max(...page.sprites.map((s) => s.y + s.height));
    expect([page.width, page.height]).toEqual([right, bottom]);
    expect(page.width).toBe(300);
    expect(page.height).toBe(40);
  });

  it("spills over into extra pages and sizes the last one to fit", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: i, width: 60, height: 60 }));
    const { pages } = packAtlas(items, { maxSize: 128 });
    expect(pages.map((p) => p.sprites.length)).toEqual([4, 4, 2]);
    expect(pages.slice(0, 2).every((p) => p.width === 128 && p.height === 128)).toBe(true);
    expect([pages[2]!.width, pages[2]!.height]).toEqual([120, 60]);
    const ids = pages.flatMap((p) => p.sprites.map((s) => s.id)).sort((a, b) => a - b);
    expect(ids).toEqual(items.map((item) => item.id));
    pages.forEach((page) => expectValidPage(page));
  });

  it("reports sprites that can never fit instead of looping", () => {
    const { pages, oversized } = packAtlas(
      [
        { id: "huge", width: 300, height: 10 },
        { id: "ok", width: 100, height: 100 },
      ],
      { maxSize: 256, allowRotation: true },
    );
    expect(oversized.map((item) => item.id)).toEqual(["huge"]);
    expect(pages).toHaveLength(1);
    expect(pages[0]!.sprites.map((s) => s.id)).toEqual(["ok"]);
  });

  it("returns no pages for no sprites", () => {
    expect(packAtlas([])).toEqual({ pages: [], oversized: [] });
  });

  it("is deterministic for the same input", () => {
    const items = randomSprites(99, 80);
    expect(packAtlas(items, { allowRotation: true, padding: 1 })).toEqual(
      packAtlas(items, { allowRotation: true, padding: 1 }),
    );
  });

  it("validates its input", () => {
    expect(() =>
      packAtlas([
        { id: "a", width: 1, height: 1 },
        { id: "a", width: 2, height: 2 },
      ]),
    ).toThrow(/Duplicate sprite id/);
    expect(() => packAtlas([{ id: "a", width: 0, height: 1 }])).toThrow(RangeError);
    expect(() => packAtlas([], { maxSize: 1000, powerOfTwo: true })).toThrow(/power of two/);
  });
});
