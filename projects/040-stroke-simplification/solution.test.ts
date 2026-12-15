import { describe, expect, it } from "vitest";
import {
  type Point,
  segmentDistanceSq,
  simplifyDouglasPeucker,
  simplifyRadial,
  simplifyStroke,
  toPathData,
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

/** A jittery hand-drawn-ish stroke: a random walk with momentum. */
function randomStroke(seed: number, length: number): Point[] {
  const rand = mulberry32(seed);
  const points: Point[] = [];
  let x = 0;
  let y = 0;
  let angle = rand() * Math.PI * 2;
  for (let i = 0; i < length; i++) {
    angle += (rand() - 0.5) * 0.6;
    const step = 0.5 + rand() * 2;
    x += Math.cos(angle) * step + (rand() - 0.5) * 0.4;
    y += Math.sin(angle) * step + (rand() - 0.5) * 0.4;
    points.push({ x, y });
  }
  return points;
}

/** Output indices in the input, asserting the output is an ordered subsequence. */
function indicesIn(input: readonly Point[], output: readonly Point[]): number[] {
  const indices: number[] = [];
  let from = 0;
  for (const p of output) {
    const i = input.indexOf(p, from);
    expect(i).toBeGreaterThanOrEqual(0);
    indices.push(i);
    from = i + 1;
  }
  return indices;
}

/** Largest distance from any input point to the output segment that spans it. */
function maxDeviation(input: readonly Point[], output: readonly Point[]): number {
  const kept = indicesIn(input, output);
  let worst = 0;
  for (let k = 0; k + 1 < kept.length; k++) {
    const a = input[kept[k]!]!;
    const b = input[kept[k + 1]!]!;
    for (let i = kept[k]! + 1; i < kept[k + 1]!; i++) {
      worst = Math.max(worst, Math.sqrt(segmentDistanceSq(input[i]!, a, b)));
    }
  }
  return worst;
}

const p = (x: number, y: number): Point => ({ x, y });

describe("segmentDistanceSq", () => {
  it("projects onto the segment interior", () => {
    expect(segmentDistanceSq(p(5, 3), p(0, 0), p(10, 0))).toBe(9);
  });

  it("clamps to the nearest endpoint past either end", () => {
    expect(segmentDistanceSq(p(-3, 4), p(0, 0), p(10, 0))).toBe(25);
    expect(segmentDistanceSq(p(13, 0), p(0, 0), p(10, 0))).toBe(9);
  });

  it("falls back to point distance for a zero-length segment", () => {
    expect(segmentDistanceSq(p(3, 4), p(1, 1), p(1, 1))).toBe(13);
  });
});

describe("simplifyDouglasPeucker", () => {
  it("collapses a straight line to its endpoints", () => {
    const line = Array.from({ length: 100 }, (_, i) => p(i, i * 0.5));
    expect(simplifyDouglasPeucker(line, 0.01)).toEqual([p(0, 0), p(99, 49.5)]);
  });

  it("keeps the corner of an L and drops the wobble", () => {
    const stroke = [p(0, 0), p(5, 0.2), p(10, 0), p(10, 5), p(10.3, 10), p(10, 15)];
    expect(simplifyDouglasPeucker(stroke, 1)).toEqual([p(0, 0), p(10, 0), p(10, 15)]);
  });

  it("with tolerance 0 drops only exactly collinear points", () => {
    const stroke = [p(0, 0), p(1, 0), p(2, 0), p(2, 1), p(2, 2), p(3, 3)];
    expect(simplifyDouglasPeucker(stroke, 0)).toEqual([p(0, 0), p(2, 0), p(2, 2), p(3, 3)]);
  });

  it("keeps a stroke that doubles back on itself", () => {
    // On the infinite line through the endpoints every point has distance 0.
    const stroke = [p(0, 0), p(10, 0), p(2, 0)];
    expect(simplifyDouglasPeucker(stroke, 1)).toEqual(stroke);
  });

  it("returns a copy for inputs with fewer than three points", () => {
    const pair = [p(0, 0), p(1, 1)];
    const result = simplifyDouglasPeucker(pair, 5);
    expect(result).toEqual(pair);
    expect(result).not.toBe(pair);
    expect(simplifyDouglasPeucker([], 1)).toEqual([]);
  });

  it("rejects negative, NaN and infinite tolerances", () => {
    expect(() => simplifyDouglasPeucker([], -1)).toThrow(RangeError);
    expect(() => simplifyDouglasPeucker([], Number.NaN)).toThrow(RangeError);
    expect(() => simplifyDouglasPeucker([], Infinity)).toThrow(RangeError);
  });

  it("never lets a dropped point stray further than the tolerance", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const stroke = randomStroke(seed, 800);
      for (const tolerance of [0.25, 1, 3, 10]) {
        const out = simplifyDouglasPeucker(stroke, tolerance);
        expect(out[0]).toBe(stroke[0]);
        expect(out.at(-1)).toBe(stroke.at(-1));
        expect(maxDeviation(stroke, out)).toBeLessThanOrEqual(tolerance + 1e-9);
      }
    }
  });

  it("keeps a subset of the points when the tolerance grows", () => {
    const stroke = randomStroke(7, 2000);
    let previous = new Set(simplifyDouglasPeucker(stroke, 0.1));
    for (const tolerance of [0.5, 1, 2, 5, 20]) {
      const next = simplifyDouglasPeucker(stroke, tolerance);
      expect(next.length).toBeLessThanOrEqual(previous.size);
      for (const point of next) expect(previous.has(point)).toBe(true);
      previous = new Set(next);
    }
  });

  it("handles a long spiral without blowing the call stack", () => {
    // 16 turns at 200k samples: a long recording, simplified in one stack-based pass.
    const spiral = Array.from({ length: 200_000 }, (_, i) => {
      const t = i / 2000;
      const r = 50 + t * 5;
      return p(Math.cos(t) * r, Math.sin(t) * r);
    });
    const out = simplifyDouglasPeucker(spiral, 0.5);
    expect(out.length).toBeGreaterThan(2);
    expect(out.length).toBeLessThan(spiral.length / 10);
  });
});

describe("simplifyRadial", () => {
  it("drops clusters of samples around a slow pen", () => {
    const stroke = [p(0, 0), p(0.1, 0), p(0.2, 0.1), p(3, 0), p(3.1, 0.1), p(6, 0)];
    expect(simplifyRadial(stroke, 1)).toEqual([p(0, 0), p(3, 0), p(6, 0)]);
  });

  it("always keeps the last point, even when it is close", () => {
    const stroke = [p(0, 0), p(5, 0), p(5.1, 0)];
    expect(simplifyRadial(stroke, 1)).toEqual(stroke);
  });
});

describe("simplifyStroke", () => {
  it("matches plain Douglas–Peucker in high quality mode", () => {
    const stroke = randomStroke(3, 500);
    expect(simplifyStroke(stroke, 2, { highQuality: true })).toEqual(simplifyDouglasPeucker(stroke, 2));
  });

  it("stays close to the original with the radial pre-pass", () => {
    for (let seed = 100; seed < 120; seed++) {
      const stroke = randomStroke(seed, 1000);
      const out = simplifyStroke(stroke, 1);
      indicesIn(stroke, out);
      // Radial drops add at most one tolerance on top of the RDP bound.
      expect(maxDeviation(stroke, out)).toBeLessThanOrEqual(2 + 1e-9);
      expect(out.length).toBeLessThan(stroke.length / 3);
    }
  });
});

describe("toPathData", () => {
  it("writes a compact SVG path", () => {
    expect(toPathData([p(0, 0), p(10, 5.5), p(12.346, -0.001)])).toBe("M0 0L10 5.5L12.35 0");
  });

  it("respects the precision and handles empty input", () => {
    expect(toPathData([p(1.26, 2)], 1)).toBe("M1.3 2");
    expect(toPathData([], 2)).toBe("");
  });
});
