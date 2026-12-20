import { describe, expect, it } from "vitest";
import { compareOrdered, keyBetween, keysBetween, moveItem, type Ordered } from "./solution";

const SMALLEST = "A" + "0".repeat(26);
const LARGEST = "z" + "z".repeat(26);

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

function expectAscending(keys: readonly string[]) {
  for (let i = 1; i < keys.length; i++) {
    if (!(keys[i - 1]! < keys[i]!)) {
      throw new Error(`not ascending at ${i}: ${keys[i - 1]} then ${keys[i]}`);
    }
  }
}

function applyPatches(items: readonly Ordered[], patches: readonly Ordered[]): Ordered[] {
  const byId = new Map(patches.map((patch) => [patch.id, patch]));
  return items.map((item) => byId.get(item.id) ?? item).sort(compareOrdered);
}

const ids = (items: readonly Ordered[]) => items.map((item) => item.id).join("");

describe("keyBetween", () => {
  it.each([
    [null, null, "a0"],
    ["a0", null, "a1"],
    ["az", null, "b00"],
    ["bzz", null, "c000"],
    ["Zz", null, "a0"],
    ["Yzz", null, "Z0"],
    [null, "a0", "Zz"],
    [null, "Z0", "Yzz"],
    [null, "b00", "az"],
    [null, "a5V", "a5"],
    ["a0", "a1", "a0V"],
    ["a0", "a2", "a1"],
    ["a0V", "a1", "a0l"],
    ["a0", "a01", "a00V"],
    ["a0z", "a1", "a0zV"],
    ["a049", "a05x", "a05"],
    ["Zz", "a1", "a0"],
  ])("between %s and %s is %s", (before, after, expected) => {
    expect(keyBetween(before, after)).toBe(expected);
  });

  it("keeps working at both ends of the integer range", () => {
    const high = keyBetween(LARGEST, null);
    expect(high > LARGEST).toBe(true);
    expect(keyBetween(high, null) > high).toBe(true);

    const low = keyBetween(null, SMALLEST + "V");
    expect(low < SMALLEST + "V").toBe(true);
    expect(keyBetween(null, low) < low).toBe(true);

    // One above the smallest integer must not return the smallest one bare.
    const edge = keyBetween(null, "A" + "0".repeat(25) + "1");
    expect(edge).toBe(SMALLEST + "V");
  });

  it.each(["", "5", "a", "b0", "a0-", "a10", "a1 ", SMALLEST])("rejects %j as a key", (key) => {
    expect(() => keyBetween(key, null)).toThrow(RangeError);
    expect(() => keyBetween(null, key)).toThrow(RangeError);
  });

  it("rejects neighbours that are equal or swapped", () => {
    expect(() => keyBetween("a1", "a1")).toThrow(RangeError);
    expect(() => keyBetween("a2", "a1")).toThrow(RangeError);
  });

  it("stays ordered through thousands of random inserts", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const rand = mulberry32(seed);
      const keys: string[] = [];
      for (let i = 0; i < 2000; i++) {
        const at = Math.floor(rand() * (keys.length + 1));
        keys.splice(at, 0, keyBetween(keys[at - 1] ?? null, keys[at] ?? null));
      }
      expectAscending(keys);
      expect(keys.some((key) => key.length > 2 && key.endsWith("0") && key < "b")).toBe(false);
    }
  });

  it("grows logarithmically when appending or prepending", () => {
    let last = keyBetween(null, null);
    let first = last;
    for (let i = 0; i < 10_000; i++) {
      last = keyBetween(last, null);
      first = keyBetween(null, first);
    }
    expect(last.length).toBeLessThanOrEqual(4);
    expect(first.length).toBeLessThanOrEqual(4);
  });

  it("survives the worst case: always inserting into the same gap", () => {
    const floor = "a0";
    let ceiling = "a1";
    for (let i = 0; i < 1000; i++) {
      const key = keyBetween(floor, ceiling);
      expect(floor < key && key < ceiling).toBe(true);
      ceiling = key;
    }
    // About one extra character per log2(62) ≈ 6 inserts.
    expect(ceiling.length).toBeLessThan(250);
  });
});

describe("keysBetween", () => {
  it("counts up or down at an open end", () => {
    expect(keysBetween(null, null, 3)).toEqual(["a0", "a1", "a2"]);
    expect(keysBetween("a5", null, 2)).toEqual(["a6", "a7"]);
    expect(keysBetween(null, "a1", 3)).toEqual(["Zy", "Zz", "a0"]);
  });

  it("fills a narrow gap with short, ascending keys", () => {
    const keys = keysBetween("a0", "a1", 1000);
    expect(keys).toHaveLength(1000);
    expectAscending(["a0", ...keys, "a1"]);
    expect(Math.max(...keys.map((key) => key.length))).toBeLessThanOrEqual(5);
  });

  it("handles zero and rejects nonsense counts", () => {
    expect(keysBetween("a0", "a1", 0)).toEqual([]);
    expect(() => keysBetween(null, null, -1)).toThrow(RangeError);
    expect(() => keysBetween(null, null, 1.5)).toThrow(RangeError);
  });
});

describe("compareOrdered", () => {
  it("sorts by code unit and breaks ties by id", () => {
    const items: Ordered[] = [
      { id: "c", order: "a0" },
      { id: "b", order: "a0" },
      { id: "a", order: "a1" },
      { id: "d", order: "Zz" },
    ];
    expect(ids([...items].sort(compareOrdered))).toBe("dbca");
    expect(ids([...items].reverse().sort(compareOrdered))).toBe("dbca");
  });
});

describe("moveItem", () => {
  const list = keysBetween(null, null, 5).map((order, i) => ({ id: "abcde".charAt(i), order }));

  it("matches a plain splice for every pair of indices, writing one row", () => {
    for (let from = 0; from < list.length; from++) {
      for (let to = 0; to < list.length; to++) {
        const patches = moveItem(list, from, to);
        expect(patches).toHaveLength(from === to ? 0 : 1);

        const expected = list.slice();
        expected.splice(to, 0, ...expected.splice(from, 1));
        expect(ids(applyPatches(list, patches))).toBe(ids(expected));
      }
    }
  });

  it("re-keys only the rest of the run when dropping between equal keys", () => {
    const tied: Ordered[] = [
      { id: "a", order: "a0" },
      { id: "b", order: "a1" },
      { id: "c", order: "a1" },
      { id: "d", order: "a1" },
      { id: "e", order: "a2" },
    ];
    const patches = moveItem(tied, 4, 2);
    expect(patches.map((patch) => patch.id)).toEqual(["e", "c", "d"]);
    expect(ids(applyPatches(tied, patches))).toBe("abecd");
  });

  it("matches a plain splice when every key is the same", () => {
    const tied = list.map(({ id }) => ({ id, order: "a0" }));
    for (let from = 0; from < tied.length; from++) {
      for (let to = 0; to < tied.length; to++) {
        const expected = tied.slice();
        expected.splice(to, 0, ...expected.splice(from, 1));
        expect(ids(applyPatches(tied, moveItem(tied, from, to)))).toBe(ids(expected));
      }
    }
  });

  it("rejects indices outside the list", () => {
    expect(() => moveItem(list, 0, 5)).toThrow(RangeError);
    expect(() => moveItem(list, -1, 0)).toThrow(RangeError);
  });
});
