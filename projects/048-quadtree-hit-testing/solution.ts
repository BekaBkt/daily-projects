/**
 * A region quadtree for hit-testing shapes on a canvas.
 *
 * Every shape is stored in the deepest node whose square fully contains it.
 * Shapes that cross a split line stay in the parent, so nothing is stored twice
 * and moving a shape only touches one node. Results come back in paint order
 * (the order shapes were added, or brought to front), which is what a canvas
 * editor needs to decide which shape the pointer is actually over.
 */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface QuadtreeOptions {
  /** A leaf splits once it holds more than this many shapes. Default 8. */
  maxItems?: number;
  /** Leaves at this depth never split, however full they get. Default 8. */
  maxDepth?: number;
}

/** `intersect` finds shapes touching the area, `contain` only shapes fully inside it. */
export type QueryMode = "intersect" | "contain";

export interface NodeInfo {
  readonly bounds: Rect;
  readonly depth: number;
  /** Shapes stored in this node itself, not in its children. */
  readonly items: number;
}

interface Entry<T> {
  readonly item: T;
  bounds: Rect;
  /** Paint order: a higher number is drawn later, so it is on top. */
  seq: number;
  node: Node<T>;
}

interface Node<T> {
  readonly bounds: Rect;
  readonly depth: number;
  readonly parent: Node<T> | null;
  entries: Entry<T>[];
  children: Node<T>[] | null;
  /** Shapes in this node and all of its descendants. */
  count: number;
}

export function intersects(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    b.x <= a.x + a.width &&
    a.y <= b.y + b.height &&
    b.y <= a.y + a.height
  );
}

export function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function containsPoint(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

function assertRect(rect: Rect, name: string): void {
  const { x, y, width, height } = rect;
  if (![x, y, width, height].every(Number.isFinite) || width < 0 || height < 0) {
    throw new RangeError(`${name} must have finite x, y and a non-negative width and height`);
  }
}

function bySeq<T>(a: Entry<T>, b: Entry<T>): number {
  return a.seq - b.seq;
}

export class Quadtree<T> {
  readonly #root: Node<T>;
  readonly #maxItems: number;
  readonly #maxDepth: number;
  readonly #entries = new Map<T, Entry<T>>();
  #seq = 0;

  constructor(bounds: Rect, { maxItems = 8, maxDepth = 8 }: QuadtreeOptions = {}) {
    assertRect(bounds, "bounds");
    if (bounds.width === 0 || bounds.height === 0) {
      throw new RangeError("bounds must have a positive width and height");
    }
    if (!Number.isInteger(maxItems) || maxItems < 1) {
      throw new RangeError("maxItems must be a positive integer");
    }
    if (!Number.isInteger(maxDepth) || maxDepth < 0) {
      throw new RangeError("maxDepth must be a non-negative integer");
    }
    this.#maxItems = maxItems;
    this.#maxDepth = maxDepth;
    this.#root = { bounds: { ...bounds }, depth: 0, parent: null, entries: [], children: null, count: 0 };
  }

  get size(): number {
    return this.#entries.size;
  }

  has(item: T): boolean {
    return this.#entries.has(item);
  }

  boundsOf(item: T): Rect | undefined {
    return this.#entries.get(item)?.bounds;
  }

  /** Adds a shape on top of everything else. Shapes outside the tree's bounds are kept in the root. */
  insert(item: T, bounds: Rect): void {
    assertRect(bounds, "item bounds");
    if (this.#entries.has(item)) {
      throw new Error("item is already in the tree; use update() to move it");
    }
    const entry: Entry<T> = { item, bounds: { ...bounds }, seq: ++this.#seq, node: this.#root };
    this.#entries.set(item, entry);
    this.#place(entry);
  }

  /** Moves or resizes a shape without changing its paint order. */
  update(item: T, bounds: Rect): void {
    assertRect(bounds, "item bounds");
    const entry = this.#entries.get(item);
    if (!entry) throw new Error("item is not in the tree");

    entry.bounds = { ...bounds };
    // Fast path for small drags: the shape still belongs in the same node.
    if (this.#belongsIn(entry.node, entry.bounds)) return;

    this.#detach(entry);
    this.#place(entry);
  }

  remove(item: T): boolean {
    const entry = this.#entries.get(item);
    if (!entry) return false;
    this.#detach(entry);
    this.#entries.delete(item);
    return true;
  }

  clear(): void {
    this.#entries.clear();
    const root = this.#root;
    root.entries = [];
    root.children = null;
    root.count = 0;
  }

  /** Puts a shape above every other shape, like "Bring to front". */
  bringToFront(item: T): void {
    const entry = this.#entries.get(item);
    if (!entry) throw new Error("item is not in the tree");
    entry.seq = ++this.#seq;
  }

  /** Shapes that touch (or, with `contain`, lie inside) the area, bottom to top. */
  queryRect(area: Rect, mode: QueryMode = "intersect"): T[] {
    assertRect(area, "area");
    const test = mode === "contain" ? contains : intersects;
    const found: Entry<T>[] = [];
    const stack: Node<T>[] = [this.#root];

    while (stack.length > 0) {
      const node = stack.pop()!;
      for (const entry of node.entries) {
        if (test(area, entry.bounds)) found.push(entry);
      }
      for (const child of node.children ?? []) {
        if (contains(area, child.bounds)) {
          // Everything stored under this child fits inside the child, so inside the area too.
          collect(child, found);
        } else if (intersects(area, child.bounds)) {
          stack.push(child);
        }
      }
    }
    return found.sort(bySeq).map((entry) => entry.item);
  }

  /** Shapes under a point, bottom to top. */
  queryPoint(x: number, y: number): T[] {
    return this.#entriesAt(x, y).sort(bySeq).map((entry) => entry.item);
  }

  /** The shape a click at (x, y) should select: the topmost one under the point. */
  topmostAt(x: number, y: number): T | undefined {
    let top: Entry<T> | undefined;
    for (const entry of this.#entriesAt(x, y)) {
      if (!top || entry.seq > top.seq) top = entry;
    }
    return top?.item;
  }

  /** Every node, parents before children. Handy for drawing the grid as a debug overlay. */
  nodes(): NodeInfo[] {
    const out: NodeInfo[] = [];
    const stack: Node<T>[] = [this.#root];
    while (stack.length > 0) {
      const node = stack.pop()!;
      out.push({ bounds: node.bounds, depth: node.depth, items: node.entries.length });
      if (node.children) stack.push(...[...node.children].reverse());
    }
    return out;
  }

  #entriesAt(x: number, y: number): Entry<T>[] {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new RangeError("point must be finite");
    }
    const found: Entry<T>[] = [];
    const stack: Node<T>[] = [this.#root];
    while (stack.length > 0) {
      const node = stack.pop()!;
      for (const entry of node.entries) {
        if (containsPoint(entry.bounds, x, y)) found.push(entry);
      }
      for (const child of node.children ?? []) {
        // A point on a split line is inside two or four children; check all of them.
        if (containsPoint(child.bounds, x, y)) stack.push(child);
      }
    }
    return found;
  }

  #childFor(node: Node<T>, bounds: Rect): Node<T> | undefined {
    return node.children?.find((child) => contains(child.bounds, bounds));
  }

  #belongsIn(node: Node<T>, bounds: Rect): boolean {
    const fits = node === this.#root || contains(node.bounds, bounds);
    return fits && this.#childFor(node, bounds) === undefined;
  }

  #place(entry: Entry<T>): void {
    let node = this.#root;
    node.count++;
    for (let child = this.#childFor(node, entry.bounds); child; child = this.#childFor(node, entry.bounds)) {
      node = child;
      node.count++;
    }
    node.entries.push(entry);
    entry.node = node;
    this.#maybeSplit(node);
  }

  #maybeSplit(node: Node<T>): void {
    if (node.children || node.entries.length <= this.#maxItems || node.depth >= this.#maxDepth) {
      return;
    }

    const { x, y, width, height } = node.bounds;
    const w = width / 2;
    const h = height / 2;
    const depth = node.depth + 1;
    node.children = [
      { x, y },
      { x: x + w, y },
      { x, y: y + h },
      { x: x + w, y: y + h },
    ].map((corner) => ({
      bounds: { ...corner, width: w, height: h },
      depth,
      parent: node,
      entries: [],
      children: null,
      count: 0,
    }));

    const stay: Entry<T>[] = [];
    for (const entry of node.entries) {
      const child = this.#childFor(node, entry.bounds);
      if (child) {
        child.entries.push(entry);
        child.count++;
        entry.node = child;
      } else {
        stay.push(entry);
      }
    }
    node.entries = stay;

    // If most shapes landed in one quadrant, that child is over the limit as well.
    for (const child of node.children) this.#maybeSplit(child);
  }

  #detach(entry: Entry<T>): void {
    const node = entry.node;
    const index = node.entries.indexOf(entry);
    // Order inside a node does not matter (results are sorted by seq), so swap-remove.
    node.entries[index] = node.entries[node.entries.length - 1]!;
    node.entries.pop();

    // Merge back the highest ancestor that has become nearly empty. Merging at half
    // the split threshold stops a node at the limit from splitting and merging on
    // every insert and remove.
    const mergeAt = Math.floor(this.#maxItems / 2);
    let merge: Node<T> | null = null;
    for (let n: Node<T> | null = node; n; n = n.parent) {
      n.count--;
      if (n.children && n.count <= mergeAt) merge = n;
    }
    if (merge) {
      const all: Entry<T>[] = [];
      collect(merge, all);
      for (const e of all) e.node = merge;
      merge.entries = all;
      merge.children = null;
    }
  }
}

function collect<T>(node: Node<T>, into: Entry<T>[]): void {
  into.push(...node.entries);
  for (const child of node.children ?? []) collect(child, into);
}
