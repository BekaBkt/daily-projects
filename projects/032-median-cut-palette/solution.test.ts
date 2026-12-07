import { describe, expect, it } from "vitest";
import { type RGB, extractPalette, nearestIndex, remap, toHex } from "./solution";

/** Builds RGBA data from [color, how many pixels] runs. */
function image(runs: Array<[RGB & { a?: number }, number]>): Uint8ClampedArray {
  const total = runs.reduce((n, [, count]) => n + count, 0);
  const data = new Uint8ClampedArray(total * 4);
  let i = 0;
  for (const [{ r, g, b, a = 255 }, count] of runs) {
    for (let k = 0; k < count; k++, i += 4) {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
  return data;
}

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

const RED = { r: 255, g: 0, b: 0 };
const BLUE = { r: 0, g: 0, b: 255 };
const GREEN = { r: 0, g: 200, b: 0 };

describe("toHex", () => {
  it("pads each channel to two lowercase digits", () => {
    expect(toHex({ r: 255, g: 8, b: 0 })).toBe("#ff0800");
  });
});

describe("extractPalette", () => {
  it("separates two flat colors and reports their shares", () => {
    const palette = extractPalette(image([[RED, 30], [BLUE, 10]]), { colorCount: 2 });
    expect(palette).toEqual([
      { ...RED, hex: "#ff0000", population: 30, share: 0.75 },
      { ...BLUE, hex: "#0000ff", population: 10, share: 0.25 },
    ]);
  });

  it("returns fewer colors than asked when the image has fewer", () => {
    const palette = extractPalette(image([[RED, 5], [GREEN, 5], [BLUE, 5]]), { colorCount: 8 });
    expect(palette.map((s) => s.hex).sort()).toEqual(["#0000ff", "#00c800", "#ff0000"]);
  });

  it("averages the real pixel values, not the bin centre", () => {
    // 10 and 12 land in the same 5-bit bin (8..15).
    const palette = extractPalette(
      image([[{ r: 10, g: 10, b: 10 }, 1], [{ r: 12, g: 12, b: 12 }, 1]]),
      { colorCount: 4 },
    );
    expect(palette).toHaveLength(1);
    expect(palette[0]).toMatchObject({ r: 11, g: 11, b: 11, population: 2, share: 1 });
  });

  it("covers a gradient with ordered, non-overlapping bands", () => {
    const runs: Array<[RGB, number]> = [];
    for (let r = 0; r < 256; r++) runs.push([{ r, g: 0, b: 0 }, 1]);
    const palette = extractPalette(image(runs), { colorCount: 4 });
    const reds = palette.map((s) => s.r).sort((a, b) => a - b);
    expect(palette).toHaveLength(4);
    expect(palette.reduce((sum, s) => sum + s.population, 0)).toBe(256);
    expect(new Set(reds).size).toBe(4);
    expect(reds[0]!).toBeLessThan(64);
    expect(255 - reds[3]!).toBeLessThan(64);
  });

  it("ignores pixels below the alpha threshold", () => {
    const data = image([[{ ...RED, a: 0 }, 100], [{ ...BLUE, a: 200 }, 3]]);
    expect(extractPalette(data)).toEqual([
      { ...BLUE, hex: "#0000ff", population: 3, share: 1 },
    ]);
    expect(extractPalette(data, { alphaThreshold: 0 })).toHaveLength(2);
  });

  it("returns an empty palette for empty or fully transparent input", () => {
    expect(extractPalette(new Uint8ClampedArray(0))).toEqual([]);
    expect(extractPalette(image([[{ ...RED, a: 10 }, 50]]))).toEqual([]);
  });

  it("samples every nth pixel with quality", () => {
    // Alternating red, blue: with quality 2 only the reds are read.
    const runs: Array<[RGB, number]> = [];
    for (let i = 0; i < 20; i++) runs.push([i % 2 === 0 ? RED : BLUE, 1]);
    const palette = extractPalette(image(runs), { quality: 2 });
    expect(palette).toEqual([{ ...RED, hex: "#ff0000", population: 10, share: 1 }]);
  });

  it("gives a small but distinct color its own swatch via the volume phase", () => {
    // A wide grey ramp and 40 saturated red pixels, about 1% of the image.
    const runs: Array<[RGB, number]> = [];
    for (let v = 40; v < 220; v++) runs.push([{ r: v, g: v, b: v }, 20]);
    runs.push([{ r: 230, g: 20, b: 30 }, 40]);
    const data = image(runs);
    const hexes = (populationFraction: number) =>
      extractPalette(data, { colorCount: 6, populationFraction }).map((s) => s.hex);

    expect(hexes(0.75)).toContain("#e6141e");
    // Splitting by population alone keeps carving up the greys instead.
    expect(hexes(1)).not.toContain("#e6141e");
  });

  it("validates its input", () => {
    expect(() => extractPalette([1, 2, 3])).toThrow(RangeError);
    expect(() => extractPalette([], { colorCount: 0 })).toThrow(/colorCount/);
    expect(() => extractPalette([], { colorCount: 2.5 })).toThrow(/colorCount/);
    expect(() => extractPalette([], { quality: 0 })).toThrow(/quality/);
    expect(() => extractPalette([], { bits: 9 })).toThrow(/bits/);
    expect(() => extractPalette([], { populationFraction: Number.NaN })).toThrow(
      /populationFraction/,
    );
  });

  it("holds its invariants on random images", () => {
    const rand = mulberry32(32);
    for (let trial = 0; trial < 50; trial++) {
      const n = 1 + Math.floor(rand() * 2000);
      const data = new Uint8ClampedArray(n * 4);
      for (let i = 0; i < data.length; i++) data[i] = Math.floor(rand() * 256);
      const colorCount = 1 + Math.floor(rand() * 16);
      const bits = 1 + Math.floor(rand() * 8);

      const opaque = data.filter((_, i) => i % 4 === 3 && data[i]! >= 125).length;
      const palette = extractPalette(data, { colorCount, bits });

      expect(palette.length).toBeLessThanOrEqual(colorCount);
      expect(palette.reduce((sum, s) => sum + s.population, 0)).toBe(opaque);
      for (let i = 0; i < palette.length; i++) {
        const s = palette[i]!;
        for (const c of [s.r, s.g, s.b]) {
          expect(Number.isInteger(c) && c >= 0 && c <= 255).toBe(true);
        }
        expect(s.hex).toBe(toHex(s));
        if (i > 0) expect(s.population).toBeLessThanOrEqual(palette[i - 1]!.population);
      }
      // Same input, same output: no hidden randomness or order dependence.
      expect(extractPalette(data, { colorCount, bits })).toEqual(palette);
    }
  });

  it("reduces error as the palette grows", () => {
    const rand = mulberry32(7);
    const data = new Uint8ClampedArray(4000 * 4);
    for (let i = 0; i < data.length; i += 4) {
      // Three noisy clusters, like a photo with sky, grass and a red roof.
      const base = [RED, GREEN, BLUE][i % 3]!;
      data[i] = base.r + (rand() - 0.5) * 60;
      data[i + 1] = base.g + (rand() - 0.5) * 60;
      data[i + 2] = base.b + (rand() - 0.5) * 60;
      data[i + 3] = 255;
    }
    const error = (k: number) => {
      const out = remap(data, extractPalette(data, { colorCount: k }));
      let sum = 0;
      for (let i = 0; i < data.length; i++) if (i % 4 !== 3) sum += Math.abs(out[i]! - data[i]!);
      return sum / (data.length * 0.75);
    };
    const e1 = error(1);
    const e3 = error(3);
    const e12 = error(12);
    expect(e3).toBeLessThan(e1 / 3);
    expect(e12).toBeLessThan(e3);
  });
});

describe("nearestIndex", () => {
  it("picks the closest palette entry", () => {
    const palette = [RED, GREEN, BLUE];
    expect(nearestIndex(palette, { r: 200, g: 30, b: 30 })).toBe(0);
    expect(nearestIndex(palette, { r: 20, g: 150, b: 40 })).toBe(1);
    expect(nearestIndex(palette, { r: 10, g: 10, b: 180 })).toBe(2);
  });

  it("returns -1 for an empty palette", () => {
    expect(nearestIndex([], RED)).toBe(-1);
  });
});

describe("remap", () => {
  it("replaces colors and keeps alpha", () => {
    const data = image([[{ r: 250, g: 5, b: 5, a: 128 }, 1], [{ r: 5, g: 5, b: 240 }, 1]]);
    expect(Array.from(remap(data, [RED, BLUE]))).toEqual([255, 0, 0, 128, 0, 0, 255, 255]);
  });

  it("throws on an empty palette", () => {
    expect(() => remap(new Uint8ClampedArray(4), [])).toThrow(RangeError);
  });
});
