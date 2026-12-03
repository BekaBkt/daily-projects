export interface MatchRequest {
  id: number;
  pattern: string;
  flags: string;
  text: string;
  limit: number;
}

export interface Group {
  /** 1-based capture group number, same as `$1`, `$2`… */
  index: number;
  name: string | null;
  /** -1 when the group did not take part in this match. */
  start: number;
  end: number;
  text: string | null;
}

export interface Match {
  start: number;
  end: number;
  text: string;
  groups: Group[];
}

export type MatchResponse =
  | {
      id: number;
      ok: true;
      matches: Match[];
      truncated: boolean;
      elapsed: number;
    }
  | { id: number; ok: false; error: string };

export const USER_FLAGS = [
  { flag: "i", label: "ignore case" },
  { flag: "m", label: "multiline: ^ and $ match at line breaks" },
  { flag: "s", label: "dotAll: . matches line breaks" },
  { flag: "u", label: "unicode" },
  { flag: "v", label: "unicode sets" },
  { flag: "y", label: "sticky: each match must start where the last ended" },
] as const;

export type UserFlag = (typeof USER_FLAGS)[number]["flag"];

/**
 * `g` is needed for matchAll and `d` gives us start/end offsets for every
 * capture group, so both are always on. Order follows `RegExp#flags`.
 */
export function effectiveFlags(userFlags: string): string {
  const set = new Set(userFlags + "gd");
  return "dgimsuvy"
    .split("")
    .filter((f) => set.has(f))
    .join("");
}

/**
 * Names of capturing groups in the order they are numbered, `null` for
 * unnamed ones. `match.indices.groups` only maps name -> range, so to label
 * group 3 as `year` we have to count the opening parens ourselves.
 *
 * Skips escapes (`\(`), character classes (`[(]`, nested with the `v`
 * flag), and non-capturing constructs like `(?:`, `(?=`, `(?<=`, `(?<!`.
 */
export function captureGroupNames(
  pattern: string,
  unicodeSets = false,
): (string | null)[] {
  const names: (string | null)[] = [];
  let classDepth = 0;

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];

    if (ch === "\\") {
      i++;
      continue;
    }

    if (classDepth > 0) {
      if (ch === "]") classDepth--;
      else if (ch === "[" && unicodeSets) classDepth++;
      continue;
    }

    if (ch === "[") {
      classDepth = 1;
      continue;
    }

    if (ch !== "(") continue;

    if (pattern[i + 1] !== "?") {
      names.push(null);
      continue;
    }

    const named = /^\(\?<([^>=!][^>]*)>/.exec(pattern.slice(i));
    if (named) names.push(named[1]);
  }

  return names;
}

export function runMatch(req: MatchRequest): MatchResponse {
  const t0 = performance.now();
  let re: RegExp;

  try {
    re = new RegExp(req.pattern, effectiveFlags(req.flags));
  } catch (err) {
    return {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const names = captureGroupNames(req.pattern, req.flags.includes("v"));
  const matches: Match[] = [];
  let truncated = false;

  // matchAll steps past empty matches on its own (advancing by a code point
  // in u/v mode), so patterns like /x*/ don't loop forever.
  for (const m of req.text.matchAll(re)) {
    if (matches.length === req.limit) {
      truncated = true;
      break;
    }

    const start = m.index ?? 0;
    const groups: Group[] = [];

    for (let g = 1; g < m.length; g++) {
      const span = m.indices?.[g];
      groups.push({
        index: g,
        name: names[g - 1] ?? null,
        start: span ? span[0] : -1,
        end: span ? span[1] : -1,
        text: m[g] ?? null,
      });
    }

    matches.push({ start, end: start + m[0].length, text: m[0], groups });
  }

  return {
    id: req.id,
    ok: true,
    matches,
    truncated,
    elapsed: performance.now() - t0,
  };
}

/** Makes invisible characters readable in the match list. */
export function visualize(text: string): string {
  if (text === "") return "(empty)";
  return text.replace(/\n/g, "⏎").replace(/\t/g, "⇥").replace(/ /g, "·");
}
