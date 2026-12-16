import { useId, useMemo, useState } from "react";
import { compare, formatVersion, parseVersion, type SemVer } from "./semver";
import {
  RangeSyntaxError,
  check,
  describeComparator,
  describeSet,
  formatComparator,
  maxSatisfying,
  parseRange,
  type Options,
  type Range,
  type Verdict,
} from "./range";

const PRESETS: { label: string; range: string }[] = [
  { label: "Caret", range: "^1.2.3" },
  { label: "Caret on 0.x", range: "^0.2.3" },
  { label: "Tilde", range: "~1.2" },
  { label: "Hyphen", range: "1.2 - 2" },
  { label: "OR", range: "<1.0.0 || >=2.0.0 <2.1" },
  { label: "Prerelease", range: ">=1.3.0-beta.1 <2" },
  { label: "X-range", range: "1.x" },
];

const DEFAULT_VERSIONS = `0.2.3
0.2.9
0.3.0
1.0.0
1.2.3
1.2.10
1.3.0-beta.1
1.3.0-beta.2
1.3.0
1.9.9
2.0.0-rc.1
2.0.0
2.0.5
2.1.0
v3.0.0+build.7`;

type Row =
  | { kind: "invalid"; raw: string }
  | { kind: "version"; raw: string; v: SemVer; verdict: Verdict | null };

function explain(row: Extract<Row, { kind: "version" }>, range: Range): string {
  const verdict = row.verdict;
  if (!verdict) return "";
  if (verdict.ok) {
    const set = range.sets[verdict.matchedSet];
    return range.sets.length > 1
      ? `Matches set ${verdict.matchedSet + 1} (${set.source || "*"})`
      : "Matches";
  }
  return verdict.sets
    .map((s, i) => {
      const prefix = range.sets.length > 1 ? `Set ${i + 1}: ` : "";
      if (s.ok) return "";
      if (s.reason === "prerelease") {
        const core = `${row.v.major}.${row.v.minor}.${row.v.patch}`;
        return `${prefix}prerelease, and no comparator opts into ${core} prereleases`;
      }
      return `${prefix}fails ${formatComparator(s.failed)}, must be ${describeComparator(s.failed)}`;
    })
    .join(" · ");
}

export function App() {
  const [rangeText, setRangeText] = useState("^1.2.3");
  const [versionsText, setVersionsText] = useState(DEFAULT_VERSIONS);
  const [includePrerelease, setIncludePrerelease] = useState(false);
  const ids = { range: useId(), rangeHelp: useId(), versions: useId(), pre: useId() };

  const opts: Options = useMemo(() => ({ includePrerelease }), [includePrerelease]);

  const parsed = useMemo((): { range: Range } | { error: string } => {
    try {
      return { range: parseRange(rangeText, opts) };
    } catch (e) {
      if (e instanceof RangeSyntaxError) return { error: e.message };
      throw e;
    }
  }, [rangeText, opts]);

  const range = "range" in parsed ? parsed.range : null;

  const rows = useMemo((): Row[] => {
    const lines = versionsText
      .split(/[\n,]+/)
      .map((l) => l.trim())
      .filter(Boolean);
    const out: Row[] = lines.map((raw) => {
      const v = parseVersion(raw.replace(/^=/, ""));
      return v
        ? { kind: "version", raw, v, verdict: range ? check(range, v, opts) : null }
        : { kind: "invalid", raw };
    });
    // Highest first, like `npm view pkg versions` read bottom-up.
    return out.sort((a, b) =>
      a.kind === "version" && b.kind === "version"
        ? compare(b.v, a.v)
        : a.kind === "invalid"
          ? 1
          : -1,
    );
  }, [versionsText, range, opts]);

  const versions = rows.flatMap((r) => (r.kind === "version" ? [r.v] : []));
  const best = range ? maxSatisfying(versions, range, opts) : null;
  const matchCount = rows.filter((r) => r.kind === "version" && r.verdict?.ok).length;

  return (
    <main className="app">
      <header>
        <h1>Semver Range Checker</h1>
        <p className="lede">
          Type an npm version range and see exactly what it desugars to, which versions
          it accepts, and why the others are rejected.
        </p>
      </header>

      <section className="panel" aria-labelledby={`${ids.range}-h`}>
        <h2 id={`${ids.range}-h`}>Range</h2>
        <label htmlFor={ids.range} className="visually-hidden">
          Version range
        </label>
        <input
          id={ids.range}
          className="range-input"
          value={rangeText}
          onChange={(e) => setRangeText(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={"error" in parsed}
          aria-describedby={ids.rangeHelp}
        />
        <p id={ids.rangeHelp} className={"error" in parsed ? "help error" : "help"} role="status">
          {"error" in parsed
            ? parsed.error
            : "Supports ^ ~ < <= > >= =, x-ranges like 1.x, hyphen ranges and ||."}
        </p>

        <div className="presets" role="group" aria-label="Example ranges">
          {PRESETS.map((p) => (
            <button
              key={p.range}
              type="button"
              aria-pressed={rangeText === p.range}
              onClick={() => setRangeText(p.range)}
            >
              <span>{p.label}</span>
              <code>{p.range}</code>
            </button>
          ))}
        </div>

        <label className="toggle" htmlFor={ids.pre}>
          <input
            id={ids.pre}
            type="checkbox"
            checked={includePrerelease}
            onChange={(e) => setIncludePrerelease(e.target.checked)}
          />
          Include prereleases <code>--include-prerelease</code>
        </label>
      </section>

      {range && (
        <section className="panel" aria-labelledby="reading-h">
          <h2 id="reading-h">How npm reads it</h2>
          <ol className="sets">
            {range.sets.map((set, i) => (
              <li key={i} className="set">
                {range.sets.length > 1 && <span className="set-label">Set {i + 1}</span>}
                <ul className="parts">
                  {set.parts.length === 0 && (
                    <li>
                      <code>{set.source || "(empty)"}</code> → <code>*</code>
                    </li>
                  )}
                  {set.parts.map((part, j) => (
                    <li key={j}>
                      <code>{part.source}</code>
                      <span aria-hidden="true"> → </span>
                      <span className="visually-hidden"> becomes </span>
                      {part.comparators.length ? (
                        part.comparators.map((c, k) => (
                          <code key={k} className="chip">
                            {formatComparator(c)}
                          </code>
                        ))
                      ) : (
                        <code className="chip">*</code>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="plain">
                  {includePrerelease && !set.comparators.length
                    ? "any version"
                    : describeSet(set)}
                </p>
              </li>
            ))}
          </ol>
          {range.sets.length > 1 && (
            <p className="note">A version matches if it satisfies any one set.</p>
          )}
        </section>
      )}

      <section className="panel results-panel" aria-labelledby="results-h">
        <div className="results-head">
          <h2 id="results-h">Versions</h2>
          <p className="best" aria-live="polite">
            {range &&
              (best ? (
                <>
                  <code>npm install</code> picks <strong>{formatVersion(best)}</strong> ·{" "}
                  {matchCount} of {versions.length} match
                </>
              ) : (
                <>No listed version matches</>
              ))}
          </p>
        </div>

        <div className="results-grid">
          <div className="versions-input">
            <label htmlFor={ids.versions}>Published versions, one per line</label>
            <textarea
              id={ids.versions}
              value={versionsText}
              onChange={(e) => setVersionsText(e.target.value)}
              spellCheck={false}
              rows={16}
            />
          </div>

          <table className="results">
            <caption className="visually-hidden">Which versions satisfy the range</caption>
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Result</th>
                <th scope="col">Why</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) =>
                row.kind === "invalid" ? (
                  <tr key={i} className="invalid">
                    <th scope="row">
                      <code>{row.raw}</code>
                    </th>
                    <td>Invalid</td>
                    <td>Not a valid SemVer 2.0 version</td>
                  </tr>
                ) : (
                  <tr
                    key={i}
                    className={[
                      row.verdict?.ok ? "pass" : "fail",
                      best && compare(row.v, best) === 0 ? "best-row" : "",
                    ].join(" ")}
                  >
                    <th scope="row">
                      <code>{row.raw}</code>
                    </th>
                    <td>
                      {row.verdict ? (
                        <span className="badge">
                          <span aria-hidden="true">{row.verdict.ok ? "✓" : "✕"}</span>
                          {row.verdict.ok ? "Match" : "No match"}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{range && explain(row, range)}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
