import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { arcToCenter, pathBox, segmentBox, segmentLength, segmentPathData } from "./geometry";
import { commandName, formatNumber, parsePath, PathSyntaxError, serialize, type Segment } from "./path";

const PRESETS: { label: string; d: string }[] = [
  {
    label: "Heart",
    d: "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
  },
  {
    label: "Smooth wave",
    d: "M10 80 Q 52.5 10, 95 80 T 180 80 T 265 80",
  },
  {
    label: "Arcs",
    d: "M30 10h80a20 20 0 010 40H30a20 20 0 010-40zm2 20a8 8 0 1016 0 8 8 0 10-16 0M130 30a5 5 0 0140 0",
  },
  {
    label: "Compact",
    d: "M0,0L10-5.5.5.5h20v10c-5 0-5 10-10 10s-5-10-10-10z",
  },
];

type ParseResult = { ok: true; segments: Segment[] } | { ok: false; error: string; position: number };

function tryParse(d: string): ParseResult {
  try {
    return { ok: true, segments: parsePath(d) };
  } catch (err) {
    if (err instanceof PathSyntaxError) return { ok: false, error: err.message, position: err.position };
    throw err;
  }
}

function argLabels(seg: Segment): string[] {
  switch (seg.kind) {
    case "M":
    case "L":
    case "T":
      return ["x", "y"];
    case "H":
      return ["x"];
    case "V":
      return ["y"];
    case "C":
      return ["x1", "y1", "x2", "y2", "x", "y"];
    case "S":
      return ["x2", "y2", "x", "y"];
    case "Q":
      return ["x1", "y1", "x", "y"];
    case "A":
      return ["rx", "ry", "rot", "large", "sweep", "x", "y"];
    case "Z":
      return [];
  }
}

const fmt = (n: number) => formatNumber(n, 2);

export function App() {
  const [d, setD] = useState(PRESETS[0].d);
  const [selected, setSelected] = useState(0);
  const [fill, setFill] = useState(true);
  const [fillRule, setFillRule] = useState<"nonzero" | "evenodd">("nonzero");
  const [precision, setPrecision] = useState(2);
  const [copied, setCopied] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const inputId = useId();
  const errorId = useId();

  // Keep showing the last good path while the user is mid-edit.
  const [lastGood, setLastGood] = useState<Segment[]>(() => parsePath(PRESETS[0].d));
  const result = useMemo(() => tryParse(d), [d]);
  if (result.ok && result.segments !== lastGood) setLastGood(result.segments);
  const segments = result.ok ? result.segments : lastGood;

  const active = segments.length ? segments[Math.min(selected, segments.length - 1)] : null;

  const view = useMemo(() => {
    const box = pathBox(segments);
    if (!box) return { viewBox: "0 0 100 100", size: 100 };
    const w = Math.max(box.maxX - box.minX, 1);
    const h = Math.max(box.maxY - box.minY, 1);
    const pad = Math.max(w, h) * 0.12;
    return {
      viewBox: `${box.minX - pad} ${box.minY - pad} ${w + pad * 2} ${h + pad * 2}`,
      size: Math.max(w, h) + pad * 2,
    };
  }, [segments]);

  const outputs = useMemo(
    () => ({
      absolute: serialize(segments, "absolute", precision),
      relative: serialize(segments, "relative", precision),
    }),
    [segments, precision],
  );

  const totalLength = useMemo(() => segments.reduce((sum, s) => sum + segmentLength(s), 0), [segments]);
  const box = pathBox(segments);

  function select(index: number, focus: boolean) {
    const next = Math.max(0, Math.min(segments.length - 1, index));
    setSelected(next);
    if (focus) {
      listRef.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
    }
  }

  function onListKeyDown(e: KeyboardEvent<HTMLOListElement>) {
    const current = active?.index ?? 0;
    const moves: Record<string, number> = {
      ArrowDown: current + 1,
      ArrowUp: current - 1,
      Home: 0,
      End: segments.length - 1,
    };
    if (e.key in moves) {
      e.preventDefault();
      select(moves[e.key], true);
    }
  }

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
    } catch {
      setCopied(null);
    }
  }

  const handleR = view.size * 0.012;
  const center = active ? arcToCenter(active) : null;

  return (
    <main className="app">
      <header>
        <h1>SVG Path Inspector</h1>
        <p className="lede">
          Paste a path's <code>d</code> attribute to see every segment, its control points, and the same path written
          fully absolute or fully relative.
        </p>
      </header>

      <section className="panel input-panel" aria-labelledby={`${inputId}-label`}>
        <div className="row">
          <label id={`${inputId}-label`} htmlFor={inputId}>
            Path data
          </label>
          <div className="presets" role="group" aria-label="Examples">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="chip"
                aria-pressed={d === p.d}
                onClick={() => {
                  setD(p.d);
                  setSelected(0);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <textarea
          id={inputId}
          value={d}
          spellCheck={false}
          rows={3}
          aria-invalid={!result.ok}
          aria-describedby={errorId}
          onChange={(e) => setD(e.target.value)}
        />
        <p id={errorId} className={result.ok ? "status" : "status error"} role="status">
          {result.ok
            ? `${segments.length} segment${segments.length === 1 ? "" : "s"}, length ≈ ${fmt(totalLength)}`
            : `${result.error} Showing the last valid path.`}
        </p>
      </section>

      <div className="workspace">
        <section className="panel preview-panel" aria-labelledby="preview-title">
          <div className="row">
            <h2 id="preview-title">Preview</h2>
            <div className="toggles">
              <label>
                <input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} /> Fill
              </label>
              <label>
                Fill rule{" "}
                <select
                  value={fillRule}
                  disabled={!fill}
                  onChange={(e) => setFillRule(e.target.value as "nonzero" | "evenodd")}
                >
                  <option value="nonzero">nonzero</option>
                  <option value="evenodd">evenodd</option>
                </select>
              </label>
            </div>
          </div>
          <svg
            className="canvas"
            viewBox={view.viewBox}
            role="img"
            aria-label={active ? `Path preview, segment ${active.index + 1} highlighted` : "Empty path preview"}
          >
            <path
              d={d && result.ok ? d : serialize(segments, "absolute", 6)}
              className={fill ? "shape filled" : "shape"}
              fillRule={fillRule}
            />
            {segments.map((seg) => (
              <path
                key={seg.index}
                d={segmentPathData(seg)}
                className="hit"
                onClick={() => setSelected(seg.index)}
              />
            ))}
            {active && (
              <g className="overlay" aria-hidden="true">
                {center && (
                  <ellipse
                    className="ghost"
                    cx={center.cx}
                    cy={center.cy}
                    rx={center.rx}
                    ry={center.ry}
                    transform={`rotate(${(center.phi * 180) / Math.PI} ${center.cx} ${center.cy})`}
                  />
                )}
                <path d={segmentPathData(active)} className={active.kind === "Z" ? "active dashed" : "active"} />
                {active.geom.type === "cubic" && (
                  <>
                    <line className="arm" x1={active.start.x} y1={active.start.y} x2={active.geom.c1.x} y2={active.geom.c1.y} />
                    <line className="arm" x1={active.end.x} y1={active.end.y} x2={active.geom.c2.x} y2={active.geom.c2.y} />
                    <circle className={active.geom.reflected ? "control reflected" : "control"} cx={active.geom.c1.x} cy={active.geom.c1.y} r={handleR} />
                    <circle className="control" cx={active.geom.c2.x} cy={active.geom.c2.y} r={handleR} />
                  </>
                )}
                {active.geom.type === "quad" && (
                  <>
                    <polyline
                      className="arm"
                      points={`${active.start.x},${active.start.y} ${active.geom.c.x},${active.geom.c.y} ${active.end.x},${active.end.y}`}
                    />
                    <circle className={active.geom.reflected ? "control reflected" : "control"} cx={active.geom.c.x} cy={active.geom.c.y} r={handleR} />
                  </>
                )}
                {active.kind !== "M" && <circle className="anchor start" cx={active.start.x} cy={active.start.y} r={handleR} />}
                <circle className="anchor" cx={active.end.x} cy={active.end.y} r={handleR * 1.2} />
              </g>
            )}
          </svg>
          {box && (
            <p className="meta">
              Bounding box: x {fmt(box.minX)} to {fmt(box.maxX)}, y {fmt(box.minY)} to {fmt(box.maxY)} (
              {fmt(box.maxX - box.minX)} × {fmt(box.maxY - box.minY)})
            </p>
          )}
        </section>

        <section className="panel segments-panel" aria-labelledby="segments-title">
          <h2 id="segments-title">Segments</h2>
          <p className="hint" id="segments-hint">
            Arrow keys move between segments. Click a segment in the preview to jump to it.
          </p>
          <ol className="segments" ref={listRef} onKeyDown={onListKeyDown} aria-describedby="segments-hint">
            {segments.map((seg) => {
              const isActive = seg.index === active?.index;
              return (
                <li key={seg.index}>
                  <button
                    type="button"
                    aria-pressed={isActive}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => select(seg.index, false)}
                  >
                    <span className="letter">{seg.relative ? seg.kind.toLowerCase() : seg.kind}</span>
                    <span className="name">{commandName(seg.kind)}</span>
                    <span className="end">
                      → {fmt(seg.end.x)}, {fmt(seg.end.y)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      </div>

      {active && (
        <section className="panel details" aria-labelledby="details-title" aria-live="polite">
          <h2 id="details-title">
            Segment {active.index + 1}: {commandName(active.kind)}
          </h2>
          <div className="badges">
            <span className="badge">{active.relative ? "relative" : "absolute"}</span>
            {active.implicit && (
              <span className="badge">implicit {active.kind === "L" ? "lineto after moveto" : "repeat"}</span>
            )}
            {(active.geom.type === "cubic" || active.geom.type === "quad") && active.geom.reflected && (
              <span className="badge warn">first control point reflected from previous segment</span>
            )}
            {center?.scaled && <span className="badge warn">radii too small, scaled up to {fmt(center.rx)} × {fmt(center.ry)}</span>}
            {active.geom.type === "arc" && !center && <span className="badge warn">degenerate arc, drawn as a line or skipped</span>}
          </div>
          <p className="source">
            Source: <code>{d.slice(active.from, active.to).trim() || active.kind}</code>
          </p>
          <dl className="args">
            {argLabels(active).map((label, i) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{fmt(active.args[i])}</dd>
              </div>
            ))}
            <div>
              <dt>start</dt>
              <dd>
                {fmt(active.start.x)}, {fmt(active.start.y)}
              </dd>
            </div>
            <div>
              <dt>end</dt>
              <dd>
                {fmt(active.end.x)}, {fmt(active.end.y)}
              </dd>
            </div>
            <div>
              <dt>length</dt>
              <dd>≈ {fmt(segmentLength(active))}</dd>
            </div>
            <div>
              <dt>box</dt>
              <dd>
                {(() => {
                  const b = segmentBox(active);
                  return `${fmt(b.maxX - b.minX)} × ${fmt(b.maxY - b.minY)}`;
                })()}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <section className="panel outputs" aria-labelledby="outputs-title">
        <div className="row">
          <h2 id="outputs-title">Rewritten</h2>
          <label>
            Decimals{" "}
            <input
              type="number"
              min={0}
              max={6}
              value={precision}
              onChange={(e) => setPrecision(Math.max(0, Math.min(6, Number(e.target.value) || 0)))}
            />
          </label>
        </div>
        {(["absolute", "relative"] as const).map((mode) => (
          <div key={mode} className="output">
            <div className="row">
              <h3>{mode === "absolute" ? "All absolute" : "All relative"}</h3>
              <button type="button" className="chip" onClick={() => copy(mode, outputs[mode])}>
                Copy
              </button>
            </div>
            <code className="block">{outputs[mode]}</code>
            <p className="meta">{outputs[mode].length} characters (input: {d.length})</p>
          </div>
        ))}
        <p className="sr-only" role="status">
          {copied ? `Copied ${copied} path` : ""}
        </p>
      </section>
    </main>
  );
}
