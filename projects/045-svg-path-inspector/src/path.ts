// SVG path data parser and serializer, following the grammar in
// SVG 2 §9.3.9 (path data BNF). No dependencies.

export type Point = { x: number; y: number };

export type Kind = "M" | "L" | "H" | "V" | "C" | "S" | "Q" | "T" | "A" | "Z";

export type Geometry =
  | { type: "move" }
  | { type: "line" }
  | { type: "close" }
  | { type: "quad"; c: Point; reflected: boolean }
  | { type: "cubic"; c1: Point; c2: Point; reflected: boolean }
  | {
      type: "arc";
      rx: number;
      ry: number;
      rotation: number;
      largeArc: boolean;
      sweep: boolean;
    };

export interface Segment {
  index: number;
  /** Uppercase command this segment belongs to. */
  kind: Kind;
  /** Lowercase letter in the source. */
  relative: boolean;
  /** Coordinates after the first pair of an M, or a repeated group without a letter. */
  implicit: boolean;
  /** Numbers exactly as written (relative ones stay relative). */
  args: number[];
  start: Point;
  end: Point;
  geom: Geometry;
  /** Character range in the source string. */
  from: number;
  to: number;
}

export class PathSyntaxError extends Error {
  constructor(
    message: string,
    readonly position: number,
  ) {
    super(message);
    this.name = "PathSyntaxError";
  }
}

const ARG_COUNT: Record<Kind, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

const NAMES: Record<Kind, string> = {
  M: "moveto",
  L: "lineto",
  H: "horizontal lineto",
  V: "vertical lineto",
  C: "cubic Bézier",
  S: "smooth cubic Bézier",
  Q: "quadratic Bézier",
  T: "smooth quadratic Bézier",
  A: "elliptical arc",
  Z: "closepath",
};

export const commandName = (kind: Kind) => NAMES[kind];

const isCommand = (ch: string): boolean => /^[MLHVCSQTAZ]$/i.test(ch);
const isWsp = (ch: string): boolean => ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";

// sign? ( digits ('.' digits?)? | '.' digits ) exponent?
// Anchored with the sticky flag so "1.5.5" reads as 1.5 then .5, and "10-2" as 10 then -2.
const NUMBER = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y;

class Scanner {
  pos = 0;
  constructor(readonly src: string) {}

  skipSeparators(allowComma: boolean): void {
    let sawComma = false;
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (isWsp(ch)) {
        this.pos++;
      } else if (ch === "," && allowComma && !sawComma) {
        sawComma = true;
        this.pos++;
      } else {
        break;
      }
    }
  }

  peek(): string | undefined {
    return this.src[this.pos];
  }

  atNumberStart(): boolean {
    const ch = this.peek();
    return ch !== undefined && /[0-9.+-]/.test(ch);
  }

  readNumber(): number {
    NUMBER.lastIndex = this.pos;
    const match = NUMBER.exec(this.src);
    if (!match) {
      throw new PathSyntaxError(`Expected a number at ${this.pos}, found "${this.peek() ?? "end"}".`, this.pos);
    }
    this.pos += match[0].length;
    return Number(match[0]);
  }

  // Arc flags are a single "0" or "1" and need no separator: "a5 5 0 11 10 10" is valid.
  readFlag(): number {
    const ch = this.peek();
    if (ch !== "0" && ch !== "1") {
      throw new PathSyntaxError(`Expected an arc flag (0 or 1) at ${this.pos}, found "${ch ?? "end"}".`, this.pos);
    }
    this.pos++;
    return ch === "1" ? 1 : 0;
  }
}

function readArgs(scanner: Scanner, kind: Kind, letterPos: number): number[] {
  const count = ARG_COUNT[kind];
  const args: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i > 0) scanner.skipSeparators(true);
    const isFlag = kind === "A" && (i === 3 || i === 4);
    if (!isFlag && !scanner.atNumberStart()) {
      throw new PathSyntaxError(
        `${kind} at ${letterPos} needs ${count} numbers, found ${i}.`,
        scanner.pos,
      );
    }
    args.push(isFlag ? scanner.readFlag() : scanner.readNumber());
  }
  if (kind === "A" && (args[0] < 0 || args[1] < 0)) {
    // Negative radii are allowed by the error-handling rules: their absolute value is used.
    args[0] = Math.abs(args[0]);
    args[1] = Math.abs(args[1]);
  }
  return args;
}

export function parsePath(src: string): Segment[] {
  const scanner = new Scanner(src);
  const segments: Segment[] = [];

  let current: Point = { x: 0, y: 0 };
  let subpathStart: Point = { x: 0, y: 0 };
  // Last control point for S/T reflection, only kept when the previous segment allows it.
  let lastCubicControl: Point | null = null;
  let lastQuadControl: Point | null = null;

  scanner.skipSeparators(false);
  if (scanner.pos >= src.length) return segments;

  const first = scanner.peek()!;
  if (first !== "M" && first !== "m") {
    throw new PathSyntaxError(`Path data must start with M or m, found "${first}".`, scanner.pos);
  }

  while (scanner.pos < src.length) {
    const letterPos = scanner.pos;
    const letter = scanner.peek()!;
    if (!isCommand(letter)) {
      throw new PathSyntaxError(`Unexpected "${letter}" at ${letterPos}.`, letterPos);
    }
    scanner.pos++;
    const relative = letter === letter.toLowerCase();
    let kind = letter.toUpperCase() as Kind;
    let implicit = false;
    let groupStart = letterPos;

    do {
      scanner.skipSeparators(false);
      const args = kind === "Z" ? [] : readArgs(scanner, kind, letterPos);
      const start = current;
      const base = relative ? current : { x: 0, y: 0 };
      const abs = (x: number, y: number): Point => ({ x: base.x + x, y: base.y + y });

      let end: Point;
      let geom: Geometry;
      let nextCubic: Point | null = null;
      let nextQuad: Point | null = null;

      switch (kind) {
        case "M":
          end = abs(args[0], args[1]);
          subpathStart = end;
          geom = { type: "move" };
          break;
        case "L":
          end = abs(args[0], args[1]);
          geom = { type: "line" };
          break;
        case "H":
          end = { x: (relative ? current.x : 0) + args[0], y: current.y };
          geom = { type: "line" };
          break;
        case "V":
          end = { x: current.x, y: (relative ? current.y : 0) + args[0] };
          geom = { type: "line" };
          break;
        case "C": {
          const c1 = abs(args[0], args[1]);
          const c2 = abs(args[2], args[3]);
          end = abs(args[4], args[5]);
          geom = { type: "cubic", c1, c2, reflected: false };
          nextCubic = c2;
          break;
        }
        case "S": {
          // Reflect the previous C/S second control point, or use the current point.
          const c1: Point = lastCubicControl
            ? { x: 2 * current.x - lastCubicControl.x, y: 2 * current.y - lastCubicControl.y }
            : current;
          const c2 = abs(args[0], args[1]);
          end = abs(args[2], args[3]);
          geom = { type: "cubic", c1, c2, reflected: true };
          nextCubic = c2;
          break;
        }
        case "Q": {
          const c = abs(args[0], args[1]);
          end = abs(args[2], args[3]);
          geom = { type: "quad", c, reflected: false };
          nextQuad = c;
          break;
        }
        case "T": {
          const c: Point = lastQuadControl
            ? { x: 2 * current.x - lastQuadControl.x, y: 2 * current.y - lastQuadControl.y }
            : current;
          end = abs(args[0], args[1]);
          geom = { type: "quad", c, reflected: true };
          nextQuad = c;
          break;
        }
        case "A":
          end = abs(args[5], args[6]);
          geom = {
            type: "arc",
            rx: args[0],
            ry: args[1],
            rotation: args[2],
            largeArc: args[3] === 1,
            sweep: args[4] === 1,
          };
          break;
        case "Z":
          end = subpathStart;
          geom = { type: "close" };
          break;
      }

      segments.push({
        index: segments.length,
        kind,
        relative,
        implicit,
        args,
        start,
        end,
        geom,
        from: groupStart,
        to: scanner.pos,
      });

      current = end;
      lastCubicControl = nextCubic;
      lastQuadControl = nextQuad;

      // Extra coordinate pairs after a moveto are implicit linetos.
      if (kind === "M") kind = "L";
      implicit = true;
      scanner.skipSeparators(true);
      groupStart = scanner.pos;
    } while (kind !== "Z" && scanner.atNumberStart());

    if (kind === "Z" && scanner.atNumberStart()) {
      throw new PathSyntaxError(`Z takes no numbers, found one at ${scanner.pos}.`, scanner.pos);
    }
  }

  return segments;
}

/* ---------- serialization ---------- */

export function formatNumber(n: number, precision: number): string {
  const factor = 10 ** precision;
  const rounded = Math.round(n * factor) / factor;
  if (Object.is(rounded, -0) || rounded === 0) return "0";
  return String(rounded);
}

function joinNumbers(nums: number[], precision: number): string {
  return nums.map((n) => formatNumber(n, precision)).join(" ");
}

function absoluteArgs(seg: Segment): number[] {
  const { geom, end } = seg;
  switch (seg.kind) {
    case "M":
    case "L":
    case "T":
      return [end.x, end.y];
    case "H":
      return [end.x];
    case "V":
      return [end.y];
    case "C":
      if (geom.type !== "cubic") break;
      return [geom.c1.x, geom.c1.y, geom.c2.x, geom.c2.y, end.x, end.y];
    case "S":
      if (geom.type !== "cubic") break;
      return [geom.c2.x, geom.c2.y, end.x, end.y];
    case "Q":
      if (geom.type !== "quad") break;
      return [geom.c.x, geom.c.y, end.x, end.y];
    case "A":
      if (geom.type !== "arc") break;
      return [geom.rx, geom.ry, geom.rotation, Number(geom.largeArc), Number(geom.sweep), end.x, end.y];
    case "Z":
      return [];
  }
  throw new Error(`Inconsistent segment ${seg.index}`);
}

function relativeArgs(seg: Segment): number[] {
  const { start } = seg;
  const absArgs = absoluteArgs(seg);
  switch (seg.kind) {
    case "H":
      return [absArgs[0] - start.x];
    case "V":
      return [absArgs[0] - start.y];
    case "A":
      return [...absArgs.slice(0, 5), absArgs[5] - start.x, absArgs[6] - start.y];
    default:
      return absArgs.map((v, i) => v - (i % 2 === 0 ? start.x : start.y));
  }
}

/**
 * Writes the path back out with every command absolute or every command relative.
 * Implicit linetos after M become explicit L/l so each segment reads on its own.
 */
export function serialize(segments: Segment[], mode: "absolute" | "relative", precision: number): string {
  return segments
    .map((seg) => {
      const letter = mode === "absolute" ? seg.kind : seg.kind.toLowerCase();
      const args = mode === "absolute" ? absoluteArgs(seg) : relativeArgs(seg);
      return args.length ? `${letter}${joinNumbers(args, precision)}` : letter;
    })
    .join(" ");
}
