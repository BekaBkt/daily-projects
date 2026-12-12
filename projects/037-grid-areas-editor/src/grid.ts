/** A cell holds an area name, or null for the "." null cell token. */
export type Cell = string | null;

export interface Grid {
  rows: number;
  cols: number;
  /** Row-major, length rows * cols. */
  cells: Cell[];
}

export interface Pos {
  row: number;
  col: number;
}

export interface Rect {
  top: number;
  left: number;
  bottom: number; // inclusive
  right: number; // inclusive
}

export interface Area {
  name: string;
  rect: Rect;
  cellCount: number;
  valid: boolean;
}

export const MIN_TRACKS = 1;
export const MAX_TRACKS = 12;

export function createGrid(rows: number, cols: number, fill: Cell = null): Grid {
  return { rows, cols, cells: Array.from({ length: rows * cols }, () => fill) };
}

export function cellAt(grid: Grid, { row, col }: Pos): Cell {
  return grid.cells[row * grid.cols + col] ?? null;
}

export function rectFrom(a: Pos, b: Pos): Rect {
  return {
    top: Math.min(a.row, b.row),
    left: Math.min(a.col, b.col),
    bottom: Math.max(a.row, b.row),
    right: Math.max(a.col, b.col),
  };
}

export function inRect(rect: Rect, { row, col }: Pos): boolean {
  return row >= rect.top && row <= rect.bottom && col >= rect.left && col <= rect.right;
}

/** Returns a new grid with every cell inside `rect` set to `value`. */
export function paint(grid: Grid, rect: Rect, value: Cell): Grid {
  const cells = grid.cells.slice();
  for (let row = rect.top; row <= rect.bottom; row++) {
    for (let col = rect.left; col <= rect.right; col++) {
      cells[row * grid.cols + col] = value;
    }
  }
  return { ...grid, cells };
}

/** Grows or shrinks the grid, keeping whatever still fits in the top-left. */
export function resize(grid: Grid, rows: number, cols: number): Grid {
  const next = createGrid(rows, cols);
  for (let row = 0; row < Math.min(rows, grid.rows); row++) {
    for (let col = 0; col < Math.min(cols, grid.cols); col++) {
      next.cells[row * cols + col] = cellAt(grid, { row, col });
    }
  }
  return next;
}

/**
 * Collects every named area with its bounding box. An area is valid when the
 * number of cells carrying its name equals the size of that box, i.e. the
 * cells form one filled rectangle. That single comparison catches L-shapes,
 * holes and disconnected pieces alike.
 */
export function findAreas(grid: Grid): Area[] {
  const byName = new Map<string, { rect: Rect; count: number }>();
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      const name = cellAt(grid, { row, col });
      if (name === null) continue;
      const seen = byName.get(name);
      if (!seen) {
        byName.set(name, { rect: { top: row, left: col, bottom: row, right: col }, count: 1 });
        continue;
      }
      seen.count++;
      seen.rect.top = Math.min(seen.rect.top, row);
      seen.rect.left = Math.min(seen.rect.left, col);
      seen.rect.bottom = Math.max(seen.rect.bottom, row);
      seen.rect.right = Math.max(seen.rect.right, col);
    }
  }
  return [...byName].map(([name, { rect, count }]) => {
    const boxSize = (rect.bottom - rect.top + 1) * (rect.right - rect.left + 1);
    return { name, rect, cellCount: count, valid: count === boxSize };
  });
}

/** CSS-wide keywords can't be used as a <custom-ident>. */
const RESERVED = new Set(["initial", "inherit", "unset", "default", "revert", "revert-layer", "span", "auto"]);
const IDENT = /^-?[_a-zA-Z][_a-zA-Z0-9-]*$/;

/** Returns an error message, or null when `name` is usable as a grid area name. */
export function checkAreaName(name: string): string | null {
  if (name === "") return "Type a name first.";
  if (!IDENT.test(name)) return "Use letters, digits, - and _, starting with a letter.";
  if (RESERVED.has(name.toLowerCase())) return `"${name}" is a reserved CSS keyword.`;
  return null;
}

/** Serializes to `grid-template-areas` strings, padding columns so they line up. */
export function toTemplateAreas(grid: Grid, indent = "  "): string {
  const widths = Array.from({ length: grid.cols }, (_, col) => {
    let width = 1;
    for (let row = 0; row < grid.rows; row++) {
      width = Math.max(width, (cellAt(grid, { row, col }) ?? ".").length);
    }
    return width;
  });
  const lines: string[] = [];
  for (let row = 0; row < grid.rows; row++) {
    const tokens = widths.map((width, col) => (cellAt(grid, { row, col }) ?? ".").padEnd(width));
    lines.push(`${indent}"${tokens.join(" ").trimEnd()}"`);
  }
  return lines.join("\n");
}

export type ParseResult = { ok: true; grid: Grid } | { ok: false; error: string };

/**
 * Parses the value of a `grid-template-areas` declaration. Follows the spec's
 * tokenizer: a run of "." characters is a single null cell, so `"a ... b"` has
 * three columns, and anything else that isn't whitespace or an ident char is a
 * trash token that makes the whole declaration invalid.
 */
export function parseTemplateAreas(input: string): ParseResult {
  const source = input
    .trim()
    .replace(/^grid-template-areas\s*:/i, "")
    .replace(/;\s*$/, "")
    .trim();
  const strings = [...source.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2] ?? "");
  const leftover = source.replace(/"[^"]*"|'[^']*'/g, "").trim();
  if (strings.length === 0) return { ok: false, error: "Expected one quoted string per row." };
  if (leftover !== "") return { ok: false, error: `Unexpected text outside quotes: ${leftover.slice(0, 20)}` };

  const rows: Cell[][] = [];
  for (const [index, text] of strings.entries()) {
    const row: Cell[] = [];
    for (const token of text.match(/\.+|[_a-zA-Z0-9-]+|\S/g) ?? []) {
      if (token.startsWith(".")) row.push(null);
      else if (IDENT.test(token) || /^[0-9-]/.test(token)) {
        // The spec accepts any run of ident code points; names starting with a
        // digit are legal tokens here even though they can't be referenced
        // from `grid-area` without escaping. We flag them for the user instead.
        const problem = checkAreaName(token);
        if (problem) return { ok: false, error: `Row ${index + 1}: "${token}" can't be used. ${problem}` };
        row.push(token);
      } else return { ok: false, error: `Row ${index + 1}: "${token}" is not allowed in an area string.` };
    }
    if (row.length === 0) return { ok: false, error: `Row ${index + 1} is empty.` };
    rows.push(row);
  }

  const cols = rows[0]!.length;
  const ragged = rows.findIndex((row) => row.length !== cols);
  if (ragged !== -1) {
    return { ok: false, error: `Row ${ragged + 1} has ${rows[ragged]!.length} columns, expected ${cols}.` };
  }
  if (rows.length > MAX_TRACKS || cols > MAX_TRACKS) {
    return { ok: false, error: `This editor supports up to ${MAX_TRACKS} rows and columns.` };
  }
  return { ok: true, grid: { rows: rows.length, cols, cells: rows.flat() } };
}

/** Stable hue per name so an area keeps its color while you edit. */
export function hueFor(name: string): number {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 360;
}
