import { describe, expect, it } from "vitest";
import { contains, containsPoint, intersects, Quadtree, type Rect } from "./solution";

const WORLD: Rect = { x: 0, y: 0, width: 1000, height: 1000 };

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

function randomRect(rand: () => number): Rect {
  const roll = rand();
  // Mostly small shapes, some huge ones, some points, a few partly outside the world.
  const size = roll < 0.1 ? 0 : roll < 0.85 ? 4 + rand() * 60 : 200 + rand() * 600;
  return {
    x: -50 + rand() * 1100,
    y: -50 + rand() * 1100,
    width: size * (0.5 + rand()),
    height: size * (0.5 + rand()),
  };
}

/** The reference model: a plain array in paint order, filtered linearly. */
class Linear {
  order: string[] = [];
  bounds = new Map<string, Rect>();
  insert(id: string, rect: Rect) {
    this.order.push(id);
    this.bounds.set(id, rect);
  }
  update(id: string, rect: Rect) {
    this.bounds.set(id, rect);
  }
  remove(id: string) {
    this.order = this.order.filter((other) => other !== id);
    this.bounds.delete(id);
  }
  toFront(id: string) {
    this.order = this.order.filter((other) => other !== id);
    this.order.push(id);
  }
  filter(test: (rect: Rect) => boolean) {
    return this.order.filter((id) => test(this.bounds.get(id)!));
  }
}

function expectSameAsLinear(tree: Quadtree<string>, model: Linear, rand: () => number) {
  for (let q = 0; q < 40; q++) {
    const area = randomRect(rand);
    expect(tree.queryRect(area)).toEqual(model.filter((r) => intersects(area, r)));
    expect(tree.queryRect(area, "contain")).toEqual(model.filter((r) => contains(area, r)));

    const px = rand() * 1000;
    const py = rand() * 1000;
    const under = model.filter((r) => containsPoint(r, px, py));
    expect(tree.queryPoint(px, py)).toEqual(under);
    expect(tree.topmostAt(px, py)).toBe(under.at(-1));
  }
}

describe("rect helpers", () => {
  const a: Rect = { x: 0, y: 0, width: 10, height: 10 };

  it("treats edges as inclusive", () => {
    expect(intersects(a, { x: 10, y: 10, width: 5, height: 5 })).toBe(true);
    expect(intersects(a, { x: 10.01, y: 0, width: 5, height: 5 })).toBe(false);
    expect(contains(a, a)).toBe(true);
    expect(containsPoint(a, 10, 0)).toBe(true);
    expect(containsPoint(a, -0.01, 5)).toBe(false);
  });
});

describe("Quadtree", () => {
  it("matches a linear scan through random inserts, moves, removals and reorders", () => {
    for (const seed of [1, 7, 42]) {
      const rand = mulberry32(seed);
      const tree = new Quadtree<string>(WORLD, { maxItems: 4, maxDepth: 6 });
      const model = new Linear();

      for (let i = 0; i < 400; i++) {
        const rect = randomRect(rand);
        tree.insert(`s${i}`, rect);
        model.insert(`s${i}`, rect);
      }
      expectSameAsLinear(tree, model, rand);

      for (let step = 0; step < 600; step++) {
        const id = model.order[Math.floor(rand() * model.order.length)]!;
        const roll = rand();
        if (roll < 0.5) {
          // A small drag, which usually stays in the same node.
          const r = model.bounds.get(id)!;
          const moved = { ...r, x: r.x + (rand() - 0.5) * 20, y: r.y + (rand() - 0.5) * 20 };
          tree.update(id, moved);
          model.update(id, moved);
        } else if (roll < 0.7) {
          const rect = randomRect(rand);
          tree.update(id, rect);
          model.update(id, rect);
        } else if (roll < 0.85) {
          tree.bringToFront(id);
          model.toFront(id);
        } else {
          expect(tree.remove(id)).toBe(true);
          model.remove(id);
        }
      }
      expect(tree.size).toBe(model.order.length);
      expectSameAsLinear(tree, model, rand);
    }
  });

  it("splits a full leaf and merges it back once it empties", () => {
    const tree = new Quadtree<number>(WORLD, { maxItems: 4 });
    const corners = [
      [10, 10],
      [900, 10],
      [10, 900],
      [900, 900],
      [20, 20],
    ] as const;
    corners.forEach(([x, y], i) => tree.insert(i, { x, y, width: 10, height: 10 }));

    const nodes = tree.nodes();
    expect(nodes).toHaveLength(5);
    expect(nodes[0]).toMatchObject({ depth: 0, items: 0 });
    expect(nodes.slice(1).map((node) => node.items)).toEqual([2, 1, 1, 1]);

    tree.remove(0);
    tree.remove(1);
    tree.remove(2);
    expect(tree.nodes()).toEqual([{ bounds: WORLD, depth: 0, items: 2 }]);
  });

  it("keeps a shape that crosses a split line in the parent", () => {
    const tree = new Quadtree<string>(WORLD, { maxItems: 1 });
    tree.insert("left", { x: 10, y: 10, width: 10, height: 10 });
    tree.insert("right", { x: 900, y: 10, width: 10, height: 10 });
    tree.insert("centre", { x: 490, y: 490, width: 20, height: 20 });

    expect(tree.nodes()[0]!.items).toBe(1);
    expect(tree.queryPoint(500, 500)).toEqual(["centre"]);
  });

  it("stops splitting at maxDepth even when every shape is in the same spot", () => {
    const tree = new Quadtree<number>(WORLD, { maxItems: 2, maxDepth: 3 });
    for (let i = 0; i < 50; i++) tree.insert(i, { x: 1, y: 1, width: 1, height: 1 });

    const depths = tree.nodes().map((node) => node.depth);
    expect(Math.max(...depths)).toBe(3);
    expect(tree.queryPoint(1.5, 1.5)).toHaveLength(50);
  });

  it("finds shapes outside the world bounds", () => {
    const tree = new Quadtree<string>(WORLD);
    tree.insert("offscreen", { x: -300, y: 1200, width: 50, height: 50 });
    expect(tree.queryPoint(-280, 1220)).toEqual(["offscreen"]);
    expect(tree.queryRect({ x: -400, y: 1100, width: 200, height: 200 }, "contain")).toEqual(["offscreen"]);
  });

  it("returns results in paint order and respects bring to front", () => {
    const tree = new Quadtree<string>(WORLD);
    const card = { x: 100, y: 100, width: 200, height: 200 };
    tree.insert("background", { x: 0, y: 0, width: 1000, height: 1000 });
    tree.insert("card", card);
    tree.insert("label", { x: 120, y: 120, width: 40, height: 20 });

    expect(tree.queryPoint(130, 130)).toEqual(["background", "card", "label"]);
    expect(tree.topmostAt(130, 130)).toBe("label");

    tree.bringToFront("card");
    expect(tree.topmostAt(130, 130)).toBe("card");

    // Moving keeps the layer: the card is still above the label after a drag.
    tree.update("card", { ...card, x: 110 });
    expect(tree.queryPoint(130, 130)).toEqual(["background", "label", "card"]);
    expect(tree.topmostAt(5, 5)).toBe("background");
    expect(tree.topmostAt(2000, 2000)).toBeUndefined();
  });

  it("selects only fully enclosed shapes with a contain query", () => {
    const tree = new Quadtree<string>(WORLD);
    tree.insert("inside", { x: 10, y: 10, width: 20, height: 20 });
    tree.insert("half", { x: 40, y: 40, width: 40, height: 40 });
    const marquee = { x: 0, y: 0, width: 60, height: 60 };

    expect(tree.queryRect(marquee, "contain")).toEqual(["inside"]);
    expect(tree.queryRect(marquee)).toEqual(["inside", "half"]);
  });

  it("validates input and reports missing items", () => {
    expect(() => new Quadtree(WORLD, { maxItems: 0 })).toThrow(RangeError);
    expect(() => new Quadtree({ ...WORLD, width: 0 })).toThrow(RangeError);

    const tree = new Quadtree<string>(WORLD);
    expect(() => tree.insert("bad", { x: 0, y: 0, width: -1, height: 1 })).toThrow(RangeError);
    expect(() => tree.insert("nan", { x: Number.NaN, y: 0, width: 1, height: 1 })).toThrow(RangeError);
    expect(tree.has("bad")).toBe(false);

    tree.insert("a", { x: 0, y: 0, width: 1, height: 1 });
    expect(() => tree.insert("a", { x: 5, y: 5, width: 1, height: 1 })).toThrow(/update/);
    expect(() => tree.update("missing", WORLD)).toThrow();
    expect(tree.remove("missing")).toBe(false);
    expect(tree.boundsOf("a")).toEqual({ x: 0, y: 0, width: 1, height: 1 });

    tree.clear();
    expect(tree.size).toBe(0);
    expect(tree.queryRect(WORLD)).toEqual([]);
  });
});
