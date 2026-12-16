import {
  compare,
  formatVersion,
  parseIdentifiers,
  sameTuple,
  version,
  type Identifier,
  type SemVer,
} from "./semver";

export type Op = "<" | "<=" | ">" | ">=" | "=";

export interface Comparator {
  op: Op;
  version: SemVer;
}

/** One source token (or hyphen range) and what it desugars to. */
export interface Part {
  source: string;
  comparators: Comparator[];
}

/** Comparators inside a set are ANDed. An empty set matches any release. */
export interface ComparatorSet {
  source: string;
  parts: Part[];
  comparators: Comparator[];
}

export interface Range {
  sets: ComparatorSet[]; // ORed together
}

export interface Options {
  includePrerelease: boolean;
}

export class RangeSyntaxError extends Error {}

interface Partial {
  major: number | null;
  minor: number | null;
  patch: number | null;
  prerelease: Identifier[];
}

const NUM_OR_X = "(0|[1-9]\\d*|[xX*])";
const PARTIAL_RE = new RegExp(
  `^v?${NUM_OR_X}(?:\\.${NUM_OR_X}(?:\\.${NUM_OR_X}` +
    `(?:-([0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?` +
    `(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?)?)?$`,
);

function parsePartial(text: string): Partial {
  const m = PARTIAL_RE.exec(text);
  if (!m) throw new RangeSyntaxError(`Can't read "${text}" as a version.`);
  const nums: (number | null)[] = [];
  let wild = false;
  for (const raw of [m[1], m[2], m[3]]) {
    const isWild = raw === undefined || /^[xX*]$/.test(raw);
    // 1.x.3 is ambiguous, so npm rejects the whole range.
    if (wild && !isWild) throw new RangeSyntaxError(`"${text}" has a number after a wildcard.`);
    wild ||= isWild;
    nums.push(wild ? null : Number(raw));
  }
  if (m[4] && nums[2] === null) {
    throw new RangeSyntaxError(`"${text}" has a prerelease tag but no full version.`);
  }
  return {
    major: nums[0],
    minor: nums[1],
    patch: nums[2],
    prerelease: m[4] ? parseIdentifiers(m[4]) : [],
  };
}

const NEVER: Comparator = { op: "<", version: version(0, 0, 0, [0]) };

const lt = (v: SemVer): Comparator => ({ op: "<", version: v });
const gte = (v: SemVer): Comparator => ({ op: ">=", version: v });
/** Upper bound that also shuts out prereleases of the next version. */
const below = (M: number, m: number, p: number) => lt(version(M, m, p, [0]));

function full(p: Partial): SemVer {
  return version(p.major!, p.minor!, p.patch!, p.prerelease);
}

function desugar(op: string, p: Partial, opts: Options): Comparator[] {
  // With includePrerelease, x-range lower bounds start at the first prerelease.
  const lp: Identifier[] = opts.includePrerelease ? [0] : [];
  const { major: M, minor: m, patch: pt } = p;

  if (M === null) {
    return op === "<" || op === ">" ? [NEVER] : [];
  }

  switch (op) {
    case "":
    case "=":
      if (m === null) return [gte(version(M, 0, 0, lp)), below(M + 1, 0, 0)];
      if (pt === null) return [gte(version(M, m, 0, lp)), below(M, m + 1, 0)];
      return [{ op: "=", version: full(p) }];
    case ">":
      if (m === null) return [gte(version(M + 1, 0, 0, lp))];
      if (pt === null) return [gte(version(M, m + 1, 0, lp))];
      return [{ op: ">", version: full(p) }];
    case ">=":
      if (m === null) return [gte(version(M, 0, 0, lp))];
      if (pt === null) return [gte(version(M, m, 0, lp))];
      return [gte(full(p))];
    case "<":
      if (m === null) return [below(M, 0, 0)];
      if (pt === null) return [below(M, m, 0)];
      return [lt(full(p))];
    case "<=":
      if (m === null) return [below(M + 1, 0, 0)];
      if (pt === null) return [below(M, m + 1, 0)];
      return [{ op: "<=", version: full(p) }];
    case "~":
    case "~>":
      if (m === null) return [gte(version(M, 0, 0, lp)), below(M + 1, 0, 0)];
      if (pt === null) return [gte(version(M, m, 0, lp)), below(M, m + 1, 0)];
      return [gte(full(p)), below(M, m + 1, 0)];
    case "^": {
      if (m === null) return [gte(version(M, 0, 0, lp)), below(M + 1, 0, 0)];
      const from = pt === null ? version(M, m, 0, lp) : full(p);
      // The first non-zero part is the one that may not change.
      if (M > 0) return [gte(from), below(M + 1, 0, 0)];
      if (pt === null || m > 0) return [gte(from), below(0, m + 1, 0)];
      return [gte(from), below(0, 0, pt + 1)];
    }
    default:
      throw new RangeSyntaxError(`Unknown operator "${op}".`);
  }
}

function hyphen(fromText: string, toText: string, opts: Options): Comparator[] {
  const lp: Identifier[] = opts.includePrerelease ? [0] : [];
  const a = parsePartial(fromText);
  const b = parsePartial(toText);
  const out: Comparator[] = [];

  if (a.major !== null) {
    out.push(
      gte(
        a.minor === null
          ? version(a.major, 0, 0, lp)
          : a.patch === null
            ? version(a.major, a.minor, 0, lp)
            : a.prerelease.length
              ? full(a)
              : version(a.major, a.minor, a.patch, lp),
      ),
    );
  }
  if (b.major !== null) {
    // A partial upper bound is inclusive of the whole partial: 1.2.3 - 2 is <3.0.0-0.
    if (b.minor === null) out.push(below(b.major + 1, 0, 0));
    else if (b.patch === null) out.push(below(b.major, b.minor + 1, 0));
    else out.push({ op: "<=", version: full(b) });
  }
  return out;
}

const OP_RE = /^(<=|>=|<|>|=|~>|~|\^)?(.*)$/;

function parseSet(source: string, opts: Options): ComparatorSet {
  const text = source.trim();
  const range = /^(\S+)\s+-\s+(\S+)$/.exec(text);
  const parts: Part[] = range
    ? [{ source: text, comparators: hyphen(range[1], range[2], opts) }]
    : text
        // ">= 1.2.3" is the same as ">=1.2.3".
        .replace(/(<=|>=|<|>|=|~>|~|\^)\s+/g, "$1")
        .split(/\s+/)
        .filter(Boolean)
        .map((token) => {
          const [, op = "", rest] = OP_RE.exec(token)!;
          if (!rest) throw new RangeSyntaxError(`"${token}" is missing a version.`);
          return { source: token, comparators: desugar(op, parsePartial(rest), opts) };
        });

  return { source: text, parts, comparators: parts.flatMap((p) => p.comparators) };
}

export function parseRange(input: string, opts: Options): Range {
  return { sets: input.split("||").map((s) => parseSet(s, opts)) };
}

export function testComparator(c: Comparator, v: SemVer): boolean {
  const d = compare(v, c.version);
  switch (c.op) {
    case "<":
      return d < 0;
    case "<=":
      return d <= 0;
    case ">":
      return d > 0;
    case ">=":
      return d >= 0;
    case "=":
      return d === 0;
  }
}

export type SetVerdict =
  | { ok: true }
  | { ok: false; reason: "comparator"; failed: Comparator }
  | { ok: false; reason: "prerelease" };

export function testSet(set: ComparatorSet, v: SemVer, opts: Options): SetVerdict {
  for (const c of set.comparators) {
    if (!testComparator(c, v)) return { ok: false, reason: "comparator", failed: c };
  }
  if (v.prerelease.length && !opts.includePrerelease) {
    // A prerelease only matches if the range opted into prereleases of that exact
    // major.minor.patch. ^1.2.3-beta.1 allows 1.2.3-beta.2, not 1.3.0-beta.1.
    const allowed = set.comparators.some(
      (c) => c.version.prerelease.length > 0 && sameTuple(c.version, v),
    );
    if (!allowed) return { ok: false, reason: "prerelease" };
  }
  return { ok: true };
}

export interface Verdict {
  ok: boolean;
  /** Index of the first set that matched, or -1. */
  matchedSet: number;
  sets: SetVerdict[];
}

export function check(range: Range, v: SemVer, opts: Options): Verdict {
  const sets = range.sets.map((s) => testSet(s, v, opts));
  const matchedSet = sets.findIndex((s) => s.ok);
  return { ok: matchedSet !== -1, matchedSet, sets };
}

export function satisfies(v: SemVer, range: Range, opts: Options): boolean {
  return check(range, v, opts).ok;
}

/** What `npm install` would pick: the highest version that satisfies the range. */
export function maxSatisfying(
  versions: SemVer[],
  range: Range,
  opts: Options,
): SemVer | null {
  let best: SemVer | null = null;
  for (const v of versions) {
    if (satisfies(v, range, opts) && (!best || compare(v, best) > 0)) best = v;
  }
  return best;
}

export function formatComparator(c: Comparator): string {
  return `${c.op === "=" ? "" : c.op}${formatVersion(c.version)}`;
}

/** Plain-English reading of one comparator, hiding the -0 trick. */
export function describeComparator(c: Comparator): string {
  const v = c.version;
  const isFloor = v.prerelease.length === 1 && v.prerelease[0] === 0;
  const core = `${v.major}.${v.minor}.${v.patch}`;
  if (c.op === "<" && isFloor) {
    return v.major === 0 && v.minor === 0 && v.patch === 0
      ? "nothing"
      : `below ${core}, no ${core} prereleases`;
  }
  if (c.op === ">=" && isFloor) return `${core} or higher, prereleases included`;
  const s = formatVersion(v);
  switch (c.op) {
    case "<":
      return `below ${s}`;
    case "<=":
      return `${s} or lower`;
    case ">":
      return `above ${s}`;
    case ">=":
      return `${s} or higher`;
    case "=":
      return `exactly ${s}`;
  }
}

export function describeSet(set: ComparatorSet): string {
  if (!set.comparators.length) return "any release";
  if (set.comparators.some((c) => describeComparator(c) === "nothing")) {
    return "nothing (no version can match)";
  }
  return set.comparators.map(describeComparator).join(", and ");
}
