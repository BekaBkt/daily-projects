/** A calendar day in local time, formatted `YYYY-MM-DD`. */
export type DayKey = string;

export type Counts = Record<DayKey, number>;

export function toKey(date: Date): DayKey {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function fromKey(key: DayKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Calendar arithmetic through the Date constructor instead of adding
 * 86_400_000 ms, so a DST switch never lands us on 23:00 the day before.
 */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/**
 * Columns of 7 days (Monday first) ending with the week that contains
 * `today`. Days after `today` are still included so every column is full;
 * the grid renders them as disabled.
 */
export function buildWeeks(today: Date, weekCount: number): Date[][] {
  const first = addDays(startOfDay(today), -weekdayIndex(today) - 7 * (weekCount - 1));
  return Array.from({ length: weekCount }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)),
  );
}

export interface Streaks {
  current: number;
  longest: number;
}

/**
 * The current streak survives an empty today: you haven't missed the day
 * yet, so counting starts from yesterday in that case.
 */
export function streaks(counts: Counts, today: Date): Streaks {
  const has = (d: Date) => (counts[toKey(d)] ?? 0) > 0;

  let cursor = startOfDay(today);
  if (!has(cursor)) cursor = addDays(cursor, -1);
  let current = 0;
  while (has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }

  const days = Object.keys(counts)
    .filter((key) => counts[key] > 0)
    .sort();
  let longest = 0;
  let run = 0;
  let prev: DayKey | null = null;
  for (const key of days) {
    run = prev !== null && toKey(addDays(fromKey(prev), 1)) === key ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = key;
  }

  return { current, longest };
}
