/**
 * Sprite atlas packing with the MaxRects algorithm.
 *
 * A bin keeps a list of *maximal* free rectangles: every empty area that cannot
 * grow in any direction without hitting a placed sprite or the edge. They
 * overlap each other, which is the point: a new sprite can go anywhere a free
 * rectangle fits it, not only into the slots a guillotine split happened to
 * leave behind.
 *
 * `packAtlas` builds on a single bin: it sorts the sprites, searches for the
 * smallest atlas that holds them all, and spills over into extra pages when
 * they do not fit in `maxSize`.
 */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * How a bin chooses between free rectangles that all fit a sprite.
 * - `best-short-side`: leave the smallest leftover on the tighter side (the usual default).
 * - `best-area`: pick the free rectangle with the least area left over.
 * - `bottom-left`: Tetris-style, lowest top edge first, then leftmost.
 */
export type Heuristic = "best-short-side" | "best-area" | "bottom-left";

export interface BinOptions {
  /** Empty pixels kept between sprites, so texture filtering does not bleed. Default 0. */
  padding?: number;
  /** Allow sprites to be turned 90°. Default false. */
  allowRotation?: boolean;
  heuristic?: Heuristic;
}

export interface Placement extends Rect {
  /** True when the sprite was turned 90°; width and height are then swapped. */
  readonly rotated: boolean;
}

interface Candidate extends Placement {
  readonly primary: number;
  readonly secondary: number;
}

function assertSize(value: number, name: string, allowZero = false): void {
  if (!Number.isInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new RangeError(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer, got ${value}`);
  }
}

/** True when the two rectangles share some area. Touching edges do not count. */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function containsRect(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** The parts of `free` that `used` does not cover, each as wide or tall as possible. */
function subtract(free: Rect, used: Rect): Rect[] {
  const parts: Rect[] = [];
  const freeRight = free.x + free.width;
  const freeBottom = free.y + free.height;
  const usedRight = used.x + used.width;
  const usedBottom = used.y + used.height;

  if (used.x > free.x) parts.push({ x: free.x, y: free.y, width: used.x - free.x, height: free.height });
  if (usedRight < freeRight) parts.push({ x: usedRight, y: free.y, width: freeRight - usedRight, height: free.height });
  if (used.y > free.y) parts.push({ x: free.x, y: free.y, width: free.width, height: used.y - free.y });
  if (usedBottom < freeBottom) parts.push({ x: free.x, y: usedBottom, width: free.width, height: freeBottom - usedBottom });
  return parts;
}

function score(heuristic: Heuristic, free: Rect, x: number, y: number, w: number, h: number): [number, number] {
  const dw = free.width - w;
  const dh = free.height - h;
  switch (heuristic) {
    case "best-short-side":
      return [Math.min(dw, dh), Math.max(dw, dh)];
    case "best-area":
      return [free.width * free.height - w * h, Math.min(dw, dh)];
    case "bottom-left":
      return [y + h, x];
  }
}

export class MaxRectsBin {
  readonly width: number;
  readonly height: number;
  private readonly padding: number;
  private readonly allowRotation: boolean;
  private readonly heuristic: Heuristic;
  /** Maximal free rectangles, in padded space (see `insert`). */
  private free: Rect[];

  constructor(width: number, height: number, options: BinOptions = {}) {
    assertSize(width, "width");
    assertSize(height, "height");
    const { padding = 0, allowRotation = false, heuristic = "best-short-side" } = options;
    assertSize(padding, "padding", true);
    this.width = width;
    this.height = height;
    this.padding = padding;
    this.allowRotation = allowRotation;
    this.heuristic = heuristic;
    // Every sprite takes `padding` extra pixels on its right and bottom, and the
    // bin is that much bigger too, so the last column and row need no gap.
    this.free = [{ x: 0, y: 0, width: width + padding, height: height + padding }];
  }

  /** The current free rectangles, in padded space. Exposed for tests and debugging overlays. */
  get freeRects(): readonly Rect[] {
    return this.free;
  }

  /** Places a sprite and returns where it went, or `null` if no free space fits it. */
  insert(width: number, height: number): Placement | null {
    assertSize(width, "sprite width");
    assertSize(height, "sprite height");
    const p = this.padding;
    const best = this.findPosition(width + p, height + p);
    if (!best) return null;

    this.occupy({ x: best.x, y: best.y, width: best.width, height: best.height });
    return { x: best.x, y: best.y, width: best.width - p, height: best.height - p, rotated: best.rotated };
  }

  private findPosition(w: number, h: number): Candidate | null {
    let best: Candidate | null = null;
    const consider = (free: Rect, cw: number, ch: number, rotated: boolean) => {
      if (cw > free.width || ch > free.height) return;
      const [primary, secondary] = score(this.heuristic, free, free.x, free.y, cw, ch);
      if (!best || primary < best.primary || (primary === best.primary && secondary < best.secondary)) {
        best = { x: free.x, y: free.y, width: cw, height: ch, rotated, primary, secondary };
      }
    };

    for (const free of this.free) {
      consider(free, w, h, false);
      if (this.allowRotation && w !== h) consider(free, h, w, true);
    }
    return best;
  }

  private occupy(used: Rect): void {
    const kept: Rect[] = [];
    const created: Rect[] = [];
    for (const free of this.free) {
      if (overlaps(free, used)) created.push(...subtract(free, used));
      else kept.push(free);
    }

    // The free list never holds a rectangle inside another one. Kept rectangles
    // were already maximal before this placement, so only the new pieces can be
    // redundant: inside a kept rectangle, or inside (or equal to) another piece.
    const survivors = created.filter((piece, i) => {
      if (kept.some((other) => containsRect(other, piece))) return false;
      return !created.some((other, j) => {
        if (i === j || !containsRect(other, piece)) return false;
        // Two equal pieces contain each other: keep the first one.
        return !containsRect(piece, other) || j < i;
      });
    });

    this.free = kept.concat(survivors);
  }
}

export interface AtlasItem<Id = string> {
  readonly id: Id;
  readonly width: number;
  readonly height: number;
}

export interface AtlasOptions extends BinOptions {
  /** The largest page side the GPU or the target accepts. Default 2048. */
  maxSize?: number;
  /** Only produce power-of-two page sizes. Default false. */
  powerOfTwo?: boolean;
}

export interface PackedSprite<Id = string> extends Placement {
  readonly id: Id;
}

export interface AtlasPage<Id = string> {
  readonly width: number;
  readonly height: number;
  readonly sprites: readonly PackedSprite<Id>[];
  /** Sprite pixels divided by page pixels, from 0 to 1. */
  readonly occupancy: number;
}

export interface AtlasResult<Id = string> {
  readonly pages: readonly AtlasPage<Id>[];
  /** Sprites bigger than `maxSize` on some side; they can never be packed. */
  readonly oversized: readonly AtlasItem<Id>[];
}

/** Big sprites first: they are the hard ones to place once space is fragmented. */
function sortForPacking<Id>(items: readonly AtlasItem<Id>[]): AtlasItem<Id>[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        Math.max(b.item.width, b.item.height) - Math.max(a.item.width, a.item.height) ||
        b.item.width * b.item.height - a.item.width * a.item.height ||
        a.index - b.index,
    )
    .map(({ item }) => item);
}

/** Packs every item into one width × height bin, or returns null if any does not fit. */
function packAll<Id>(
  items: readonly AtlasItem<Id>[],
  width: number,
  height: number,
  options: BinOptions,
): PackedSprite<Id>[] | null {
  const bin = new MaxRectsBin(width, height, options);
  const sprites: PackedSprite<Id>[] = [];
  for (const item of items) {
    const placement = bin.insert(item.width, item.height);
    if (!placement) return null;
    sprites.push({ id: item.id, ...placement });
  }
  return sprites;
}

function makePage<Id>(sprites: PackedSprite<Id>[], width: number, height: number): AtlasPage<Id> {
  const area = sprites.reduce((sum, s) => sum + s.width * s.height, 0);
  return { width, height, sprites, occupancy: area / (width * height) };
}

/** Shrinks a page to the bounding box of its sprites. */
function trimmed<Id>(sprites: PackedSprite<Id>[]): AtlasPage<Id> {
  let width = 1;
  let height = 1;
  for (const s of sprites) {
    width = Math.max(width, s.x + s.width);
    height = Math.max(height, s.y + s.height);
  }
  return makePage(sprites, width, height);
}

function paddedArea<Id>(items: readonly AtlasItem<Id>[], padding: number): number {
  return items.reduce((sum, item) => sum + (item.width + padding) * (item.height + padding), 0);
}

/** The smallest single page that holds all items, or null if even maxSize × maxSize does not. */
function smallestPage<Id>(
  items: readonly AtlasItem<Id>[],
  maxSize: number,
  powerOfTwo: boolean,
  options: BinOptions,
): AtlasPage<Id> | null {
  const padding = options.padding ?? 0;
  const area = paddedArea(items, padding);

  if (powerOfTwo) {
    // Every power-of-two pair, smallest area first, squarer first on a tie.
    // A page that is too small by area alone is skipped without packing.
    const sides: number[] = [];
    for (let side = 1; side <= maxSize; side *= 2) sides.push(side);
    const candidates = sides
      .flatMap((w) => sides.map((h) => ({ w, h })))
      .filter(({ w, h }) => (w + padding) * (h + padding) >= area)
      .sort((a, b) => a.w * a.h - b.w * b.h || Math.max(a.w, a.h) - Math.max(b.w, b.h) || b.w - a.w);
    for (const { w, h } of candidates) {
      const sprites = packAll(items, w, h, options);
      if (sprites) return makePage(sprites, w, h);
    }
    return null;
  }

  // Binary search on the side of a square page, then trim it to what is used.
  // Packing is not strictly monotonic in the page size, so this finds a small
  // side that works rather than a proven minimum, in O(log maxSize) packs.
  const largestSide = Math.max(...items.map((item) => Math.max(item.width, item.height)));
  let lo = Math.max(largestSide, Math.ceil(Math.sqrt(area)) - padding);
  let hi = maxSize;
  let best = packAll(items, hi, hi, options);
  if (!best) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const sprites = packAll(items, mid, mid, options);
    if (sprites) {
      best = sprites;
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return trimmed(best);
}

/**
 * Packs sprites into as few, and as small, atlas pages as it can.
 *
 * All sprites go onto one page sized to fit when possible. Otherwise full
 * `maxSize` pages are filled in order and the leftovers get a page of their own,
 * sized to fit. Placements are deterministic for the same input and options.
 */
export function packAtlas<Id>(items: readonly AtlasItem<Id>[], options: AtlasOptions = {}): AtlasResult<Id> {
  const { maxSize = 2048, powerOfTwo = false, ...binOptions } = options;
  assertSize(maxSize, "maxSize");
  assertSize(binOptions.padding ?? 0, "padding", true);
  if (powerOfTwo && (maxSize & (maxSize - 1)) !== 0) {
    throw new RangeError(`maxSize must be a power of two when powerOfTwo is set, got ${maxSize}`);
  }

  const seen = new Set<Id>();
  for (const item of items) {
    if (seen.has(item.id)) throw new Error(`Duplicate sprite id: ${String(item.id)}`);
    seen.add(item.id);
    assertSize(item.width, `width of ${String(item.id)}`);
    assertSize(item.height, `height of ${String(item.id)}`);
  }

  // The page is square at maxSize, so turning a sprite cannot make it fit.
  const oversized = items.filter((item) => item.width > maxSize || item.height > maxSize);
  let remaining = sortForPacking(items.filter((item) => item.width <= maxSize && item.height <= maxSize));
  const pages: AtlasPage<Id>[] = [];

  while (remaining.length > 0) {
    const page = smallestPage(remaining, maxSize, powerOfTwo, binOptions);
    if (page) {
      pages.push(page);
      break;
    }

    // Fill a full page. Every sprite fits an empty page on its own, so each
    // round places at least one and the loop always ends.
    const bin = new MaxRectsBin(maxSize, maxSize, binOptions);
    const sprites: PackedSprite<Id>[] = [];
    const rest: AtlasItem<Id>[] = [];
    for (const item of remaining) {
      const placement = bin.insert(item.width, item.height);
      if (placement) sprites.push({ id: item.id, ...placement });
      else rest.push(item);
    }
    pages.push(makePage(sprites, maxSize, maxSize));
    remaining = rest;
  }

  return { pages, oversized };
}
