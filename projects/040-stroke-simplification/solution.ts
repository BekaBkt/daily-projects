export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface SimplifyOptions {
  /**
   * Skip the radial-distance pre-pass and run Douglas–Peucker on every point.
   * Slower on dense input, but the error bound is exactly `tolerance`.
   */
  readonly highQuality?: boolean;
}

function assertTolerance(tolerance: number): void {
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    throw new RangeError(`tolerance must be a finite number >= 0, got ${tolerance}`);
  }
}

function distanceSq(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Squared distance from `p` to the segment `a`–`b` (not the infinite line).
 * Clamping to the segment matters for strokes that double back on themselves:
 * a point far past an endpoint is far from the segment even if it sits on the line.
 */
export function segmentDistanceSq(p: Point, a: Point, b: Point): number {
  let x = a.x;
  let y = a.y;
  const dx = b.x - x;
  const dy = b.y - y;

  if (dx !== 0 || dy !== 0) {
    const t = ((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy);
    if (t >= 1) {
      x = b.x;
      y = b.y;
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }

  const ex = p.x - x;
  const ey = p.y - y;
  return ex * ex + ey * ey;
}

/**
 * Cheap O(n) pre-pass: drop points closer than `tolerance` to the last kept point.
 * Pointer events fire many samples per pixel when the pen moves slowly; this
 * removes those clusters before the more expensive pass sees them.
 */
export function simplifyRadial(points: readonly Point[], tolerance: number): Point[] {
  assertTolerance(tolerance);
  if (points.length <= 2) return points.slice();

  const tolSq = tolerance * tolerance;
  const first = points[0]!;
  const out: Point[] = [first];
  let prev = first;

  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    if (distanceSq(p, prev) > tolSq) {
      out.push(p);
      prev = p;
    }
  }

  out.push(points[points.length - 1]!);
  return out;
}

/**
 * Ramer–Douglas–Peucker with an explicit stack instead of recursion, so a
 * pathological 100k-point stroke cannot overflow the call stack.
 *
 * Every dropped point lies within `tolerance` of the output segment that
 * spans it, and the output is a subsequence of the input (same objects).
 */
export function simplifyDouglasPeucker(points: readonly Point[], tolerance: number): Point[] {
  assertTolerance(tolerance);
  const n = points.length;
  if (n <= 2) return points.slice();

  const tolSq = tolerance * tolerance;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  // Pairs of [first, last] indices still to examine.
  const stack: number[] = [0, n - 1];

  while (stack.length > 0) {
    const last = stack.pop()!;
    const first = stack.pop()!;
    const a = points[first]!;
    const b = points[last]!;

    let maxSq = tolSq;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistanceSq(points[i]!, a, b);
      if (d > maxSq) {
        maxSq = d;
        index = i;
      }
    }

    if (index !== -1) {
      keep[index] = 1;
      if (index - first > 1) stack.push(first, index);
      if (last - index > 1) stack.push(index, last);
    }
  }

  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i] === 1) out.push(points[i]!);
  }
  return out;
}

/** Radial pre-pass followed by Douglas–Peucker, the usual pipeline for live ink. */
export function simplifyStroke(
  points: readonly Point[],
  tolerance: number,
  { highQuality = false }: SimplifyOptions = {},
): Point[] {
  const input = highQuality ? points : simplifyRadial(points, tolerance);
  return simplifyDouglasPeucker(input, tolerance);
}

function formatNumber(value: number, decimals: number): string {
  const fixed = value.toFixed(decimals);
  // "12.50" -> "12.5", "3.00" -> "3", "-0.00" -> "0"
  const trimmed = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
  return trimmed === "-0" ? "0" : trimmed;
}

/** SVG `d` attribute for a polyline: `M x y L x y ...`, rounded to `decimals`. */
export function toPathData(points: readonly Point[], decimals = 2): string {
  return points
    .map((p, i) => `${i === 0 ? "M" : "L"}${formatNumber(p.x, decimals)} ${formatNumber(p.y, decimals)}`)
    .join("");
}
