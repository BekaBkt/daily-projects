export type SortDirection = "ascending" | "descending";

export interface SortRule<K extends string = string> {
  key: K;
  direction: SortDirection;
}

export type SortValue = string | number | Date | null | undefined;

/**
 * Click on a header.
 *
 * Without `additive` the column becomes the only rule and cycles
 * ascending → descending → unsorted. With `additive` (Shift+click) the column
 * is appended to the existing rules, or cycled in place if it is already one.
 */
export function toggleSort<K extends string>(rules: readonly SortRule<K>[], key: K, additive: boolean): SortRule<K>[] {
  const index = rules.findIndex((rule) => rule.key === key);
  const current = index === -1 ? undefined : rules[index];

  const next: SortRule<K> | null =
    current === undefined
      ? { key, direction: "ascending" }
      : current.direction === "ascending"
        ? { key, direction: "descending" }
        : null;

  if (!additive) {
    // Only the primary column cycles; any other column starts over as the sole rule.
    if (index !== 0) return [{ key, direction: "ascending" }];
    return next ? [next] : [];
  }

  if (index === -1) return [...rules, next!];
  return next ? rules.map((rule, i) => (i === index ? next : rule)) : rules.filter((_, i) => i !== index);
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function isMissing(value: SortValue): boolean {
  return value === null || value === undefined || (typeof value === "number" && Number.isNaN(value));
}

/** Compare two cell values. Strings use a numeric-aware collator so "v2" < "v10". */
export function compareValues(a: SortValue, b: SortValue): number {
  if (a instanceof Date) a = a.getTime();
  if (b instanceof Date) b = b.getTime();
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * Stable multi-column sort. Missing values always sink to the bottom, whatever
 * the direction, because "no data" at the top of a descending column is never
 * what someone sorting by it wants to see.
 */
export function sortRows<T, K extends string>(
  rows: readonly T[],
  rules: readonly SortRule<K>[],
  getValue: (row: T, key: K) => SortValue,
): T[] {
  if (rules.length === 0) return [...rows];

  const decorated = rows.map((row, index) => ({
    row,
    index,
    values: rules.map((rule) => getValue(row, rule.key)),
  }));

  decorated.sort((a, b) => {
    for (let i = 0; i < rules.length; i++) {
      const left = a.values[i];
      const right = b.values[i];
      const leftMissing = isMissing(left);
      const rightMissing = isMissing(right);
      if (leftMissing || rightMissing) {
        if (leftMissing && rightMissing) continue;
        return leftMissing ? 1 : -1;
      }
      const result = compareValues(left, right);
      if (result !== 0) return rules[i].direction === "ascending" ? result : -result;
    }
    return a.index - b.index;
  });

  return decorated.map((item) => item.row);
}

/** "Sorted by Downloads, descending, then Name, ascending." */
export function describeSort<K extends string>(rules: readonly SortRule<K>[], label: (key: K) => string): string {
  if (rules.length === 0) return "Table is not sorted.";
  const parts = rules.map((rule) => `${label(rule.key)}, ${rule.direction}`);
  return `Sorted by ${parts.join(", then ")}.`;
}
