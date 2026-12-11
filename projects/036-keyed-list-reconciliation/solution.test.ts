import { describe, expect, it } from "vitest";
import { longestIncreasingSubsequence } from "./solution";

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

/** O(n²) reference: length of the longest strictly increasing run, holes skipped. */
function lisLengthSlow(seq: readonly number[]): number {
  const best = seq.map(() => 0);
  let overall = 0;
  for (let i = 0; i < seq.length; i++) {
    if (seq[i]! < 0) continue;
    best[i] = 1;
    for (let j = 0; j < i; j++) {
      if (seq[j]! >= 0 && seq[j]! < seq[i]!) best[i] = Math.max(best[i]!, best[j]! + 1);
    }
    overall = Math.max(overall, best[i]!);
  }
  return overall;
}

describe("longestIncreasingSubsequence", () => {
  it("handles empty and single inputs", () => {
    expect(longestIncreasingSubsequence([])).toEqual([]);
    expect(longestIncreasingSubsequence([7])).toEqual([0]);
  });

  it("returns ascending indices of an increasing run", () => {
    const seq = [3, 1, 4, 1, 5, 9, 2, 6];
    const lis = longestIncreasingSubsequence(seq);
    expect(lis).toHaveLength(4);
    for (let i = 1; i < lis.length; i++) {
      expect(lis[i]!).toBeGreaterThan(lis[i - 1]!);
      expect(seq[lis[i]!]!).toBeGreaterThan(seq[lis[i - 1]!]!);
    }
  });

  it("is strict, so repeated values count once", () => {
    expect(longestIncreasingSubsequence([2, 2, 2])).toHaveLength(1);
  });

  it("skips holes marked with -1", () => {
    const seq = [-1, 4, -1, 0, 1, -1, 2];
    expect(longestIncreasingSubsequence(seq)).toEqual([3, 4, 6]);
    expect(longestIncreasingSubsequence([-1, -1])).toEqual([]);
  });

  it("matches the quadratic reference on random input", () => {
    const rand = mulberry32(36);
    for (let round = 0; round < 300; round++) {
      const n = Math.floor(rand() * 40);
      const seq = Array.from({ length: n }, () =>
        rand() < 0.15 ? -1 : Math.floor(rand() * 30),
      );
      const lis = longestIncreasingSubsequence(seq);
      expect(lis).toHaveLength(lisLengthSlow(seq));
      for (let i = 1; i < lis.length; i++) {
        expect(seq[lis[i]!]!).toBeGreaterThan(seq[lis[i - 1]!]!);
      }
    }
  });
});
