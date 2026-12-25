# 048 · Quadtree Hit Testing

**Type:** Algorithm · **Stack:** TypeScript (strict), Vitest · **Date:** 2026-12-25

A canvas editor has no DOM to tell it what the pointer is over. Every `pointermove`, click and marquee drag has to answer "which shapes are here?", and checking all of them is fine for fifty shapes and too slow for ten thousand. This project is a dependency-free region quadtree built for that job: `topmostAt(x, y)` for clicks and hover, `queryRect(area, "contain")` for marquee selection, `queryRect(area)` for culling what to draw, and `update()` that keeps up with a shape being dragged.

```
┌───────────┬─────┬─────┐
│           │  ▪  │ ▪ ▪ │   ▪  shapes stored in a leaf
│     ▪     ├──┬──┼─────┤   ■  a shape crossing a split line,
│           │▪ │ ▪│  ▪  │      kept in the parent
├─────────■─┼──┴──┴─────┤
│  ▪        │           │   A leaf splits into four once it holds
│      ▪    │     ▪     │   more than maxItems shapes.
└───────────┴───────────┘
```

## Approach

1. **Store each shape once.** A shape goes down the tree as long as one child square fully contains it, and stops at the first node where none does. Shapes that cross a split line stay in the parent. Nothing is duplicated across leaves, so there is nothing to deduplicate in results and moving a shape touches one node.
2. **Split lazily.** A leaf splits into four once it holds more than `maxItems` shapes and pushes down whichever ones fit a child. If most of them land in the same quadrant, that child splits straight away too. `maxDepth` caps the recursion when many shapes sit on the same spot.
3. **Merge with hysteresis.** Every node counts the shapes in its subtree. After a removal, the highest ancestor whose count fell to half of `maxItems` takes all its descendants' shapes back and drops its children. Merging at half, not at the split limit, stops a node at the limit from splitting and merging on every edit.
4. **Query by pruning.** A rectangle query skips children it does not touch and takes a child's whole subtree without any tests when the area covers it. A point query descends only into the children that contain the point.
5. **Paint order is data.** Each shape has a sequence number that `insert` and `bringToFront` raise and `update` keeps. Results are sorted by it, and `topmostAt` just keeps the highest one it sees.

## Key points

- **The tree has no notion of z-order.** Traversal order depends on where shapes are stored, not on which one is drawn on top. Without the sequence number, a click on a label sitting on a card could select the card.
- **Dragging is the hot path.** `update` first checks whether the shape still fits in its current node and no deeper. For a small move it usually does, and the update is just an assignment.
- **Big shapes live near the root.** A full-width background never fits a child, so it is checked on every query. That is the cost of storing each shape once, and it stays small because only shapes that cross a split line pay it.
- **Off-canvas shapes still work.** Anything outside the world bounds is kept in the root, so dragging a shape past the edge does not lose it.
- **Edges are inclusive.** A click exactly on a shape's border hits it, and a point on a split line checks every child that touches it.

## Complexity

n = shapes, d = depth (at most `maxDepth`), k = shapes returned.

| Operation | Time |
| --- | --- |
| `insert` | O(d), plus O(maxItems) when a leaf splits |
| `update` | O(1) when the shape stays in its node, otherwise remove + insert |
| `remove` | O(d + maxItems), plus O(maxItems) for a merge |
| `topmostAt`, `queryPoint` | O(d + shapes stored on the path), O(n) worst case |
| `queryRect` | O(nodes visited + k log k) for the paint-order sort |
| Memory | O(n) shapes, O(n) nodes |

On 10,000 shapes of 10–90 px spread over a 4000 × 4000 canvas, `topmostAt` took about 6 µs per call against about 78 µs for a reverse linear scan that stops at the first hit. The worst case is still linear: if every shape crosses the centre line, they all stay in the root.

## What I practiced

- **Storing each shape once instead of in every leaf it touches.** I went with "deepest node that fully contains it", which made results duplicate-free and updates cheap, and accepted that straddling shapes are checked a bit more often.
- **Keeping aggregate counts for structural changes.** A subtree count on every node turned "should this collapse?" into an O(1) check while walking up from a removal, and splitting at `maxItems` but merging at half of it keeps the tree from thrashing.
- **Testing against a reference model.** Random inserts, drags, jumps, reorders and removals run against a plain array in paint order, and every query has to match it exactly, including the order.

## How to run

```bash
npm install
npm test           # vitest run
npm run typecheck  # strict tsc over solution and tests
```

```ts
import { Quadtree } from "./solution";

const index = new Quadtree<Shape>({ x: 0, y: 0, width: 4000, height: 4000 });
for (const shape of shapes) index.insert(shape, shape.bounds);

canvas.addEventListener("pointermove", (event) => {
  const { x, y } = toWorld(event);
  setHovered(index.topmostAt(x, y));
});

function endMarquee(area: Rect) {
  setSelection(index.queryRect(area, "contain"));
}

function onDrag(shape: Shape, bounds: Rect) {
  index.update(shape, bounds);
}
```
