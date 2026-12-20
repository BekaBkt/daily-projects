/** Base 62, listed in ASCII order so that comparing strings compares numbers. */
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;
const ZERO = "0";
const LAST = "z";

/** The lowest integer part. It has nothing below it, so it is never a key on its own. */
const SMALLEST_INTEGER = "A" + ZERO.repeat(26);
const KEY_PATTERN = /^[A-Za-z][0-9A-Za-z]*$/;

function digitAt(value: string, index: number): number {
  return DIGITS.indexOf(value.charAt(index));
}

/**
 * The head letter stores how many characters the integer part has:
 * `a`–`z` are 2–27 characters counting up, `Z`–`A` are 2–27 counting down.
 * Longer positive integers therefore sort after shorter ones, and longer
 * negative integers sort before them.
 */
function integerLength(head: string): number {
  const code = head.charCodeAt(0);
  return head >= "a" ? code - "a".charCodeAt(0) + 2 : "Z".charCodeAt(0) - code + 2;
}

interface KeyParts {
  readonly integer: string;
  readonly fraction: string;
}

function parseKey(key: string): KeyParts {
  const length = KEY_PATTERN.test(key) ? integerLength(key.charAt(0)) : Infinity;
  const integer = key.slice(0, length);
  const fraction = key.slice(length);
  // A trailing zero would give one position two spellings ("a1" and "a10"),
  // and there is no string between those two.
  if (key.length < length || fraction.endsWith(ZERO) || key === SMALLEST_INTEGER) {
    throw new RangeError(`invalid order key: ${JSON.stringify(key)}`);
  }
  return { integer, fraction };
}

/** Next integer part, or `null` after the largest one. */
function incrementInteger(integer: string): string | null {
  const head = integer.charAt(0);
  const digits = integer.slice(1).split("");

  for (let i = digits.length - 1; i >= 0; i--) {
    const digit = DIGITS.indexOf(digits[i]!);
    if (digit < BASE - 1) {
      digits[i] = DIGITS.charAt(digit + 1);
      return head + digits.join("");
    }
    digits[i] = ZERO;
  }

  // Every digit overflowed: move to the next head and adjust the length.
  if (head === "z") return null;
  if (head === "Z") return "a" + ZERO;
  const next = String.fromCharCode(head.charCodeAt(0) + 1);
  return next + ZERO.repeat(integerLength(next) - 1);
}

/** Previous integer part, or `null` before the smallest one. */
function decrementInteger(integer: string): string | null {
  const head = integer.charAt(0);
  const digits = integer.slice(1).split("");

  for (let i = digits.length - 1; i >= 0; i--) {
    const digit = DIGITS.indexOf(digits[i]!);
    if (digit > 0) {
      digits[i] = DIGITS.charAt(digit - 1);
      return head + digits.join("");
    }
    digits[i] = LAST;
  }

  if (head === "A") return null;
  if (head === "a") return "Z" + LAST;
  const previous = String.fromCharCode(head.charCodeAt(0) - 1);
  return previous + LAST.repeat(integerLength(previous) - 1);
}

/**
 * A short fraction strictly between `lower` and `upper`, where `""` is 0 and
 * `null` is 1. Neither input may end in a zero, and the result never does.
 */
function midpoint(lower: string, upper: string | null): string {
  let result = "";
  let ceiling = upper;

  for (let i = 0; ; i++) {
    const low = i < lower.length ? digitAt(lower, i) : 0;
    const high = ceiling === null ? BASE : digitAt(ceiling, i);

    if (high - low > 1) return result + DIGITS.charAt(Math.round((low + high) / 2));

    if (high !== low) {
      // Neighbouring digits: "5" is already between "49…" and "5x…".
      if (ceiling !== null && ceiling.length > i + 1) return result + DIGITS.charAt(high);
      // Otherwise keep the lower digit. Anything after it stays below `upper`.
      ceiling = null;
    }
    result += DIGITS.charAt(low);
  }
}

/**
 * A key that sorts strictly between `before` and `after`.
 * `null` means "no neighbour on this side", so `keyBetween(last, null)` appends.
 */
export function keyBetween(before: string | null, after: string | null): string {
  const low = before === null ? null : parseKey(before);
  const high = after === null ? null : parseKey(after);

  if (before !== null && after !== null && before >= after) {
    throw new RangeError(`expected ${JSON.stringify(before)} < ${JSON.stringify(after)}`);
  }

  if (low === null) {
    if (high === null) return "a" + ZERO;
    if (high.integer === SMALLEST_INTEGER) return high.integer + midpoint("", high.fraction);
    // "a5" already sorts before "a5V".
    if (high.fraction !== "") return high.integer;
    const previous = decrementInteger(high.integer)!;
    return previous === SMALLEST_INTEGER ? previous + midpoint("", null) : previous;
  }

  if (high !== null && low.integer === high.integer) {
    return low.integer + midpoint(low.fraction, high.fraction);
  }

  const next = incrementInteger(low.integer);
  if (next !== null && (after === null || next < after)) return next;
  return low.integer + midpoint(low.fraction, null);
}

/**
 * `count` ascending keys between two neighbours, for pasting or importing many
 * rows at once. Bisecting keeps them at O(log count) extra characters, where
 * inserting one after another would grow them linearly.
 */
export function keysBetween(before: string | null, after: string | null, count: number): string[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be an integer >= 0, got ${count}`);
  }
  if (count === 0) return [];

  // With an open end the integer part can simply count up or down.
  if (after === null || before === null) {
    const keys: string[] = [];
    let edge = after === null ? before : after;
    for (let i = 0; i < count; i++) {
      edge = after === null ? keyBetween(edge, null) : keyBetween(null, edge);
      keys.push(edge);
    }
    return after === null ? keys : keys.reverse();
  }

  const middle = keyBetween(before, after);
  const left = Math.floor((count - 1) / 2);
  return [
    ...keysBetween(before, middle, left),
    middle,
    ...keysBetween(middle, after, count - 1 - left),
  ];
}

export interface Ordered {
  readonly id: string;
  readonly order: string;
}

/**
 * Sort by key, then by id. Two clients inserting into the same gap offline
 * produce the same key, and the id makes both of them render the same order.
 * Uses `<` on purpose: `localeCompare` would put "a0" before "Z0".
 */
export function compareOrdered(a: Ordered, b: Ordered): number {
  if (a.order !== b.order) return a.order < b.order ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

/**
 * The rows to write when the item at `from` is dropped at index `to`.
 * `items` must be sorted with `compareOrdered`. That is one row, unless the drop
 * lands inside a run of equal keys: then the rest of the run needs new keys too.
 */
export function moveItem(items: readonly Ordered[], from: number, to: number): Ordered[] {
  const moved = items[from];
  if (moved === undefined || items[to] === undefined) {
    throw new RangeError(`cannot move ${from} to ${to} in a list of ${items.length}`);
  }
  if (from === to) return [];

  const rest = items.filter((_, index) => index !== from);
  const before = rest[to - 1]?.order ?? null;

  let end = to;
  while (before !== null && rest[end]?.order === before) end++;

  const changed = [moved, ...rest.slice(to, end)];
  const keys = keysBetween(before, rest[end]?.order ?? null, changed.length);
  return changed.map(({ id }, index) => ({ id, order: keys[index]! }));
}
