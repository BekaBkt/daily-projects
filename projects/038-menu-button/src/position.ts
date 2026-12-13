export type Align = "start" | "end";
export type Side = "top" | "bottom";

export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Placement {
  top: number;
  left: number;
  side: Side;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Where to put a `position: fixed` menu next to its trigger.
 *
 * Prefers opening below. Flips above only when the menu doesn't fit below
 * *and* there is more room above, so a short viewport doesn't make the menu
 * jump back and forth. The result is clamped to the viewport minus `margin`,
 * and the menu scrolls internally if it is taller than that.
 */
export function computePosition(
  anchor: AnchorRect,
  menu: Size,
  viewport: Size,
  align: Align,
  gap = 4,
  margin = 8,
): Placement {
  const spaceBelow = viewport.height - anchor.bottom - gap - margin;
  const spaceAbove = anchor.top - gap - margin;
  const side: Side = menu.height <= spaceBelow || spaceBelow >= spaceAbove ? "bottom" : "top";

  const rawTop = side === "bottom" ? anchor.bottom + gap : anchor.top - gap - menu.height;
  const rawLeft = align === "start" ? anchor.left : anchor.right - menu.width;

  return {
    top: clamp(rawTop, margin, viewport.height - margin - menu.height),
    left: clamp(rawLeft, margin, viewport.width - margin - menu.width),
    side,
  };
}
