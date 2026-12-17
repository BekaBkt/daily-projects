// Pure date helpers for the picker. Every Date here is a local calendar day at
// midnight; nothing reads the time part, so DST shifts can't push a day over.

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday, like Date#getDay

export const day = (year: number, monthIndex: number, date: number) => new Date(year, monthIndex, date);

export const startOfDay = (d: Date) => day(d.getFullYear(), d.getMonth(), d.getDate());

export const daysInMonth = (year: number, monthIndex: number) => day(year, monthIndex + 1, 0).getDate();

// The Date constructor normalises overflow (Jan 32 -> Feb 1), so adding days
// through it is safe across month ends and DST changes.
export const addDays = (d: Date, n: number) => day(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Jan 31 + 1 month should be Feb 28/29, not Mar 3: clamp the day to the target month.
export function addMonths(d: Date, n: number): Date {
  const first = day(d.getFullYear(), d.getMonth() + n, 1);
  const last = daysInMonth(first.getFullYear(), first.getMonth());
  return day(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last));
}

export const isSameDay = (a: Date | null | undefined, b: Date | null | undefined) =>
  !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const isSameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

export function clampDay(d: Date, min?: Date | null, max?: Date | null): Date {
  if (min && d < min) return startOfDay(min);
  if (max && d > max) return startOfDay(max);
  return d;
}

export const isOutOfRange = (d: Date, min?: Date | null, max?: Date | null) =>
  (!!min && d < startOfDay(min)) || (!!max && d > startOfDay(max));

export function startOfWeek(d: Date, weekStart: Weekday): Date {
  const offset = (d.getDay() - weekStart + 7) % 7;
  return addDays(d, -offset);
}

/** Six full weeks, so the popup never changes height between months. */
export function monthGrid(year: number, monthIndex: number, weekStart: Weekday): Date[][] {
  const first = startOfWeek(day(year, monthIndex, 1), weekStart);
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, i) => addDays(first, week * 7 + i)),
  );
}

export type GridKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End" | "PageUp" | "PageDown";

export const GRID_KEYS: ReadonlySet<string> = new Set<GridKey>([
  "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown",
]);

interface MoveOptions {
  weekStart: Weekday;
  rtl?: boolean;
  shift?: boolean; // Shift+PageUp/PageDown jumps a year
  min?: Date | null;
  max?: Date | null;
}

/** Where focus goes for a key in the date grid (WAI-ARIA date picker dialog pattern). */
export function moveFocus(from: Date, key: GridKey, { weekStart, rtl = false, shift = false, min, max }: MoveOptions): Date {
  const forward = rtl ? -1 : 1;
  let next: Date;
  switch (key) {
    case "ArrowLeft": next = addDays(from, -forward); break;
    case "ArrowRight": next = addDays(from, forward); break;
    case "ArrowUp": next = addDays(from, -7); break;
    case "ArrowDown": next = addDays(from, 7); break;
    case "Home": next = startOfWeek(from, weekStart); break;
    case "End": next = addDays(startOfWeek(from, weekStart), 6); break;
    case "PageUp": next = addMonths(from, shift ? -12 : -1); break;
    case "PageDown": next = addMonths(from, shift ? 12 : 1); break;
  }
  return clampDay(next, min, max);
}

// --- Locale ----------------------------------------------------------------

interface WeekInfo {
  firstDay: number; // 1 = Monday ... 7 = Sunday
}

type LocaleWithWeekInfo = Intl.Locale & {
  getWeekInfo?: () => WeekInfo;
  weekInfo?: WeekInfo; // older engines expose a getter instead of the method
};

export function weekStartFor(locale: string): Weekday {
  try {
    const loc = new Intl.Locale(locale) as LocaleWithWeekInfo;
    const info = loc.getWeekInfo?.() ?? loc.weekInfo;
    if (info) return (info.firstDay % 7) as Weekday;
  } catch {
    // Unknown tag or no week info: fall through to the guess below.
  }
  // Firefox has no week info yet. Most of the world starts on Monday; the
  // common Sunday-first regions are worth a small table.
  const region = (() => {
    try {
      return new Intl.Locale(locale).maximize().region;
    } catch {
      return undefined;
    }
  })();
  return region && ["US", "CA", "MX", "BR", "JP", "KR", "IL", "IN", "PH", "TW", "HK", "ZA", "AU"].includes(region) ? 0 : 1;
}

export function weekdayNames(locale: string, weekStart: Weekday) {
  const long = new Intl.DateTimeFormat(locale, { weekday: "long" });
  const narrow = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  // 2023-01-01 was a Sunday, so Jan (1 + n) is weekday n.
  return Array.from({ length: 7 }, (_, i) => {
    const d = day(2023, 0, 1 + ((weekStart + i) % 7));
    return { long: long.format(d), narrow: narrow.format(d) };
  });
}

type Field = "year" | "month" | "day";

/** Numeric field order for the locale, e.g. ["month","day","year"] for en-US. */
export function fieldOrder(locale: string): Field[] {
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(day(2000, 10, 22))
    .map((p) => p.type)
    .filter((t): t is Field => t === "year" || t === "month" || t === "day");
}

export function formatPattern(locale: string): string {
  const tokens: Record<Field, string> = { year: "YYYY", month: "MM", day: "DD" };
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(day(2000, 10, 22))
    .map((p) => (p.type === "literal" ? p.value : p.type in tokens ? tokens[p.type as Field] : ""))
    .join("");
}

export const formatInput = (d: Date, locale: string) =>
  new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/**
 * Parse what a person typed. Accepts ISO (2026-12-17) and the locale's own
 * numeric order with any separator (12/17/2026, 17.12.2026, 17 12 26).
 * Returns null for anything that isn't a real calendar day.
 */
export function parseInput(text: string, locale: string): Date | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  const numbers = iso ? iso.slice(1).map(Number) : trimmed.split(/\D+/).filter(Boolean).map(Number);
  if (numbers.length !== 3) return null;

  const order: Field[] = iso ? ["year", "month", "day"] : fieldOrder(locale);
  const fields = Object.fromEntries(order.map((f, i) => [f, numbers[i]])) as Record<Field, number>;
  let { year } = fields;
  const { month, day: date } = fields;

  if (year < 100) year += 2000; // "26" means 2026, not 26 AD
  if (month < 1 || month > 12) return null;
  if (date < 1 || date > daysInMonth(year, month - 1)) return null;
  return day(year, month - 1, date);
}
