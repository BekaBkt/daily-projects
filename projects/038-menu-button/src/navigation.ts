/**
 * Keyboard helpers for a WAI-ARIA menu. Nothing here touches the DOM, so the
 * component only has to collect its items, ask for an index and focus it.
 */

/**
 * Index to focus after an arrow / Home / End key, or `null` when the key is
 * not a navigation key. Arrows wrap around. `current` is -1 when no item
 * has focus yet (ArrowDown then lands on the first item, ArrowUp on the last).
 *
 * Disabled items are included on purpose: the APG keeps them focusable so
 * screen reader users can discover that the action exists.
 */
export function moveIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return current < 0 ? 0 : (current + 1) % count;
    case "ArrowUp":
      return current <= 0 ? count - 1 : current - 1;
    case "Home":
    case "PageUp":
      return 0;
    case "End":
    case "PageDown":
      return count - 1;
    default:
      return null;
  }
}

/**
 * Type-to-select. Returns the index of the item whose label starts with
 * `query`, or -1 when nothing matches.
 *
 * - A single character searches from the item *after* the current one, so
 *   pressing "d" repeatedly cycles through "Delete", "Download", "Duplicate".
 * - Repeating the same character ("ddd") behaves like pressing it three
 *   times instead of looking for a label that starts with "ddd".
 * - A longer query searches from the current item, so typing "dup" keeps
 *   focus on "Duplicate" once "du" has already landed there.
 */
export function typeahead(labels: readonly string[], current: number, query: string): number {
  const count = labels.length;
  if (count === 0 || query === "") return -1;

  const normalized = query.toLocaleLowerCase();
  const chars = Array.from(normalized);
  const search = chars.every((c) => c === chars[0]) ? chars[0] : normalized;
  const start = search.length === 1 ? current + 1 : Math.max(current, 0);

  for (let offset = 0; offset < count; offset++) {
    const index = (start + offset) % count;
    if (labels[index].trim().toLocaleLowerCase().startsWith(search)) return index;
  }
  return -1;
}
