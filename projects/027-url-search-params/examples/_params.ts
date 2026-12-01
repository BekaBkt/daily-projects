// Typed query-string state: a codec per param, a default per field.
//
// Rules the helpers follow:
// - Reading never throws. A value that doesn't parse falls back to the
//   default, because URLs are user input (hand-edited, old bookmarks).
// - Writing omits params equal to their default, so the "clean" page has a
//   clean URL and links stay short.
// - Params the schema doesn't know (utm_*, feature flags) are left alone.

export type Codec<T> = {
  /** All values for the key, in order (from `getAll`). */
  parse(raw: readonly string[]): T | undefined;
  serialize(value: T): string[];
};

export type Field<T> = { codec: Codec<T>; fallback: T };

// `any` here only erases T at the container level; StateOf recovers it.
export type Fields = Record<string, Field<any>>;

export type StateOf<F extends Fields> = { [K in keyof F]: F[K] extends Field<infer T> ? T : never };

export const field = <T>(codec: Codec<T>, fallback: T): Field<T> => ({ codec, fallback });

const first = (raw: readonly string[]) => raw.find((value) => value !== "");

// No trimming here on purpose: a controlled <input> reads its value back
// from the URL, so a codec that trims eats the space the user just typed
// between two words. Trim where the value is used (the filter), not here.
export const text: Codec<string> = {
  parse: (raw) => first(raw),
  serialize: (value) => (value === "" ? [] : [value]),
};

export const int = ({ min = -Infinity, max = Infinity } = {}): Codec<number> => ({
  parse(raw) {
    const value = first(raw);
    if (value === undefined || !/^-?\d+$/.test(value)) return undefined; // Number("") is 0, Number("1e3") is 1000
    const n = Number(value);
    return Number.isSafeInteger(n) && n >= min && n <= max ? n : undefined;
  },
  serialize: (value) => [String(value)],
});

export const oneOf = <const V extends readonly string[]>(values: V): Codec<V[number]> => ({
  parse(raw) {
    const value = first(raw);
    return values.find((v) => v === value);
  },
  serialize: (value) => [value],
});

export const flag: Codec<boolean> = {
  parse(raw) {
    const value = first(raw);
    return value === "1" ? true : value === "0" ? false : undefined;
  },
  serialize: (value) => [value ? "1" : "0"],
};

/** Repeated keys (?tag=a&tag=b), deduped, empty values dropped, order kept. */
export const list: Codec<string[]> = {
  parse: (raw) => [...new Set(raw.filter((value) => value !== ""))],
  serialize: (value) => [...new Set(value)],
};

export function readParams<F extends Fields>(fields: F, params: URLSearchParams): StateOf<F> {
  const state: Record<string, unknown> = {};
  for (const [key, { codec, fallback }] of Object.entries(fields)) {
    state[key] = codec.parse(params.getAll(key)) ?? fallback;
  }
  return state as StateOf<F>;
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Returns a new URLSearchParams with `patch` applied on top of `current`.
 * Keys not in `fields` are copied through untouched.
 */
export function writeParams<F extends Fields>(
  fields: F,
  current: URLSearchParams,
  patch: Partial<StateOf<F>>,
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const [key, value] of Object.entries(patch)) {
    const known = fields[key];
    if (!known || value === undefined) continue;
    next.delete(key);
    const serialized = known.codec.serialize(value);
    if (same(serialized, known.codec.serialize(known.fallback))) continue;
    for (const item of serialized) next.append(key, item);
  }
  return next;
}
