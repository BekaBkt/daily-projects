import { describe, expect, it } from "vitest";
import { applyPatch, longestIncreasingSubsequence, reconcile } from "./solution";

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

/** Diffs, applies, and checks the patch really produces `next`. */
function roundTrip<K>(prev: K[], next: K[]) {
  const patch = reconcile(prev, next);
  expect(applyPatch(prev, patch.ops)).toEqual(next);
  return patch;
}

const chars = (s: string) => [...s];

describe("reconcile", () => {
  it("emits nothing for identical lists", () => {
    const { ops, stats } = roundTrip(chars("abcde"), chars("abcde"));
    expect(ops).toEqual([]);
    expect(stats).toEqual({ kept: 5, moved: 0, inserted: 0, removed: 0 });
  });

  it("builds from and clears to an empty list", () => {
    expect(roundTrip([], chars("abc")).ops).toEqual([
      { type: "insert", key: "c", before: null },
      { type: "insert", key: "b", before: "c" },
      { type: "insert", key: "a", before: "b" },
    ]);
    expect(roundTrip(chars("abc"), []).stats.removed).toBe(3);
  });

  it("appends and prepends without touching the rest", () => {
    expect(roundTrip(chars("abc"), chars("abcd")).ops).toEqual([
      { type: "insert", key: "d", before: null },
    ]);
    expect(roundTrip(chars("abc"), chars("xabc")).ops).toEqual([
      { type: "insert", key: "x", before: "a" },
    ]);
  });

  it("removes from the middle after trimming prefix and suffix", () => {
    expect(roundTrip(chars("abxyc"), chars("abc")).ops).toEqual([
      { type: "remove", key: "x" },
      { type: "remove", key: "y" },
    ]);
  });

  it("moves one node when one node moved", () => {
    // Dragging "e" to the front: a-d keep their relative order.
    const { ops, stats } = roundTrip(chars("abcde"), chars("eabcd"));
    expect(ops).toEqual([{ type: "move", key: "e", before: "a" }]);
    expect(stats).toEqual({ kept: 4, moved: 1, inserted: 0, removed: 0 });
  });

  it("swaps two nodes with two moves, not a rebuild", () => {
    const { stats } = roundTrip(chars("abcdef"), chars("aecdbf"));
    expect(stats.moved).toBe(2);
    expect(stats.kept).toBe(4);
  });

  it("reverses n nodes with n - 1 moves", () => {
    const { stats } = roundTrip(chars("abcdef"), chars("fedcba"));
    expect(stats.moved).toBe(5);
  });

  it("mixes removals, inserts and moves", () => {
    const { ops, stats } = roundTrip(chars("abcdefg"), chars("aedxcbg"));
    // e, d, c, b are fully reversed: one of them stays, three move.
    expect(stats).toEqual({ kept: 3, moved: 3, inserted: 1, removed: 1 });
    // Removals always come first.
    expect(ops[0]).toEqual({ type: "remove", key: "f" });
  });

  it("works with numeric keys", () => {
    roundTrip([1, 2, 3, 4], [4, 3, 5, 1]);
  });

  it("rejects duplicate keys", () => {
    expect(() => reconcile(chars("aba"), chars("ab"))).toThrow(/Duplicate key a in prev/);
    expect(() => reconcile(chars("ab"), chars("bb"))).toThrow(/Duplicate key b in next/);
  });
});

describe("applyPatch", () => {
  it("does not mutate its input", () => {
    const list = chars("abc");
    applyPatch(list, [{ type: "remove", key: "a" }]);
    expect(list).toEqual(chars("abc"));
  });

  it("throws on ops that do not fit the list", () => {
    expect(() => applyPatch(chars("ab"), [{ type: "remove", key: "z" }])).toThrow(/not in the list/);
    expect(() =>
      applyPatch(chars("ab"), [{ type: "insert", key: "a", before: null }]),
    ).toThrow(/already in the list/);
  });
});

describe("reconcile on random lists", () => {
  /** A random subset of 0..pool-1 in random order. */
  function randomList(rand: () => number, pool: number, keep: number): number[] {
    const keys = Array.from({ length: pool }, (_, i) => i).filter(() => rand() < keep);
    for (let i = keys.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [keys[i], keys[j]] = [keys[j]!, keys[i]!];
    }
    return keys;
  }

  it("always reproduces next, with the minimum number of moves", () => {
    const rand = mulberry32(2026);
    for (let round = 0; round < 500; round++) {
      const pool = 1 + Math.floor(rand() * 25);
      const prev = randomList(rand, pool, 0.7);
      const next = randomList(rand, pool, 0.7);
      const { stats } = roundTrip(prev, next);

      // Nodes in both lists, read in next's order, as old positions. Any set
      // of untouched nodes must already be in order, so it is an increasing
      // subsequence of this; everything else in it has to move.
      const oldPos = new Map(prev.map((key, i) => [key, i]));
      const shared = next.filter((key) => oldPos.has(key)).map((key) => oldPos.get(key)!);
      const mustMove = shared.length - lisLengthSlow(shared);

      expect(stats.moved).toBe(mustMove);
      expect(stats.kept + stats.moved).toBe(shared.length);
      expect(stats.removed).toBe(prev.length - shared.length);
      expect(stats.inserted).toBe(next.length - shared.length);
    }
  });

  it("only moves what changed when one item is dragged", () => {
    const rand = mulberry32(7);
    for (let round = 0; round < 100; round++) {
      const list = Array.from({ length: 50 }, (_, i) => i);
      const from = Math.floor(rand() * list.length);
      const to = Math.floor(rand() * list.length);
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      const { ops } = roundTrip(list, next);
      expect(ops.length).toBe(from === to ? 0 : 1);
    }
  });
});
