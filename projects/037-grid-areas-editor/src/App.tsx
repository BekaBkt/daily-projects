import { useId, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { GridEditor, type Selection } from "./GridEditor";
import {
  MAX_TRACKS,
  MIN_TRACKS,
  checkAreaName,
  findAreas,
  hueFor,
  paint,
  parseTemplateAreas,
  rectFrom,
  resize,
  toTemplateAreas,
  type Grid,
} from "./grid";

const START: Grid = {
  rows: 3,
  cols: 3,
  cells: ["header", "header", "header", "nav", "main", "aside", "footer", "footer", "footer"],
};
const START_COLS = ["12rem", "1fr", "10rem"];
const START_ROWS = ["auto", "1fr", "auto"];

const origin = { row: 0, col: 0 };

/** Resizes a track-size list, filling new tracks with a sensible default. */
function fitTracks(sizes: string[], count: number, fill: string): string[] {
  return Array.from({ length: count }, (_, i) => sizes[i] ?? fill);
}

/** One track size, e.g. `1fr` or `minmax(10rem, 1fr)`, but not `1fr 1fr`. */
function isValidTrack(value: string): boolean {
  let topLevel = value.trim();
  // Collapse parenthesized groups from the inside out so `minmax(calc(1rem + 2px), 1fr)` counts as one token.
  for (let prev = ""; prev !== topLevel; ) {
    prev = topLevel;
    topLevel = topLevel.replace(/\([^()]*\)/g, "_");
  }
  return value.trim() !== "" && !/\s/.test(topLevel) && CSS.supports("grid-template-columns", value);
}

export function App() {
  const [grid, setGrid] = useState<Grid>(START);
  const [colSizes, setColSizes] = useState(START_COLS);
  const [rowSizes, setRowSizes] = useState(START_ROWS);
  const [gap, setGap] = useState("0.5rem");
  const [selection, setSelection] = useState<Selection>({ anchor: origin, focus: origin });
  const [name, setName] = useState("main");
  const [nameError, setNameError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const ids = { help: useId(), name: useId(), nameError: useId(), importError: useId() };

  const areas = useMemo(() => findAreas(grid), [grid]);
  const invalid = useMemo(() => areas.filter((area) => !area.valid), [areas]);
  const invalidNames = useMemo(() => new Set(invalid.map((area) => area.name)), [invalid]);
  const tracksOk = [...colSizes, ...rowSizes].every(isValidTrack);

  const css = [
    ".layout {",
    "  display: grid;",
    `  grid-template-columns: ${colSizes.join(" ")};`,
    `  grid-template-rows: ${rowSizes.join(" ")};`,
    "  grid-template-areas:",
    `${toTemplateAreas(grid, "    ")};`,
    `  gap: ${gap};`,
    "}",
    ...areas.map((area) => `.layout > .${area.name} { grid-area: ${area.name}; }`),
  ].join("\n");

  const selectedRect = rectFrom(selection.anchor, selection.focus);
  const selectedCount =
    (selectedRect.bottom - selectedRect.top + 1) * (selectedRect.right - selectedRect.left + 1);

  function assign() {
    const trimmed = name.trim();
    const problem = checkAreaName(trimmed);
    setNameError(problem);
    if (problem) {
      setStatus(problem);
      return;
    }
    setGrid((g) => paint(g, selectedRect, trimmed));
    setStatus(`Assigned "${trimmed}" to ${selectedCount} cell${selectedCount === 1 ? "" : "s"}.`);
  }

  function clear() {
    setGrid((g) => paint(g, selectedRect, null));
    setStatus(`Cleared ${selectedCount} cell${selectedCount === 1 ? "" : "s"}.`);
  }

  function setSize(rows: number, cols: number) {
    rows = Math.min(Math.max(rows, MIN_TRACKS), MAX_TRACKS);
    cols = Math.min(Math.max(cols, MIN_TRACKS), MAX_TRACKS);
    setGrid((g) => resize(g, rows, cols));
    setColSizes((s) => fitTracks(s, cols, "1fr"));
    setRowSizes((s) => fitTracks(s, rows, "auto"));
    setSelection({ anchor: origin, focus: origin });
  }

  function handleImport(event: FormEvent) {
    event.preventDefault();
    const result = parseTemplateAreas(importText);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    setImportError(null);
    setGrid(result.grid);
    setColSizes((s) => fitTracks(s, result.grid.cols, "1fr"));
    setRowSizes((s) => fitTracks(s, result.grid.rows, "auto"));
    setSelection({ anchor: origin, focus: origin });
    setStatus(`Imported a ${result.grid.rows} × ${result.grid.cols} layout.`);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(css);
      setStatus("CSS copied to the clipboard.");
    } catch {
      setStatus("Copy failed. Select the code and copy it manually.");
    }
  }

  return (
    <main className="app">
      <header>
        <h1>Grid Areas Editor</h1>
        <p className="lede">
          Paint named regions onto a grid and get <code>grid-template-areas</code> you can paste. Areas that
          aren't rectangles are flagged, because one bad area invalidates the whole declaration.
        </p>
      </header>

      <section className="panel" aria-labelledby="edit-heading">
        <h2 id="edit-heading">Paint</h2>

        <div className="toolbar">
          <label>
            Rows
            <input
              type="number"
              min={MIN_TRACKS}
              max={MAX_TRACKS}
              value={grid.rows}
              onChange={(e) => setSize(e.target.valueAsNumber || MIN_TRACKS, grid.cols)}
            />
          </label>
          <label>
            Columns
            <input
              type="number"
              min={MIN_TRACKS}
              max={MAX_TRACKS}
              value={grid.cols}
              onChange={(e) => setSize(grid.rows, e.target.valueAsNumber || MIN_TRACKS)}
            />
          </label>
          <form
            className="assign"
            onSubmit={(e) => {
              e.preventDefault();
              assign();
            }}
          >
            <label htmlFor={ids.name}>Area name</label>
            <input
              id={ids.name}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(null);
              }}
              aria-invalid={nameError !== null}
              aria-describedby={nameError ? ids.nameError : undefined}
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit">Assign to {selectedCount} cell{selectedCount === 1 ? "" : "s"}</button>
            <button type="button" className="secondary" onClick={clear}>
              Clear
            </button>
          </form>
        </div>
        {nameError && (
          <p id={ids.nameError} className="error">
            {nameError}
          </p>
        )}

        {areas.length > 0 && (
          <div className="chips" role="group" aria-label="Existing areas">
            {areas.map((area) => (
              <button
                key={area.name}
                type="button"
                className="chip"
                style={{ "--hue": hueFor(area.name) } as CSSProperties}
                aria-pressed={area.name === name.trim()}
                onClick={() => {
                  setName(area.name);
                  setNameError(null);
                }}
              >
                {area.name}
              </button>
            ))}
          </div>
        )}

        <GridEditor
          grid={grid}
          selection={selection}
          onSelectionChange={setSelection}
          onAssign={assign}
          onClear={clear}
          invalidNames={invalidNames}
          describedBy={ids.help}
        />
        <p id={ids.help} className="hint">
          Drag or use arrow keys to move, <kbd>Shift</kbd> + arrows to extend, <kbd>Enter</kbd> to assign the
          name, <kbd>Delete</kbd> to clear, <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>A</kbd> to select all.
        </p>

        {invalid.length > 0 && (
          <ul className="issues">
            {invalid.map((area) => (
              <li key={area.name}>
                <strong>{area.name}</strong> covers {area.cellCount} cells but its bounding box (rows{" "}
                {area.rect.top + 1}–{area.rect.bottom + 1}, columns {area.rect.left + 1}–{area.rect.right + 1}) has{" "}
                {(area.rect.bottom - area.rect.top + 1) * (area.rect.right - area.rect.left + 1)}. Areas must be
                single filled rectangles.
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="tracks-heading">
        <h2 id="tracks-heading">Tracks</h2>
        <fieldset>
          <legend>Column sizes</legend>
          {colSizes.map((size, i) => (
            <label key={i} className="track">
              <span className="visually-hidden">Column {i + 1}</span>
              <input
                value={size}
                aria-invalid={!isValidTrack(size)}
                onChange={(e) => setColSizes((s) => s.map((v, j) => (j === i ? e.target.value : v)))}
                spellCheck={false}
              />
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Row sizes</legend>
          {rowSizes.map((size, i) => (
            <label key={i} className="track">
              <span className="visually-hidden">Row {i + 1}</span>
              <input
                value={size}
                aria-invalid={!isValidTrack(size)}
                onChange={(e) => setRowSizes((s) => s.map((v, j) => (j === i ? e.target.value : v)))}
                spellCheck={false}
              />
            </label>
          ))}
        </fieldset>
        <label className="gap">
          Gap
          <input value={gap} onChange={(e) => setGap(e.target.value)} spellCheck={false} />
        </label>
      </section>

      <section className="panel" aria-labelledby="preview-heading">
        <h2 id="preview-heading">Preview</h2>
        {invalid.length > 0 || !tracksOk ? (
          <p className="error">
            The browser would drop this declaration, so there's nothing to preview. Fix the flagged{" "}
            {invalid.length > 0 ? "areas" : "track sizes"} first.
          </p>
        ) : (
          <div
            className="preview"
            style={{
              gridTemplateColumns: colSizes.join(" "),
              gridTemplateRows: rowSizes.join(" "),
              gridTemplateAreas: toTemplateAreas(grid, "").replace(/\n/g, " "),
              gap: CSS.supports("gap", gap) ? gap : undefined,
            }}
          >
            {areas.map((area) => (
              <div
                key={area.name}
                className="preview-area"
                style={{ gridArea: area.name, "--hue": hueFor(area.name) } as CSSProperties}
              >
                {area.name}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="css-heading">
        <div className="panel-head">
          <h2 id="css-heading">CSS</h2>
          <button type="button" onClick={copy}>
            Copy
          </button>
        </div>
        <pre tabIndex={0} aria-label="Generated CSS">
          <code>{css}</code>
        </pre>
      </section>

      <section className="panel" aria-labelledby="import-heading">
        <h2 id="import-heading">Import</h2>
        <form onSubmit={handleImport} className="import">
          <label htmlFor="import-text">Paste a grid-template-areas value</label>
          <textarea
            id="import-text"
            rows={4}
            value={importText}
            placeholder={'"logo  search search"\n"side  main   main"'}
            onChange={(e) => setImportText(e.target.value)}
            aria-invalid={importError !== null}
            aria-describedby={importError ? ids.importError : undefined}
            spellCheck={false}
          />
          <button type="submit">Load into editor</button>
        </form>
        {importError && (
          <p id={ids.importError} className="error">
            {importError}
          </p>
        )}
      </section>

      <p role="status" className="visually-hidden">
        {status}
      </p>
    </main>
  );
}
