/**
 * A small CSS selector parser that computes specificity the way
 * Selectors Level 4 defines it, including the selector-taking
 * pseudo-classes (:is, :not, :has, :where, :nth-child(… of S)).
 */

export type Specificity = readonly [ids: number, classes: number, types: number];

export const ZERO: Specificity = [0, 0, 0];
const ID: Specificity = [1, 0, 0];
const CLASS: Specificity = [0, 1, 0];
const TYPE: Specificity = [0, 0, 1];

export function add(x: Specificity, y: Specificity): Specificity {
  return [x[0] + y[0], x[1] + y[1], x[2] + y[2]];
}

/** Positive when `x` is more specific than `y`, 0 when equal. */
export function compare(x: Specificity, y: Specificity): number {
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** Index of the first column that differs, or -1 when the two are equal. */
export function decidingColumn(x: Specificity, y: Specificity): 0 | 1 | 2 | -1 {
  if (x[0] !== y[0]) return 0;
  if (x[1] !== y[1]) return 1;
  if (x[2] !== y[2]) return 2;
  return -1;
}

export function formatSpecificity(s: Specificity): string {
  return `(${s[0]}, ${s[1]}, ${s[2]})`;
}

export type PartKind =
  | "id"
  | "class"
  | "attribute"
  | "pseudo-class"
  | "type"
  | "pseudo-element"
  | "universal"
  | "logical";

export interface Part {
  kind: PartKind;
  /** Source text of the part, e.g. `#nav` or `:is(.a, #b)`. */
  text: string;
  start: number;
  end: number;
  spec: Specificity;
  note?: string;
  /** Arguments of :is()/:not()/:has()/:where()/:nth-child(of S). */
  args?: ComplexSelector[];
  /** Index into `args` of the argument that set the specificity. */
  used?: number;
}

export interface ComplexSelector {
  text: string;
  start: number;
  end: number;
  spec: Specificity;
  parts: Part[];
}

export class SelectorError extends Error {
  constructor(
    message: string,
    readonly index: number,
  ) {
    super(message);
    this.name = "SelectorError";
  }
}

interface ListOptions {
  /** The list is the argument of a functional pseudo and ends at `)`. */
  closing: boolean;
  /** Arguments of :has() may start with a combinator. */
  relative: boolean;
  noPseudoElements: boolean;
}

/** Pseudo-elements that CSS 2 allowed with a single colon. */
const LEGACY_PSEUDO_ELEMENTS = new Set(["before", "after", "first-line", "first-letter"]);
const MOST_SPECIFIC_ARGUMENT = new Set(["is", "not", "has", "matches"]);
const NTH_OF_SELECTOR = new Set(["nth-child", "nth-last-child"]);
const NTH_ONLY = new Set(["nth-of-type", "nth-last-of-type", "nth-col", "nth-last-col"]);
const COMPOUND_ARGUMENT = new Set(["host", "host-context", "slotted"]);

const AN_PLUS_B = /\s*(?:even|odd|[+-]?\d*n(?:\s*[+-]\s*\d+)?|[+-]?\d+)\s*/iy;

const isWhitespace = (c: string) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";
const isCombinator = (c: string) => c === ">" || c === "+" || c === "~";
const isHex = (c: string) => /^[0-9a-fA-F]$/.test(c);
const isNameStart = (c: string) => /^[A-Za-z_]$/.test(c) || (c !== "" && c.charCodeAt(0) >= 0x80);
const isNameChar = (c: string) => isNameStart(c) || /^[0-9-]$/.test(c);

function mostSpecific(list: ComplexSelector[]): number {
  let best = 0;
  for (let i = 1; i < list.length; i++) {
    if (compare(list[i].spec, list[best].spec) > 0) best = i;
  }
  return best;
}

class Parser {
  i = 0;

  constructor(readonly src: string) {}

  peek(offset = 0): string {
    return this.src[this.i + offset] ?? "";
  }

  eof(): boolean {
    return this.i >= this.src.length;
  }

  fail(message: string, at = this.i): never {
    throw new SelectorError(message, at);
  }

  describeNext(): string {
    return this.eof() ? "the end" : `"${this.peek()}"`;
  }

  skipWhitespace(): boolean {
    const start = this.i;
    while (isWhitespace(this.peek())) this.i++;
    return this.i > start;
  }

  expectClose(open: number): void {
    this.skipWhitespace();
    if (this.peek() !== ")") {
      this.fail(this.eof() ? "Missing ) to close the ( opened here" : `Expected ), found ${this.describeNext()}`, this.eof() ? open : this.i);
    }
    this.i++;
  }

  // --- identifiers and strings ---------------------------------------------

  isIdentStart(at = this.i): boolean {
    const c = this.src[at] ?? "";
    if (isNameStart(c)) return true;
    if (c === "\\") return this.isValidEscape(at);
    if (c === "-") {
      const next = this.src[at + 1] ?? "";
      return isNameStart(next) || next === "-" || (next === "\\" && this.isValidEscape(at + 1));
    }
    return false;
  }

  isValidEscape(at: number): boolean {
    const next = this.src[at + 1] ?? "";
    return next !== "" && next !== "\n";
  }

  readIdent(what: string): string {
    const start = this.i;
    if (!this.isIdentStart()) this.fail(`Expected ${what}, found ${this.describeNext()}`);
    for (;;) {
      const c = this.peek();
      if (isNameChar(c)) this.i++;
      else if (c === "\\" && this.isValidEscape(this.i)) this.readEscape();
      else break;
    }
    return this.src.slice(start, this.i);
  }

  readEscape(): void {
    this.i++; // the backslash
    if (isHex(this.peek())) {
      let n = 0;
      while (n < 6 && isHex(this.peek())) {
        this.i++;
        n++;
      }
      if (isWhitespace(this.peek())) this.i++;
    } else {
      this.i++;
    }
  }

  readString(): void {
    const open = this.i;
    const quote = this.peek();
    this.i++;
    for (;;) {
      if (this.eof()) this.fail("Unclosed string", open);
      const c = this.peek();
      if (c === quote) {
        this.i++;
        return;
      }
      if (c === "\n") this.fail("Strings can't contain a raw newline", this.i);
      this.i += c === "\\" ? 2 : 1;
    }
  }

  /** Skips a balanced argument we don't need to understand, e.g. :lang(en, "de-*"). */
  skipArgument(open: number): void {
    let depth = 1;
    while (!this.eof()) {
      const c = this.peek();
      if (c === '"' || c === "'") {
        this.readString();
        continue;
      }
      if (c === "\\") {
        this.i += 2;
        continue;
      }
      if (c === "(") depth++;
      if (c === ")" && --depth === 0) {
        this.i++;
        return;
      }
      this.i++;
    }
    this.fail("Missing ) to close the ( opened here", open);
  }

  // --- selector grammar ----------------------------------------------------

  parseList(opts: ListOptions): ComplexSelector[] {
    const list: ComplexSelector[] = [];
    for (;;) {
      this.skipWhitespace();
      list.push(this.parseComplex(opts));
      if (this.peek() !== ",") break;
      this.i++;
    }
    if (opts.closing) {
      if (this.peek() !== ")") this.fail(this.eof() ? "Missing )" : `Expected , or ), found ${this.describeNext()}`);
      this.i++;
    } else if (!this.eof()) {
      this.fail(`Unexpected ${this.describeNext()}`);
    }
    return list;
  }

  parseComplex(opts: ListOptions): ComplexSelector {
    const start = this.i;
    const parts: Part[] = [];
    if (opts.relative && isCombinator(this.peek())) {
      this.i++;
      this.skipWhitespace();
    }
    let end: number;
    for (;;) {
      this.parseCompound(parts, opts);
      end = this.i;
      const sawWhitespace = this.skipWhitespace();
      const c = this.peek();
      if (this.eof() || c === "," || c === ")") break;
      if (isCombinator(c)) {
        this.i++;
        this.skipWhitespace();
        continue;
      }
      if (sawWhitespace) continue; // descendant combinator
      this.fail(`Unexpected "${c}"`);
    }
    const spec = parts.reduce<Specificity>((sum, p) => add(sum, p.spec), ZERO);
    return { text: this.src.slice(start, end), start, end, spec, parts };
  }

  parseCompound(parts: Part[], opts: ListOptions): void {
    const before = parts.length;
    let afterPseudoElement = false;

    const c0 = this.peek();
    if (c0 === "*" || c0 === "|" || this.isIdentStart()) this.readTypeSelector(parts);

    for (;;) {
      const c = this.peek();
      const start = this.i;
      if ((c === "#" || c === "." || c === "[") && afterPseudoElement) {
        this.fail("Only pseudo-classes can follow a pseudo-element");
      }
      if (c === "#") {
        this.i++;
        this.readIdent("an id after #");
        parts.push(this.part("id", start, ID));
      } else if (c === ".") {
        this.i++;
        this.readIdent("a class name after .");
        parts.push(this.part("class", start, CLASS));
      } else if (c === "[") {
        this.readAttribute();
        parts.push(this.part("attribute", start, CLASS));
      } else if (c === ":") {
        const part = this.readPseudo(opts);
        if (part.kind === "pseudo-element") afterPseudoElement = true;
        parts.push(part);
      } else {
        break;
      }
    }

    if (parts.length === before) this.fail(`Expected a selector, found ${this.describeNext()}`);
  }

  part(kind: PartKind, start: number, spec: Specificity, extra?: Partial<Part>): Part {
    return { kind, text: this.src.slice(start, this.i), start, end: this.i, spec, ...extra };
  }

  readTypeSelector(parts: Part[]): void {
    const start = this.i;
    const readName = (): "*" | "name" => {
      if (this.peek() === "*") {
        this.i++;
        return "*";
      }
      this.readIdent("an element name");
      return "name";
    };

    let name: "*" | "name" | null = this.peek() === "|" ? null : readName();
    if (this.peek() === "|" && this.peek(1) !== "=") {
      this.i++; // namespace separator: ns|a, *|a, |a
      name = readName();
    }
    if (name === null) this.fail("Expected an element name or * after |");

    parts.push(
      name === "*"
        ? this.part("universal", start, ZERO, { note: "The universal selector adds nothing." })
        : this.part("type", start, TYPE),
    );
  }

  readAttribute(): void {
    this.i++; // [
    this.skipWhitespace();
    if (this.peek() === "*" && this.peek(1) === "|") {
      this.i += 2;
    } else if (this.peek() === "|" && this.peek(1) !== "=") {
      this.i++;
    }
    this.readIdent("an attribute name");
    if (this.peek() === "|" && this.peek(1) !== "=") {
      this.i++;
      this.readIdent("an attribute name after |");
    }
    this.skipWhitespace();
    if (this.peek() === "]") {
      this.i++;
      return;
    }

    const c = this.peek();
    if (c === "=") this.i++;
    else if (c !== "" && "~|^$*".includes(c) && this.peek(1) === "=") this.i += 2;
    else this.fail(`Expected ] or an operator like = or ^=, found ${this.describeNext()}`);

    this.skipWhitespace();
    if (this.peek() === '"' || this.peek() === "'") this.readString();
    else this.readIdent("a value (an identifier or a quoted string)");
    this.skipWhitespace();

    if (/^[iIsS]$/.test(this.peek()) && !isNameChar(this.peek(1))) {
      this.i++;
      this.skipWhitespace();
    }
    if (this.peek() !== "]") this.fail(`Expected ], found ${this.describeNext()}`);
    this.i++;
  }

  readPseudo(opts: ListOptions): Part {
    const start = this.i;
    this.i++;
    let element = false;
    if (this.peek() === ":") {
      this.i++;
      element = true;
    }
    const name = this.readIdent(element ? "a pseudo-element name after ::" : "a pseudo-class name after :").toLowerCase();

    let note: string | undefined;
    if (!element && LEGACY_PSEUDO_ELEMENTS.has(name)) {
      element = true;
      note = `Legacy single-colon syntax for ::${name}; still a pseudo-element.`;
    }
    if (element && opts.noPseudoElements) {
      this.fail("Pseudo-elements aren't allowed inside :is(), :not(), :has(), :where() or nth-child(of)", start);
    }
    const kind = element ? "pseudo-element" : "pseudo-class";
    const base = element ? TYPE : CLASS;

    if (this.peek() !== "(") return this.part(kind, start, base, { note });

    const open = this.i;
    this.i++;
    const inner: ListOptions = { closing: true, relative: false, noPseudoElements: true };

    if (!element && name === "where") {
      const args = this.parseList(inner);
      return this.part("logical", start, ZERO, {
        args,
        note: "Always (0, 0, 0), whatever is inside. That's what :where() is for.",
      });
    }

    if (!element && MOST_SPECIFIC_ARGUMENT.has(name)) {
      const args = this.parseList({ ...inner, relative: name === "has" });
      const used = mostSpecific(args);
      return this.part("logical", start, args[used].spec, {
        args,
        used,
        note:
          args.length > 1
            ? `Takes the specificity of its most specific argument, ${args[used].text.trim()}.`
            : `Takes the specificity of its argument, ${args[used].text.trim()}.`,
      });
    }

    if (!element && (NTH_OF_SELECTOR.has(name) || NTH_ONLY.has(name))) {
      AN_PLUS_B.lastIndex = this.i;
      if (!AN_PLUS_B.exec(this.src)) this.fail("Expected an An+B value like 2n+1, odd or even");
      this.i = AN_PLUS_B.lastIndex;

      const hasOf =
        NTH_OF_SELECTOR.has(name) && this.src.slice(this.i, this.i + 2).toLowerCase() === "of" && isWhitespace(this.peek(2));
      if (!hasOf) {
        this.expectClose(open);
        return this.part("pseudo-class", start, CLASS);
      }
      this.i += 2;
      const args = this.parseList(inner);
      const used = mostSpecific(args);
      return this.part("logical", start, add(CLASS, args[used].spec), {
        args,
        used,
        note: `One pseudo-class plus its most specific "of" selector, ${args[used].text.trim()}.`,
      });
    }

    if (COMPOUND_ARGUMENT.has(name) && element === (name === "slotted")) {
      this.skipWhitespace();
      const argParts: Part[] = [];
      const argStart = this.i;
      this.parseCompound(argParts, inner);
      const argEnd = this.i;
      this.expectClose(open);
      const argSpec = argParts.reduce<Specificity>((sum, p) => add(sum, p.spec), ZERO);
      const arg: ComplexSelector = {
        text: this.src.slice(argStart, argEnd),
        start: argStart,
        end: argEnd,
        spec: argSpec,
        parts: argParts,
      };
      return this.part("logical", start, add(base, argSpec), {
        args: [arg],
        used: 0,
        note: `One ${kind} plus its argument, ${arg.text}.`,
      });
    }

    // :lang(), :dir(), :state(), ::part(), ::highlight()… count like a plain pseudo.
    this.skipArgument(open);
    return this.part(kind, start, base, { note });
  }
}

/** Parses a comma-separated selector list. Throws SelectorError on invalid input. */
export function parseSelectorList(source: string): ComplexSelector[] {
  if (source.trim() === "") return [];
  return new Parser(source).parseList({ closing: false, relative: false, noPseudoElements: false });
}

export function specificityOf(selector: string): Specificity {
  const list = parseSelectorList(selector);
  if (list.length !== 1) throw new Error(`Expected one selector, got ${list.length}`);
  return list[0].spec;
}
