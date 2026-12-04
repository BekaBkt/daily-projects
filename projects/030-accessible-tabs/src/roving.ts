export type Orientation = "horizontal" | "vertical";
export type Direction = "ltr" | "rtl";

export interface NavigationContext {
  orientation: Orientation;
  direction: Direction;
}

/**
 * Which way an arrow key moves along the tab list, or `null` if the key
 * doesn't belong to this orientation. In RTL the visual left is "next".
 */
function stepForKey(key: string, { orientation, direction }: NavigationContext): 1 | -1 | null {
  if (orientation === "vertical") {
    if (key === "ArrowDown") return 1;
    if (key === "ArrowUp") return -1;
    return null;
  }
  const forward = direction === "rtl" ? "ArrowLeft" : "ArrowRight";
  const backward = direction === "rtl" ? "ArrowRight" : "ArrowLeft";
  if (key === forward) return 1;
  if (key === backward) return -1;
  return null;
}

function firstEnabledFrom(disabled: readonly boolean[], start: number, step: 1 | -1): number | null {
  for (let i = start; i >= 0 && i < disabled.length; i += step) {
    if (!disabled[i]) return i;
  }
  return null;
}

/**
 * Resolves a keydown inside a tab list to the index that should receive focus.
 *
 * - Arrow keys move one enabled tab in the list's direction and wrap around.
 * - Home / End jump to the first / last enabled tab.
 * - Disabled tabs are skipped. Returns `null` when the key isn't handled
 *   or there is nowhere to go, so the caller can leave the event alone.
 */
export function getTargetIndex(
  key: string,
  current: number,
  disabled: readonly boolean[],
  context: NavigationContext,
): number | null {
  const count = disabled.length;
  if (count === 0) return null;

  if (key === "Home") return firstEnabledFrom(disabled, 0, 1);
  if (key === "End") return firstEnabledFrom(disabled, count - 1, -1);

  const step = stepForKey(key, context);
  if (step === null) return null;

  for (let offset = 1; offset <= count; offset += 1) {
    const index = (((current + step * offset) % count) + count) % count;
    if (!disabled[index]) return index;
  }
  return null;
}
