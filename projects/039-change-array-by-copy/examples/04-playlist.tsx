// 04 · A playlist table where every state change is a copy.
//
// The manual order lives in state; sorting and grouping are derived on each
// render with toSorted and Map.groupBy, so turning a sort off brings back the
// order the user arranged. Reordering uses toSpliced through moveItem, so the
// stored array is never mutated and React always sees a new reference.
import { useEffect, useId, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { formatDuration, moveItem, playlist, sortTracks, type Sort, type SortKey, type Track } from "./_playlist";

const columns: { key: SortKey; label: string }[] = [
  { key: "title", label: "Title" },
  { key: "artist", label: "Artist" },
  { key: "seconds", label: "Length" },
];

type Direction = "up" | "down";

export function Playlist({ initial }: { initial: readonly Track[] }) {
  const id = useId();
  const [tracks, setTracks] = useState(initial);
  const [sort, setSort] = useState<Sort>(null);
  const [grouped, setGrouped] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [lastMoved, setLastMoved] = useState<string | null>(null);

  // A keyed row is moved with insertBefore, and a moved element loses focus in
  // most browsers. Remember which button was pressed and focus it again.
  const pendingFocus = useRef<string | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  useEffect(() => {
    if (!pendingFocus.current) return;
    tableRef.current?.querySelector<HTMLButtonElement>(`[data-focus-key="${pendingFocus.current}"]`)?.focus();
    pendingFocus.current = null;
  }, [tracks]);

  const view = sortTracks(tracks, sort);
  const groups: ReadonlyMap<string, readonly Track[]> = grouped
    ? Map.groupBy(view, (t) => t.genre)
    : new Map([["All tracks", view]]);
  const total = tracks.reduce((sum, t) => sum + t.seconds, 0);
  const canReorder = sort === null;

  function toggleSort(key: SortKey) {
    // ascending → descending → off (back to the manual order)
    const next: Sort =
      sort?.key !== key ? { key, direction: "ascending" } : sort.direction === "ascending" ? { key, direction: "descending" } : null;
    setSort(next);
    const label = columns.find((c) => c.key === key)?.label;
    setAnnouncement(next ? `Sorted by ${label}, ${next.direction}.` : "Sort cleared, showing playlist order.");
  }

  function move(track: Track, group: readonly Track[], direction: Direction) {
    const position = group.indexOf(track);
    // Swap with the neighbour in the *visible* group, so moving inside the
    // "Rock" section skips over Pop tracks that sit between them in the list.
    const neighbour = group[direction === "up" ? position - 1 : position + 1];
    if (!canReorder || !neighbour) return;
    const next = moveItem(tracks, tracks.indexOf(track), tracks.indexOf(neighbour));
    pendingFocus.current = `${track.id}-${direction}`;
    setTracks(next);
    setLastMoved(track.id);
    setAnnouncement(`${track.title} moved ${direction}, now ${group.indexOf(neighbour) + 1} of ${group.length}.`);
  }

  return (
    <section className="playlist" aria-labelledby={`${id}-title`}>
      <header className="playlist__header">
        <h2 id={`${id}-title`}>Road trip</h2>
        <label className="playlist__toggle">
          <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.currentTarget.checked)} /> Group by genre
        </label>
      </header>
      <p id={`${id}-hint`} className="playlist__hint">
        {canReorder ? "Use the arrow buttons to reorder." : "Clear the sort to reorder tracks."}
      </p>

      <table ref={tableRef} aria-describedby={`${id}-hint`}>
        <caption className="visually-hidden">
          {tracks.length} tracks, {formatDuration(total)} total
        </caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                aria-sort={sort?.key === col.key ? sort.direction : undefined}
                className={col.key === "seconds" ? "num" : undefined}
              >
                <button type="button" className="sort-button" onClick={() => toggleSort(col.key)}>
                  {col.label}
                  <span aria-hidden="true" className="sort-icon">
                    {sort?.key === col.key ? (sort.direction === "ascending" ? "▲" : "▼") : "↕"}
                  </span>
                </button>
              </th>
            ))}
            <th scope="col">
              <span className="visually-hidden">Reorder</span>
            </th>
          </tr>
        </thead>
        {[...groups].map(([name, group]) => (
          <tbody key={name}>
            {grouped && (
              <tr className="group-row">
                <th scope="rowgroup" colSpan={4}>
                  {name} <span className="muted">· {group.length}</span>
                </th>
              </tr>
            )}
            {group.map((track, i) => (
              <tr key={track.id} data-moved={track.id === lastMoved || undefined}>
                <th scope="row">{track.title}</th>
                <td>{track.artist}</td>
                <td className="num">{formatDuration(track.seconds)}</td>
                <td className="actions">
                  {(["up", "down"] as const).map((direction) => {
                    const atEdge = direction === "up" ? i === 0 : i === group.length - 1;
                    // aria-disabled keeps the button focusable: after moving a
                    // track to the top, focus stays on "up" instead of
                    // dropping to <body>.
                    return (
                      <button
                        key={direction}
                        type="button"
                        className="move-button"
                        data-focus-key={`${track.id}-${direction}`}
                        aria-label={`Move ${track.title} ${direction}`}
                        aria-disabled={!canReorder || atEdge}
                        onClick={() => move(track, group, direction)}
                      >
                        <span aria-hidden="true">{direction === "up" ? "↑" : "↓"}</span>
                      </button>
                    );
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>

      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </section>
  );
}

// Focus rings on every control, a short highlight on the row that just moved,
// and no highlight animation under reduced motion (the row is still tinted).
export const css = `
.playlist :is(button, input):focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
.playlist table { border-collapse: collapse; width: 100%; }
.playlist :is(th, td) { padding: 0.4rem 0.6rem; text-align: start; }
.playlist .num { text-align: end; font-variant-numeric: tabular-nums; }
.sort-button { all: unset; cursor: pointer; display: inline-flex; gap: 0.35em; font-weight: 600; }
.sort-icon { opacity: 0.6; }
.move-button { min-width: 2rem; min-height: 2rem; }
.move-button[aria-disabled="true"] { opacity: 0.4; cursor: not-allowed; }
.group-row th { background: #f1f5f9; font-weight: 600; }
.muted { color: #64748b; font-weight: 400; }
tr[data-moved] { background: #fef9c3; animation: moved-fade 1.2s ease-out forwards; }
@keyframes moved-fade { to { background: transparent; } }
@media (prefers-reduced-motion: reduce) { tr[data-moved] { animation: none; } }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

// In Node the server render shows the initial table: no sort, so aria-sort is
// absent and every header is a plain button; the first "up" and last "down"
// are aria-disabled.
const html = renderToStaticMarkup(<Playlist initial={playlist} />);
const lines = html.replaceAll("><", ">\n<").split("\n");
const firstRow = lines.findIndex((line) => line.startsWith('<th scope="row">'));
console.log([...lines.slice(0, 3), "…", ...lines.slice(firstRow, firstRow + 5)].join("\n"));
console.log(html.match(/aria-disabled="true"/g)?.length, "disabled move buttons");
// → <section class="playlist" aria-labelledby="_R_0_-title">
//   <header class="playlist__header">
//   <h2 id="_R_0_-title">Road trip</h2>
//   …
//   <th scope="row">Night Drive</th>
//   <td>Neon Saksaul</td>
//   <td class="num">3:34</td>
//   <td class="actions">
//   <button type="button" class="move-button" data-focus-key="t1-up" aria-label="Move Night Drive up" aria-disabled="true">
//   2 disabled move buttons
