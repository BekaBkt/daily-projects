/**
 * Pure helpers for the carousel. No DOM, no React: the component measures
 * the track and passes plain numbers in.
 */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The scroll positions the track can actually stop at.
 *
 * Each slide snaps to the start edge, but near the end the track runs out of
 * room: those slides all land on `maxScroll`. Clamping and dropping
 * duplicates gives one position per "page", whether one slide is in view or
 * three.
 */
export function snapPositions(offsets: readonly number[], maxScroll: number): number[] {
  const max = Math.max(0, maxScroll);
  const positions: number[] = [];
  for (const offset of offsets) {
    const position = clamp(offset, 0, max);
    const last = positions[positions.length - 1];
    if (last === undefined || position - last > 1) positions.push(position);
  }
  return positions.length > 0 ? positions : [0];
}

/** Index of the snap position closest to `scrollPos`. */
export function nearestPosition(scrollPos: number, positions: readonly number[]): number {
  let best = 0;
  let bestDistance = Infinity;
  positions.forEach((position, i) => {
    const distance = Math.abs(position - scrollPos);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}

/** First slide that rests at each snap position, for labelling the picker. */
export function firstSlideAt(
  offsets: readonly number[],
  positions: readonly number[],
  maxScroll: number,
): number[] {
  const max = Math.max(0, maxScroll);
  return positions.map((position) => {
    const i = offsets.findIndex((offset) => Math.abs(clamp(offset, 0, max) - position) <= 1);
    return Math.max(0, i);
  });
}

/** Indexes of slides that sit completely inside the visible part of the track. */
export function fullyVisible(
  slides: readonly { start: number; end: number }[],
  viewStart: number,
  viewEnd: number,
): number[] {
  const visible: number[] = [];
  slides.forEach((slide, i) => {
    if (slide.start >= viewStart - 1 && slide.end <= viewEnd + 1) visible.push(i);
  });
  return visible;
}

/**
 * Move `delta` steps from `current`. With `loop` the index wraps around in
 * both directions; without it, it stops at the first / last step.
 */
export function stepIndex(
  current: number,
  delta: number,
  count: number,
  loop: boolean,
): number {
  if (count <= 0) return 0;
  const next = current + delta;
  if (loop) return ((next % count) + count) % count;
  return clamp(next, 0, count - 1);
}

/** "Slide 2 of 5" or "Slides 3–4 of 4". */
export function describeVisible(visible: readonly number[], total: number): string {
  if (visible.length === 0) return "";
  const first = visible[0]! + 1;
  const last = visible[visible.length - 1]! + 1;
  return first === last ? `Slide ${first} of ${total}` : `Slides ${first}–${last} of ${total}`;
}
