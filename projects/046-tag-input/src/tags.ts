export type RejectReason = "empty" | "duplicate" | "limit" | "invalid";

export interface Rejection {
  value: string;
  reason: RejectReason;
  message?: string;
}

export interface AddOptions {
  max?: number;
  caseSensitive?: boolean;
  /** Normalises a candidate before it is checked, e.g. lowercasing or trimming a leading "#". */
  transform?: (value: string) => string;
  /** Returns an error message, or null when the value is fine. */
  validate?: (value: string) => string | null;
}

export interface AddResult {
  tags: string[];
  added: string[];
  rejected: Rejection[];
}

const DELIMITERS = /[,;\n\r\t]+/;

/** Splits pasted or typed text into candidate tags. */
export function splitCandidates(raw: string): string[] {
  return raw
    .split(DELIMITERS)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/** True if the text contains a delimiter, so it should be committed right away. */
export function hasDelimiter(raw: string): boolean {
  return DELIMITERS.test(raw);
}

/**
 * Adds candidates to the existing list in order. Each candidate is
 * transformed, validated and de-duplicated against both the existing tags
 * and the ones added earlier in the same call. Nothing is mutated.
 */
export function addTags(existing: readonly string[], candidates: readonly string[], options: AddOptions = {}): AddResult {
  const { max = Infinity, caseSensitive = false, transform, validate } = options;
  const key = (value: string) => (caseSensitive ? value : value.toLocaleLowerCase());

  const tags = [...existing];
  const seen = new Set(tags.map(key));
  const added: string[] = [];
  const rejected: Rejection[] = [];

  for (const candidate of candidates) {
    const value = (transform ? transform(candidate) : candidate).trim();

    if (value === "") {
      rejected.push({ value: candidate, reason: "empty" });
      continue;
    }
    if (seen.has(key(value))) {
      rejected.push({ value, reason: "duplicate" });
      continue;
    }
    if (tags.length >= max) {
      rejected.push({ value, reason: "limit" });
      continue;
    }
    const error = validate?.(value) ?? null;
    if (error !== null) {
      rejected.push({ value, reason: "invalid", message: error });
      continue;
    }

    tags.push(value);
    seen.add(key(value));
    added.push(value);
  }

  return { tags, added, rejected };
}

export function removeAt(tags: readonly string[], index: number): string[] {
  return tags.filter((_, i) => i !== index);
}

/**
 * Where focus should go after removing the tag at `index` from a list of
 * `length` tags. Backspace walks left like in a text field; Delete (and a
 * click on ×) keeps focus at the same position, which is now the next tag,
 * and falls through to the input when the last tag goes.
 */
export function focusAfterRemove(index: number, length: number, direction: "backward" | "forward"): number | "input" {
  const remaining = length - 1;
  if (remaining === 0) return "input";
  if (direction === "backward") return Math.max(0, index - 1);
  return index < remaining ? index : "input";
}

export function describeRejection(rejection: Rejection, max?: number): string {
  switch (rejection.reason) {
    case "empty":
      return "Empty values are ignored.";
    case "duplicate":
      return `“${rejection.value}” is already added.`;
    case "limit":
      return `You can add up to ${max} items.`;
    case "invalid":
      return rejection.message ?? `“${rejection.value}” isn't valid.`;
  }
}
