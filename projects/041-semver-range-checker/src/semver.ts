export type Identifier = string | number;

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
  prerelease: Identifier[];
  build: string[];
}

// SemVer 2.0.0: no leading zeros in numeric parts, dot-separated identifiers.
const NUM = "0|[1-9]\\d*";
const PRE_ID = `(?:${NUM}|\\d*[a-zA-Z-][0-9a-zA-Z-]*)`;
const VERSION_RE = new RegExp(
  `^v?(${NUM})\\.(${NUM})\\.(${NUM})` +
    `(?:-(${PRE_ID}(?:\\.${PRE_ID})*))?` +
    `(?:\\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?$`,
);

export function parseIdentifiers(pre: string): Identifier[] {
  return pre.split(".").map((id) => (/^\d+$/.test(id) ? Number(id) : id));
}

export function parseVersion(input: string): SemVer | null {
  const m = VERSION_RE.exec(input.trim());
  if (!m) return null;
  const [major, minor, patch] = [m[1], m[2], m[3]].map(Number);
  if (![major, minor, patch].every(Number.isSafeInteger)) return null;
  return {
    major,
    minor,
    patch,
    prerelease: m[4] ? parseIdentifiers(m[4]) : [],
    build: m[5] ? m[5].split(".") : [],
  };
}

export function formatVersion(v: SemVer): string {
  const core = `${v.major}.${v.minor}.${v.patch}`;
  return v.prerelease.length ? `${core}-${v.prerelease.join(".")}` : core;
}

export function version(
  major: number,
  minor: number,
  patch: number,
  prerelease: Identifier[] = [],
): SemVer {
  return { major, minor, patch, prerelease, build: [] };
}

function compareIdentifiers(a: Identifier, b: Identifier): number {
  const an = typeof a === "number";
  const bn = typeof b === "number";
  // Numeric identifiers always have lower precedence than alphanumeric ones.
  if (an && !bn) return -1;
  if (!an && bn) return 1;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Precedence per SemVer §11. Build metadata is ignored. */
export function compare(a: SemVer, b: SemVer): number {
  const core =
    Math.sign(a.major - b.major) ||
    Math.sign(a.minor - b.minor) ||
    Math.sign(a.patch - b.patch);
  if (core !== 0) return core;

  const ap = a.prerelease;
  const bp = b.prerelease;
  // A version without a prerelease is higher than one with.
  if (!ap.length && bp.length) return 1;
  if (ap.length && !bp.length) return -1;

  for (let i = 0; i < Math.max(ap.length, bp.length); i++) {
    if (i >= ap.length) return -1; // 1.0.0-alpha < 1.0.0-alpha.1
    if (i >= bp.length) return 1;
    const c = compareIdentifiers(ap[i], bp[i]);
    if (c !== 0) return c;
  }
  return 0;
}

export function sameTuple(a: SemVer, b: SemVer): boolean {
  return a.major === b.major && a.minor === b.minor && a.patch === b.patch;
}
