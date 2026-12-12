import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { cellAt, hueFor, inRect, rectFrom, type Grid, type Pos } from "./grid";

export interface Selection {
  anchor: Pos;
  focus: Pos;
}

interface Props {
  grid: Grid;
  selection: Selection;
  onSelectionChange: (selection: Selection) => void;
  onAssign: () => void;
  onClear: () => void;
  invalidNames: ReadonlySet<string>;
  describedBy?: string;
}

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

export function GridEditor({ grid, selection, onSelectionChange, onAssign, onClear, invalidNames, describedBy }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const rect = rectFrom(selection.anchor, selection.focus);

  // Roving tabindex: follow the focus cell, but only steal DOM focus if it's
  // already inside the grid (so selecting from a toolbar button doesn't jump).
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !root.contains(document.activeElement)) return;
    const { row, col } = selection.focus;
    root.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)?.focus();
  }, [selection.focus]);

  function moveTo(target: Pos, extend: boolean) {
    const focus = { row: clamp(target.row, grid.rows - 1), col: clamp(target.col, grid.cols - 1) };
    onSelectionChange({ anchor: extend ? selection.anchor : focus, focus });
  }

  function handleKeyDown(event: KeyboardEvent) {
    const { row, col } = selection.focus;
    const extend = event.shiftKey;
    const mod = event.ctrlKey || event.metaKey;
    switch (event.key) {
      case "ArrowUp":
        moveTo({ row: row - 1, col }, extend);
        break;
      case "ArrowDown":
        moveTo({ row: row + 1, col }, extend);
        break;
      case "ArrowLeft":
        moveTo({ row, col: col - 1 }, extend);
        break;
      case "ArrowRight":
        moveTo({ row, col: col + 1 }, extend);
        break;
      case "Home":
        moveTo({ row: mod ? 0 : row, col: 0 }, extend);
        break;
      case "End":
        moveTo({ row: mod ? grid.rows - 1 : row, col: grid.cols - 1 }, extend);
        break;
      case "a":
      case "A":
        if (!mod) return;
        onSelectionChange({ anchor: { row: 0, col: 0 }, focus: { row: grid.rows - 1, col: grid.cols - 1 } });
        break;
      case "Enter":
        onAssign();
        break;
      case "Delete":
      case "Backspace":
        onClear();
        break;
      case "Escape":
        if (selection.anchor.row === row && selection.anchor.col === col) return;
        onSelectionChange({ anchor: selection.focus, focus: selection.focus });
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  function posFromPoint(x: number, y: number): Pos | null {
    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-row]");
    if (!cell || !rootRef.current?.contains(cell)) return null;
    return { row: Number(cell.dataset.row), col: Number(cell.dataset.col) };
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    const pos = posFromPoint(event.clientX, event.clientY);
    if (!pos) return;
    dragging.current = true;
    // Touch pointers are implicitly captured by the first target; release so
    // elementFromPoint keeps tracking the finger across cells.
    (event.target as Element).releasePointerCapture?.(event.pointerId);
    onSelectionChange({ anchor: event.shiftKey ? selection.anchor : pos, focus: pos });
  }

  function handlePointerMove(event: PointerEvent) {
    if (!dragging.current) return;
    const pos = posFromPoint(event.clientX, event.clientY);
    if (!pos || (pos.row === selection.focus.row && pos.col === selection.focus.col)) return;
    onSelectionChange({ anchor: selection.anchor, focus: pos });
  }

  useEffect(() => {
    const stop = () => (dragging.current = false);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      role="grid"
      aria-label="Layout cells"
      aria-multiselectable="true"
      aria-describedby={describedBy}
      className="editor"
      style={{ gridTemplateColumns: `repeat(${grid.cols}, minmax(3rem, 1fr))` }}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
    >
      {Array.from({ length: grid.rows }, (_, row) => (
        <div role="row" key={row} className="editor-row">
          {Array.from({ length: grid.cols }, (_, col) => {
            const name = cellAt(grid, { row, col });
            const selected = inRect(rect, { row, col });
            const isFocus = row === selection.focus.row && col === selection.focus.col;
            return (
              <div
                key={col}
                role="gridcell"
                data-row={row}
                data-col={col}
                tabIndex={isFocus ? 0 : -1}
                aria-selected={selected}
                aria-label={`Row ${row + 1}, column ${col + 1}: ${name ?? "empty"}`}
                className="cell"
                data-invalid={name !== null && invalidNames.has(name) ? "" : undefined}
                style={name ? { "--hue": hueFor(name) } as CSSProperties : undefined}
              >
                {name ?? "."}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
