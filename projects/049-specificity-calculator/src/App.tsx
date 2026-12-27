import { useId, useMemo, useState, type ReactNode } from "react";
import {
  compare,
  decidingColumn,
  formatSpecificity,
  parseSelectorList,
  SelectorError,
  type ComplexSelector,
  type Part,
  type PartKind,
  type Specificity,
} from "./specificity";

const EXAMPLE = `#nav .item > a:hover
.nav li a, .nav li a:focus-visible
:is(#nav, .menu) a
:where(#nav) a.active
a:not(.external, [rel="nofollow"])
li:nth-child(2n + 1 of .visible)
.card:has(> img, figure) h2::before`;

const CASCADE_EXAMPLE = `button
.btn
.btn.btn-primary
.toolbar .btn
[type="submit"]
:where(.theme-dark) .btn
#checkout button`;

const COLUMN_LABELS = ["IDs", "classes, attributes and pseudo-classes", "types and pseudo-elements"] as const;
const COLUMN_SHORT = ["A", "B", "C"] as const;

const KIND_LABELS: Record<PartKind, string> = {
  id: "ID",
  class: "class",
  attribute: "attribute",
  "pseudo-class": "pseudo-class",
  type: "type",
  "pseudo-element": "pseudo-element",
  universal: "universal",
  logical: "selector argument",
};

interface Entry {
  key: string;
  line: number;
  /** Position in the stylesheet; later rules win ties. */
  order: number;
  lineText: string;
  selector: ComplexSelector;
}

interface LineError {
  line: number;
  lineText: string;
  message: string;
  index: number;
}

function analyze(text: string): { entries: Entry[]; errors: LineError[] } {
  const entries: Entry[] = [];
  const errors: LineError[] = [];
  text.split("\n").forEach((lineText, i) => {
    try {
      parseSelectorList(lineText).forEach((selector, j) => {
        entries.push({ key: `${i}:${j}`, line: i + 1, order: entries.length, lineText, selector });
      });
    } catch (err) {
      if (!(err instanceof SelectorError)) throw err;
      errors.push({ line: i + 1, lineText, message: err.message, index: err.index });
    }
  });
  return { entries, errors };
}

function byCascade(a: Entry, b: Entry): number {
  return compare(b.selector.spec, a.selector.spec) || b.order - a.order;
}

function reasonAgainst(entry: Entry, next: Entry | undefined): string {
  if (!next) return "Least specific";
  const col = decidingColumn(entry.selector.spec, next.selector.spec);
  if (col === -1) return `Ties with the next one; wins by coming later (line ${entry.line} vs ${next.line})`;
  return `Beats the next one on ${COLUMN_LABELS[col]}`;
}

function Highlighted({ text, from, to, parts }: { text: string; from: number; to: number; parts: Part[] }) {
  const pieces: ReactNode[] = [];
  let at = from;
  for (const part of parts) {
    if (part.start > at) pieces.push(text.slice(at, part.start));
    pieces.push(
      <span key={part.start} className={`tok tok-${part.kind}`}>
        {part.text}
      </span>,
    );
    at = part.end;
  }
  if (at < to) pieces.push(text.slice(at, to));
  return <code className="selector">{pieces}</code>;
}

function SpecCells({ spec, highlight }: { spec: Specificity; highlight: number }) {
  return (
    <>
      {spec.map((n, col) => (
        <td key={col} className={`num${n === 0 ? " zero" : ""}${col === highlight ? " decides" : ""}`}>
          {n}
        </td>
      ))}
    </>
  );
}

function Breakdown({ entry }: { entry: Entry }) {
  const { selector } = entry;
  return (
    <section className="panel" aria-labelledby="breakdown-title">
      <div className="row">
        <h2 id="breakdown-title">Breakdown</h2>
        <span className="total">{formatSpecificity(selector.spec)}</span>
      </div>
      <p className="source">
        <Highlighted text={entry.lineText} from={selector.start} to={selector.end} parts={selector.parts} />
      </p>
      <ul className="parts">
        {selector.parts.map((part) => (
          <li key={part.start}>
            <div className="part-head">
              <code className={`tok tok-${part.kind}`}>{part.text}</code>
              <span className="kind">{KIND_LABELS[part.kind]}</span>
              <span className="part-spec">{formatSpecificity(part.spec)}</span>
            </div>
            {part.note && <p className="note">{part.note}</p>}
            {part.args && (
              <ul className="args">
                {part.args.map((arg, i) => (
                  <li key={arg.start} className={i === part.used ? "used" : undefined}>
                    <Highlighted text={entry.lineText} from={arg.start} to={arg.end} parts={arg.parts} />
                    <span className="part-spec">{formatSpecificity(arg.spec)}</span>
                    {i === part.used && <span className="sr-only"> (counted)</span>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function App() {
  const [text, setText] = useState(EXAMPLE);
  const [order, setOrder] = useState<"cascade" | "source">("cascade");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const inputId = useId();
  const errorId = useId();

  const { entries, errors } = useMemo(() => analyze(text), [text]);
  const ranked = useMemo(() => [...entries].sort(byCascade), [entries]);
  const rows = order === "cascade" ? ranked : entries;
  const winner = ranked[0];
  const selected = entries.find((e) => e.key === selectedKey) ?? winner;

  return (
    <main className="app">
      <header>
        <h1>Specificity Calculator</h1>
        <p className="lede">
          Paste selectors, one rule per line. Each one is scored as (IDs, classes, types) using the Selectors Level 4
          rules, and ranked the way the cascade would rank them if they all matched the same element.
        </p>
      </header>

      <section className="panel">
        <div className="row">
          <label htmlFor={inputId}>Selectors</label>
          <div className="presets">
            <button type="button" className="chip" onClick={() => setText(EXAMPLE)}>
              Modern selectors
            </button>
            <button type="button" className="chip" onClick={() => setText(CASCADE_EXAMPLE)}>
              Button styles
            </button>
            <button type="button" className="chip" onClick={() => setText("")}>
              Clear
            </button>
          </div>
        </div>
        <textarea
          id={inputId}
          rows={8}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={errors.length > 0}
          aria-describedby={errorId}
        />
        <div id={errorId} role="status" className="errors">
          {errors.map((err) => (
            <div key={err.line} className="error">
              <p>
                Line {err.line}: {err.message}
              </p>
              <pre aria-hidden="true">
                {err.lineText}
                {"\n"}
                {" ".repeat(err.index)}^
              </pre>
            </div>
          ))}
        </div>
      </section>

      <div className="workspace">
        <section className="panel" aria-labelledby="results-title">
          <div className="row">
            <h2 id="results-title">Ranking</h2>
            <fieldset className="toggles">
              <legend className="sr-only">Order</legend>
              <label>
                <input
                  type="radio"
                  name="order"
                  checked={order === "cascade"}
                  onChange={() => setOrder("cascade")}
                />
                By specificity
              </label>
              <label>
                <input type="radio" name="order" checked={order === "source"} onChange={() => setOrder("source")} />
                Source order
              </label>
            </fieldset>
          </div>

          {winner ? (
            <>
              <p className="verdict">
                If these all match one element,{" "}
                <Highlighted
                  text={winner.lineText}
                  from={winner.selector.start}
                  to={winner.selector.end}
                  parts={winner.selector.parts}
                />{" "}
                wins.
              </p>
              <div className="table-wrap">
                <table>
                  <caption className="sr-only">
                    Selectors with their specificity, {order === "cascade" ? "most specific first" : "in source order"}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Selector</th>
                      {COLUMN_SHORT.map((c, i) => (
                        <th key={c} scope="col" className="num">
                          <abbr title={COLUMN_LABELS[i]}>{c}</abbr>
                        </th>
                      ))}
                      <th scope="col">Why</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((entry) => {
                      const rank = ranked.indexOf(entry);
                      const next = ranked[rank + 1];
                      const decides = next ? decidingColumn(entry.selector.spec, next.selector.spec) : -1;
                      return (
                        <tr key={entry.key} className={entry === selected ? "selected" : undefined}>
                          <td className="rank">{rank + 1}</td>
                          <th scope="row">
                            <button
                              type="button"
                              className="pick"
                              aria-pressed={entry === selected}
                              onClick={() => setSelectedKey(entry.key)}
                            >
                              <Highlighted
                                text={entry.lineText}
                                from={entry.selector.start}
                                to={entry.selector.end}
                                parts={entry.selector.parts}
                              />
                            </button>
                          </th>
                          <SpecCells spec={entry.selector.spec} highlight={decides} />
                          <td className="why">{reasonAgainst(entry, next)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="hint">Nothing to rank yet. Type a selector like <code>.nav a:hover</code>.</p>
          )}

          <ul className="legend" aria-label="Colour key">
            <li>
              <span className="tok tok-id">#id</span> adds to A
            </li>
            <li>
              <span className="tok tok-class">.class</span> <span className="tok tok-attribute">[attr]</span>{" "}
              <span className="tok tok-pseudo-class">:hover</span> add to B
            </li>
            <li>
              <span className="tok tok-type">div</span> <span className="tok tok-pseudo-element">::before</span> add to C
            </li>
            <li>
              <span className="tok tok-logical">:is()</span> takes its strongest argument,{" "}
              <span className="tok tok-universal">*</span> adds nothing
            </li>
          </ul>
        </section>

        {selected && <Breakdown entry={selected} />}
      </div>
    </main>
  );
}
