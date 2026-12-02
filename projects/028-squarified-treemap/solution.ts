/**
 * Squarified treemap layout (Bruls, Huizing & van Wijk, 2000).
 *
 * Splits a rectangle into tiles whose areas are proportional to the input
 * values while keeping every tile as close to a square as a greedy pass can.
 * Square-ish tiles are easier to compare, label and click than the long
 * slivers produced by the classic slice-and-dice layout.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Tile<T> {
  item: T;
  /** Position of the item in the input array. */
  index: number;
  rect: Rect;
}

export type ValueOf<T> = (item: T) => number;

function readValues<T>(items: readonly T[], valueOf: ValueOf<T>): number[] {
  return items.map((item, i) => {
    const v = valueOf(item);
    if (!Number.isFinite(v) || v < 0) {
      throw new RangeError(`Value at index ${i} must be a finite number >= 0, got ${v}`);
    }
    return v;
  });
}

function assertRect(rect: Rect): void {
  const { x, y, width, height } = rect;
  if (![x, y, width, height].every(Number.isFinite) || width < 0 || height < 0) {
    throw new RangeError("rect must have finite coordinates and a non-negative size");
  }
}

const emptyAt = (rect: Rect): Rect => ({ x: rect.x, y: rect.y, width: 0, height: 0 });

/**
 * Worst aspect ratio in a row of areas laid along a side of length `side`.
 * Only the sum, the largest and the smallest area matter, so the caller
 * can keep those as running values and get an O(1) check per step.
 */
export function worstRatio(sum: number, max: number, min: number, side: number): number {
  if (sum === 0 || min === 0) return Infinity;
  const s2 = sum * sum;
  const w2 = side * side;
  return Math.max((w2 * max) / s2, s2 / (w2 * min));
}

/**
 * Lays one row of areas against the short side of `free` and returns the
 * free space that is left. Positions are accumulated and the last tile is
 * snapped to the edge so float drift never leaves a hairline gap.
 */
function layoutRow(
  areas: readonly number[],
  slots: readonly number[],
  free: Rect,
  out: Rect[],
  isLastRow: boolean,
): Rect {
  const sum = areas.reduce((a, b) => a + b, 0);
  const horizontal = free.width >= free.height; // row becomes a column on the left

  if (horizontal) {
    const thickness = isLastRow ? free.width : Math.min(free.width, sum / free.height);
    let y = free.y;
    const bottom = free.y + free.height;
    areas.forEach((area, k) => {
      const h = k === areas.length - 1 ? bottom - y : area / thickness;
      out[slots[k]!] = { x: free.x, y, width: thickness, height: h };
      y += h;
    });
    return { x: free.x + thickness, y: free.y, width: free.width - thickness, height: free.height };
  }

  const thickness = isLastRow ? free.height : Math.min(free.height, sum / free.width);
  let x = free.x;
  const right = free.x + free.width;
  areas.forEach((area, k) => {
    const w = k === areas.length - 1 ? right - x : area / thickness;
    out[slots[k]!] = { x, y: free.y, width: w, height: thickness };
    x += w;
  });
  return { x: free.x, y: free.y + thickness, width: free.width, height: free.height - thickness };
}

/**
 * Squarified treemap. Returns one tile per input item, in input order.
 * Items with value 0 get an empty rect at the container's origin.
 */
export function squarify<T>(items: readonly T[], rect: Rect, valueOf: ValueOf<T>): Tile<T>[] {
  assertRect(rect);
  const values = readValues(items, valueOf);
  const rects: Rect[] = values.map(() => emptyAt(rect));
  const total = values.reduce((a, b) => a + b, 0);
  const area = rect.width * rect.height;

  if (total > 0 && area > 0) {
    // Largest first; ties keep input order so the layout is deterministic.
    const order = values
      .map((_, i) => i)
      .filter((i) => values[i]! > 0)
      .sort((a, b) => values[b]! - values[a]! || a - b);
    const scale = area / total;

    let free: Rect = { ...rect };
    let row: number[] = [];
    let slots: number[] = [];
    let sum = 0;

    for (let k = 0; k < order.length; k++) {
      const i = order[k]!;
      const a = values[i]! * scale;
      const side = Math.min(free.width, free.height);
      // Sorted descending: the row's max is its first area, its min is `a`.
      const max = row.length > 0 ? row[0]! : a;
      const current = worstRatio(sum, max, row[row.length - 1] ?? 0, side);
      const next = worstRatio(sum + a, max, a, side);

      if (row.length > 0 && next > current) {
        free = layoutRow(row, slots, free, rects, false);
        row = [];
        slots = [];
        sum = 0;
      }
      row.push(a);
      slots.push(i);
      sum += a;
    }
    if (row.length > 0) layoutRow(row, slots, free, rects, true);
  }

  return items.map((item, index) => ({ item, index, rect: rects[index]! }));
}

/**
 * Slice-and-dice: one strip per item, cut along the longer side. It keeps
 * input order (nice for sorted data) but produces slivers once n grows.
 * Kept here as the baseline squarify is measured against.
 */
export function sliceAndDice<T>(items: readonly T[], rect: Rect, valueOf: ValueOf<T>): Tile<T>[] {
  assertRect(rect);
  const values = readValues(items, valueOf);
  const total = values.reduce((a, b) => a + b, 0);
  const horizontal = rect.width >= rect.height;
  const length = horizontal ? rect.width : rect.height;
  let lastNonZero = -1;
  values.forEach((v, i) => {
    if (v > 0) lastNonZero = i;
  });

  let pos = horizontal ? rect.x : rect.y;
  return items.map((item, index) => {
    const v = values[index]!;
    if (v === 0 || total === 0) return { item, index, rect: emptyAt(rect) };
    const end = index === lastNonZero ? (horizontal ? rect.x : rect.y) + length : pos + (v / total) * length;
    const r: Rect = horizontal
      ? { x: pos, y: rect.y, width: end - pos, height: rect.height }
      : { x: rect.x, y: pos, width: rect.width, height: end - pos };
    pos = end;
    return { item, index, rect: r };
  });
}

/** Long side over short side; 1 is a square, Infinity a degenerate tile. */
export function aspectRatio(rect: Rect): number {
  const long = Math.max(rect.width, rect.height);
  const short = Math.min(rect.width, rect.height);
  return short === 0 ? Infinity : long / short;
}

export interface AspectStats {
  /** Worst tile, the one that is hardest to label. */
  max: number;
  /** Mean over non-empty tiles. */
  mean: number;
}

/** Aspect ratio summary over the non-empty tiles of a layout. */
export function aspectStats(tiles: readonly Tile<unknown>[]): AspectStats {
  const ratios = tiles
    .filter((t) => t.rect.width > 0 && t.rect.height > 0)
    .map((t) => aspectRatio(t.rect));
  if (ratios.length === 0) return { max: 0, mean: 0 };
  return {
    max: ratios.reduce((a, b) => Math.max(a, b), 0),
    mean: ratios.reduce((a, b) => a + b, 0) / ratios.length,
  };
}

export interface TreeNode {
  name: string;
  /** Used for leaves; a parent's value is always the sum of its leaves. */
  value?: number;
  children?: readonly TreeNode[];
}

export interface NestedTile {
  node: TreeNode;
  /** Names from the root down, e.g. ["src", "components", "Button.tsx"]. */
  path: string[];
  depth: number;
  value: number;
  rect: Rect;
}

export interface NestedOptions {
  /** Gap between a parent's edge and its children, in the rect's units. */
  padding?: number;
  /** Stop descending below this depth (root is 0). */
  maxDepth?: number;
}

function sumTree(node: TreeNode, totals: Map<TreeNode, number>): number {
  let v: number;
  if (node.children && node.children.length > 0) {
    v = node.children.reduce((acc, child) => acc + sumTree(child, totals), 0);
  } else {
    v = node.value ?? 0;
    if (!Number.isFinite(v) || v < 0) {
      throw new RangeError(`Leaf "${node.name}" must have a finite value >= 0, got ${v}`);
    }
  }
  totals.set(node, v);
  return v;
}

function inset(rect: Rect, by: number): Rect {
  const dx = Math.min(by, rect.width / 2);
  const dy = Math.min(by, rect.height / 2);
  return { x: rect.x + dx, y: rect.y + dy, width: rect.width - 2 * dx, height: rect.height - 2 * dy };
}

/**
 * Nested treemap: squarifies each level inside its parent's tile, inset by
 * `padding` so the hierarchy stays visible. Returns every node, parents
 * before their children (the order to paint them in).
 */
export function nestedTreemap(root: TreeNode, rect: Rect, options: NestedOptions = {}): NestedTile[] {
  assertRect(rect);
  const { padding = 0, maxDepth = Infinity } = options;
  if (!Number.isFinite(padding) || padding < 0) {
    throw new RangeError("padding must be a finite number >= 0");
  }
  const totals = new Map<TreeNode, number>();
  sumTree(root, totals);

  const out: NestedTile[] = [];
  const visit = (node: TreeNode, path: string[], depth: number, r: Rect) => {
    out.push({ node, path, depth, value: totals.get(node)!, rect: r });
    if (!node.children || node.children.length === 0 || depth >= maxDepth) return;
    const tiles = squarify(node.children, inset(r, padding), (c) => totals.get(c)!);
    for (const t of tiles) visit(t.item, [...path, t.item.name], depth + 1, t.rect);
  };
  visit(root, [root.name], 0, { ...rect });
  return out;
}
