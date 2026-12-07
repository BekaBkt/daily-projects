/**
 * Median cut color quantization (Heckbert, 1982), in the "modified" form used
 * by Leptonica and color-thief: pixels are bucketed into a coarse RGB
 * histogram first, so every split works on at most 2^(3·bits) bins instead of
 * on every pixel.
 *
 * Give it the RGBA bytes from `ImageData.data` and it returns the dominant
 * colors of the image, largest share first: the palette behind album art
 * backgrounds, image placeholders and "accent color from cover" features.
 */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface Swatch extends RGB {
  /** `#rrggbb`, lowercase. */
  hex: string;
  /** Number of sampled pixels this color stands for. */
  population: number;
  /** population / all sampled opaque pixels, in 0..1. */
  share: number;
}

export interface PaletteOptions {
  /** Maximum number of colors to return, 1..256. Default 8. */
  colorCount?: number;
  /** Read every nth pixel. 1 reads all of them. Default 1. */
  quality?: number;
  /** Pixels with alpha below this are ignored. Default 125. */
  alphaThreshold?: number;
  /** Histogram precision per channel, 1..8 bits. Default 5 (32 levels). */
  bits?: number;
  /**
   * Share of the splits chosen by population alone. The rest are chosen by
   * population × box volume, which gives small but very different colors
   * (a red logo on a grey photo) a chance to get their own swatch. Default 0.75.
   */
  populationFraction?: number;
}

/** An axis-aligned box in quantized RGB space, bounds inclusive. */
interface Box {
  lo: [number, number, number];
  hi: [number, number, number];
  count: number;
}

interface Histogram {
  bits: number;
  counts: Uint32Array;
  /** Running sums of the real 8-bit channel values per bin, r g b interleaved. */
  sums: Float64Array;
  total: number;
}

function assertInt(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer in ${min}..${max}, got ${value}`);
  }
}

function binIndex(bits: number, r: number, g: number, b: number): number {
  return (r << (2 * bits)) | (g << bits) | b;
}

function buildHistogram(
  data: ArrayLike<number>,
  bits: number,
  quality: number,
  alphaThreshold: number,
): Histogram {
  const shift = 8 - bits;
  const size = 1 << (3 * bits);
  const counts = new Uint32Array(size);
  const sums = new Float64Array(size * 3);
  let total = 0;

  for (let i = 0; i < data.length; i += 4 * quality) {
    if ((data[i + 3] ?? 0) < alphaThreshold) continue;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const idx = binIndex(bits, r >> shift, g >> shift, b >> shift);
    counts[idx]! += 1;
    sums[idx * 3]! += r;
    sums[idx * 3 + 1]! += g;
    sums[idx * 3 + 2]! += b;
    total++;
  }
  return { bits, counts, sums, total };
}

function forEachBin(
  hist: Histogram,
  box: Box,
  visit: (idx: number, r: number, g: number, b: number) => void,
): void {
  const [r0, g0, b0] = box.lo;
  const [r1, g1, b1] = box.hi;
  for (let r = r0; r <= r1; r++) {
    for (let g = g0; g <= g1; g++) {
      for (let b = b0; b <= b1; b++) {
        visit(binIndex(hist.bits, r, g, b), r, g, b);
      }
    }
  }
}

/** Shrinks a box to the smallest one holding all of its populated bins. */
function tighten(hist: Histogram, box: Box): Box {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let count = 0;
  forEachBin(hist, box, (idx, r, g, b) => {
    const c = hist.counts[idx]!;
    if (c === 0) return;
    count += c;
    if (r < lo[0]) lo[0] = r;
    if (g < lo[1]) lo[1] = g;
    if (b < lo[2]) lo[2] = b;
    if (r > hi[0]) hi[0] = r;
    if (g > hi[1]) hi[1] = g;
    if (b > hi[2]) hi[2] = b;
  });
  return { lo, hi, count };
}

function volume(box: Box): number {
  return (
    (box.hi[0] - box.lo[0] + 1) * (box.hi[1] - box.lo[1] + 1) * (box.hi[2] - box.lo[2] + 1)
  );
}

/**
 * Cuts a box in two along its longest side, around the slice where the
 * cumulative pixel count first reaches half. Returns null for a single-bin box.
 */
function split(hist: Histogram, box: Box): [Box, Box] | null {
  let axis = 0;
  let longest = -1;
  for (let a = 0; a < 3; a++) {
    const extent = box.hi[a]! - box.lo[a]!;
    if (extent > longest) {
      longest = extent;
      axis = a;
    }
  }
  if (longest === 0) return null;

  const lo = box.lo[axis]!;
  const hi = box.hi[axis]!;
  const slices = new Float64Array(hi - lo + 1);
  forEachBin(hist, box, (idx, r, g, b) => {
    const v = axis === 0 ? r : axis === 1 ? g : b;
    slices[v - lo]! += hist.counts[idx]!;
  });

  let median = lo;
  let cum = 0;
  for (let v = lo; v <= hi; v++) {
    cum += slices[v - lo]!;
    if (cum * 2 >= box.count) {
      median = v;
      break;
    }
  }
  // Cut halfway between the median and the far end of the longer side. A
  // cut exactly at the median keeps populations balanced, but it lumps a
  // small, distant cluster in with its big neighbour; moving into the longer
  // half separates it a split or two sooner.
  // The box is tight, so its first and last slices are populated, and the
  // clamps keep `lo` on the left and `hi` on the right: neither half is empty.
  const below = median - lo;
  const above = hi - median;
  const cut =
    below <= above
      ? Math.min(hi - 1, Math.floor(median + above / 2))
      : Math.max(lo, Math.floor(median - 1 - below / 2));

  const leftHi: [number, number, number] = [...box.hi];
  const rightLo: [number, number, number] = [...box.lo];
  leftHi[axis] = cut;
  rightLo[axis] = cut + 1;
  return [
    tighten(hist, { lo: [...box.lo], hi: leftHi, count: 0 }),
    tighten(hist, { lo: rightLo, hi: [...box.hi], count: 0 }),
  ];
}

function averageColor(hist: Histogram, box: Box): RGB {
  let r = 0;
  let g = 0;
  let b = 0;
  forEachBin(hist, box, (idx) => {
    if (hist.counts[idx] === 0) return;
    r += hist.sums[idx * 3]!;
    g += hist.sums[idx * 3 + 1]!;
    b += hist.sums[idx * 3 + 2]!;
  });
  return {
    r: Math.round(r / box.count),
    g: Math.round(g / box.count),
    b: Math.round(b / box.count),
  };
}

/**
 * Repeatedly splits the box with the highest priority until there are
 * `target` boxes or nothing left can be split.
 */
function splitUntil(
  hist: Histogram,
  boxes: Box[],
  target: number,
  priority: (box: Box) => number,
): void {
  while (boxes.length < target) {
    let best = -1;
    let bestScore = -1;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i]!;
      if (volume(box) === 1) continue;
      const score = priority(box);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best === -1) return;
    const halves = split(hist, boxes[best]!);
    if (!halves) return;
    boxes.splice(best, 1, ...halves);
  }
}

export function toHex({ r, g, b }: RGB): string {
  return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
}

/**
 * Extracts up to `colorCount` dominant colors from RGBA pixel data, sorted by
 * population, largest first. Returns fewer swatches when the image has fewer
 * distinct (quantized) colors, and an empty array when no pixel is opaque
 * enough.
 */
export function extractPalette(
  data: ArrayLike<number>,
  options: PaletteOptions = {},
): Swatch[] {
  const {
    colorCount = 8,
    quality = 1,
    alphaThreshold = 125,
    bits = 5,
    populationFraction = 0.75,
  } = options;

  if (data.length % 4 !== 0) {
    throw new RangeError(`RGBA data length must be a multiple of 4, got ${data.length}`);
  }
  assertInt("colorCount", colorCount, 1, 256);
  assertInt("quality", quality, 1, Number.MAX_SAFE_INTEGER);
  assertInt("bits", bits, 1, 8);
  if (!(populationFraction >= 0 && populationFraction <= 1)) {
    throw new RangeError(`populationFraction must be in 0..1, got ${populationFraction}`);
  }

  const hist = buildHistogram(data, bits, quality, alphaThreshold);
  if (hist.total === 0) return [];

  const max = (1 << bits) - 1;
  const boxes = [tighten(hist, { lo: [0, 0, 0], hi: [max, max, max], count: 0 })];

  const byPopulation = Math.max(1, Math.ceil(colorCount * populationFraction));
  splitUntil(hist, boxes, byPopulation, (box) => box.count);
  splitUntil(hist, boxes, colorCount, (box) => box.count * volume(box));

  return boxes
    .map((box) => {
      const color = averageColor(hist, box);
      return {
        ...color,
        hex: toHex(color),
        population: box.count,
        share: box.count / hist.total,
      };
    })
    .sort((a, b) => b.population - a.population);
}

/**
 * Index of the palette color closest to `color`, by the "redmean" weighted
 * RGB distance: cheap like Euclidean, but closer to how far apart two colors
 * look, because the eye is more sensitive to green and the weights for red
 * and blue shift with how red the pair is.
 */
export function nearestIndex(palette: readonly RGB[], color: RGB): number {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i]!;
    const rMean = (p.r + color.r) / 2;
    const dr = p.r - color.r;
    const dg = p.g - color.g;
    const db = p.b - color.b;
    const dist =
      (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}

/**
 * Maps every pixel to its nearest palette color, keeping alpha. Handy for
 * previewing what a palette of k colors actually captures.
 */
export function remap(data: ArrayLike<number>, palette: readonly RGB[]): Uint8ClampedArray {
  if (palette.length === 0) throw new RangeError("palette must not be empty");
  const out = new Uint8ClampedArray(data.length);
  const cache = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const key = (r << 16) | (g << 8) | b;
    let idx = cache.get(key);
    if (idx === undefined) {
      idx = nearestIndex(palette, { r, g, b });
      cache.set(key, idx);
    }
    const p = palette[idx]!;
    out[i] = p.r;
    out[i + 1] = p.g;
    out[i + 2] = p.b;
    out[i + 3] = data[i + 3] ?? 255;
  }
  return out;
}
