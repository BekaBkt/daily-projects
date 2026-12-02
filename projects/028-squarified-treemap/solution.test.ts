import { describe, expect, it } from "vitest";
import {
  type Rect,
  type Tile,
  type TreeNode,
  aspectRatio,
  aspectStats,
  nestedTreemap,
  sliceAndDice,
  squarify,
  worstRatio,
} from "./solution";

const id = (n: number) => n;
const area = (r: Rect) => r.width * r.height;
const EPS = 1e-9;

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

function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** The invariants every treemap layout must hold, whatever its shape. */
function expectValidLayout(tiles: Tile<number>[], container: Rect, values: number[]) {
  const total = values.reduce((a, b) => a + b, 0);
  const tol = area(container) * 1e-9;
  for (const { rect, index } of tiles) {
    expect(rect.width).toBeGreaterThanOrEqual(0);
    expect(rect.height).toBeGreaterThanOrEqual(0);
    expect(rect.x).toBeGreaterThanOrEqual(container.x - EPS);
    expect(rect.y).toBeGreaterThanOrEqual(container.y - EPS);
    expect(rect.x + rect.width).toBeLessThanOrEqual(container.x + container.width + EPS);
    expect(rect.y + rect.height).toBeLessThanOrEqual(container.y + container.height + EPS);
    expect(Math.abs(area(rect) - (values[index]! / total) * area(container))).toBeLessThan(tol);
  }
  for (let i = 0; i < tiles.length; i++) {
    for (let j = i + 1; j < tiles.length; j++) {
      expect(overlap(tiles[i]!.rect, tiles[j]!.rect)).toBeLessThan(tol);
    }
  }
}

describe("worstRatio", () => {
  it("is 1 for a single square", () => {
    expect(worstRatio(4, 4, 4, 2)).toBe(1);
  });

  it("is Infinity for an empty row", () => {
    expect(worstRatio(0, 0, 0, 3)).toBe(Infinity);
  });
});

describe("squarify", () => {
  const box: Rect = { x: 0, y: 0, width: 6, height: 4 };

  it("reproduces the example from the paper", () => {
    const tiles = squarify([6, 6, 4, 3, 2, 2, 1], box, id);
    const expected: Rect[] = [
      { x: 0, y: 0, width: 3, height: 2 },
      { x: 0, y: 2, width: 3, height: 2 },
      { x: 3, y: 0, width: 12 / 7, height: 7 / 3 },
      { x: 3 + 12 / 7, y: 0, width: 9 / 7, height: 7 / 3 },
      { x: 3, y: 7 / 3, width: 1.2, height: 5 / 3 },
      { x: 4.2, y: 7 / 3, width: 1.2, height: 5 / 3 },
      { x: 5.4, y: 7 / 3, width: 0.6, height: 5 / 3 },
    ];
    tiles.forEach((t, i) => {
      const e = expected[i]!;
      expect(t.rect.x).toBeCloseTo(e.x, 9);
      expect(t.rect.y).toBeCloseTo(e.y, 9);
      expect(t.rect.width).toBeCloseTo(e.width, 9);
      expect(t.rect.height).toBeCloseTo(e.height, 9);
    });
  });

  it("returns tiles in input order, whatever order they are laid out in", () => {
    const items = [{ v: 1 }, { v: 9 }, { v: 4 }];
    const tiles = squarify(items, box, (d) => d.v);
    expect(tiles.map((t) => t.item)).toEqual(items);
    expect(tiles.map((t) => t.index)).toEqual([0, 1, 2]);
    expect(area(tiles[1]!.rect)).toBeCloseTo(24 * (9 / 14), 9);
  });

  it("respects the container's offset", () => {
    const offset: Rect = { x: 100, y: 50, width: 6, height: 4 };
    const values = [5, 3, 2, 2];
    expectValidLayout(squarify(values, offset, id), offset, values);
  });

  it("snaps the last tile to the container edges despite float drift", () => {
    const unit: Rect = { x: 0, y: 0, width: 1, height: 1 };
    const tiles = squarify([1, 1, 1, 1, 1, 1, 1], unit, id);
    const right = Math.max(...tiles.map((t) => t.rect.x + t.rect.width));
    const bottom = Math.max(...tiles.map((t) => t.rect.y + t.rect.height));
    expect(right).toBe(1);
    expect(bottom).toBe(1);
  });

  it("gives zero values an empty rect and lays out the rest", () => {
    const tiles = squarify([0, 3, 0, 1], box, id);
    expect(tiles[0]!.rect).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(tiles[2]!.rect).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(area(tiles[1]!.rect) + area(tiles[3]!.rect)).toBeCloseTo(24, 9);
  });

  it("handles empty input, all-zero values and a zero-size container", () => {
    expect(squarify([], box, id)).toEqual([]);
    expect(squarify([0, 0], box, id).every((t) => area(t.rect) === 0)).toBe(true);
    const flat: Rect = { x: 2, y: 3, width: 10, height: 0 };
    expect(squarify([1, 2], flat, id).map((t) => t.rect)).toEqual([
      { x: 2, y: 3, width: 0, height: 0 },
      { x: 2, y: 3, width: 0, height: 0 },
    ]);
  });

  it("rejects negative, NaN and infinite values with the index", () => {
    expect(() => squarify([1, -2], box, id)).toThrow(/index 1/);
    expect(() => squarify([Number.NaN], box, id)).toThrow(RangeError);
    expect(() => squarify([Infinity], box, id)).toThrow(RangeError);
    expect(() => squarify([1], { ...box, width: -1 }, id)).toThrow(RangeError);
  });

  it("keeps every invariant on 500 random layouts", () => {
    const rand = mulberry32(28);
    for (let run = 0; run < 500; run++) {
      const n = 1 + Math.floor(rand() * 40);
      // Skewed values, like file sizes: a few large, many small.
      const values = Array.from({ length: n }, () => Math.floor(rand() ** 3 * 1000));
      if (!values.some((v) => v > 0)) values[0] = 1;
      const container: Rect = {
        x: rand() * 50,
        y: rand() * 50,
        width: 1 + rand() * 1600,
        height: 1 + rand() * 900,
      };
      expectValidLayout(squarify(values, container, id), container, values);
    }
  });

  it("beats slice-and-dice on aspect ratio by a wide margin", () => {
    const rand = mulberry32(7);
    let squarified = 0;
    let sliced = 0;
    for (let run = 0; run < 200; run++) {
      const values = Array.from({ length: 30 }, () => 1 + Math.floor(rand() * 100));
      const container: Rect = { x: 0, y: 0, width: 800, height: 500 };
      const sq = aspectStats(squarify(values, container, id));
      squarified += sq.mean;
      sliced += aspectStats(sliceAndDice(values, container, id)).mean;
      expect(sq.mean).toBeLessThan(3);
    }
    expect(squarified * 10).toBeLessThan(sliced);
  });
});

describe("sliceAndDice", () => {
  it("cuts strips along the longer side in input order", () => {
    const tiles = sliceAndDice([1, 2, 1], { x: 0, y: 0, width: 8, height: 2 }, id);
    expect(tiles.map((t) => t.rect)).toEqual([
      { x: 0, y: 0, width: 2, height: 2 },
      { x: 2, y: 0, width: 4, height: 2 },
      { x: 6, y: 0, width: 2, height: 2 },
    ]);
  });

  it("keeps the layout invariants when the container is tall", () => {
    const container: Rect = { x: 5, y: 5, width: 3, height: 10 };
    const values = [3, 0, 1, 1, 5];
    expectValidLayout(sliceAndDice(values, container, id), container, values);
  });
});

describe("aspectRatio and aspectStats", () => {
  it("measures long over short side", () => {
    expect(aspectRatio({ x: 0, y: 0, width: 2, height: 8 })).toBe(4);
    expect(aspectRatio({ x: 0, y: 0, width: 0, height: 8 })).toBe(Infinity);
  });

  it("ignores empty tiles", () => {
    const tiles = squarify([0, 1], { x: 0, y: 0, width: 4, height: 2 }, id);
    expect(aspectStats(tiles)).toEqual({ max: 2, mean: 2 });
    expect(aspectStats([])).toEqual({ max: 0, mean: 0 });
  });
});

describe("nestedTreemap", () => {
  const tree: TreeNode = {
    name: "src",
    children: [
      {
        name: "components",
        children: [
          { name: "Button.tsx", value: 30 },
          { name: "Dialog.tsx", value: 50 },
          { name: "Empty.tsx", value: 0 },
        ],
      },
      { name: "main.tsx", value: 10 },
      { name: "utils", children: [{ name: "format.ts", value: 10 }] },
    ],
  };
  const container: Rect = { x: 0, y: 0, width: 400, height: 300 };

  it("sums leaf values up the tree and paints parents first", () => {
    const tiles = nestedTreemap(tree, container);
    const byPath = new Map(tiles.map((t) => [t.path.join("/"), t]));
    expect(byPath.get("src")!.value).toBe(100);
    expect(byPath.get("src/components")!.value).toBe(80);
    expect(byPath.get("src/components/Dialog.tsx")!.depth).toBe(2);
    const order = tiles.map((t) => t.path.join("/"));
    expect(order.indexOf("src/components")).toBeLessThan(order.indexOf("src/components/Button.tsx"));
    expect(tiles).toHaveLength(8);
  });

  it("splits area by value at each level without padding", () => {
    const tiles = nestedTreemap(tree, container);
    for (const t of tiles) {
      expect(area(t.rect)).toBeCloseTo((t.value / 100) * area(container), 6);
    }
  });

  it("keeps children inside their parent, inset by the padding", () => {
    const padding = 6;
    const tiles = nestedTreemap(tree, container, { padding });
    const byPath = new Map(tiles.map((t) => [t.path.join("/"), t]));
    for (const t of tiles) {
      if (t.depth === 0 || t.value === 0) continue;
      const parent = byPath.get(t.path.slice(0, -1).join("/"))!.rect;
      expect(t.rect.x).toBeGreaterThanOrEqual(parent.x + padding - EPS);
      expect(t.rect.y).toBeGreaterThanOrEqual(parent.y + padding - EPS);
      expect(t.rect.x + t.rect.width).toBeLessThanOrEqual(parent.x + parent.width - padding + EPS);
      expect(t.rect.y + t.rect.height).toBeLessThanOrEqual(parent.y + parent.height - padding + EPS);
    }
  });

  it("clamps padding that is larger than a tile instead of inverting it", () => {
    const tiles = nestedTreemap(tree, { x: 0, y: 0, width: 20, height: 20 }, { padding: 50 });
    for (const t of tiles) {
      expect(t.rect.width).toBeGreaterThanOrEqual(0);
      expect(t.rect.height).toBeGreaterThanOrEqual(0);
    }
  });

  it("stops at maxDepth", () => {
    const tiles = nestedTreemap(tree, container, { maxDepth: 1 });
    expect(tiles.map((t) => t.path.join("/"))).toEqual([
      "src",
      "src/components",
      "src/main.tsx",
      "src/utils",
    ]);
  });

  it("validates leaves and padding", () => {
    const bad: TreeNode = { name: "root", children: [{ name: "oops", value: -1 }] };
    expect(() => nestedTreemap(bad, container)).toThrow(/oops/);
    expect(() => nestedTreemap(tree, container, { padding: -2 })).toThrow(RangeError);
  });
});
