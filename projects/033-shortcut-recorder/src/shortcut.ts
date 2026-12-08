export type Platform = "mac" | "pc";

/** One key press with the modifiers held at that moment. */
export interface Chord {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  /** Normalized key name: "K", "1", "?", "ArrowUp", "Space", "Plus", "F5"… */
  key: string;
}

/** A single chord ("Mod+K") or a sequence of them ("G I"). */
export type Shortcut = readonly Chord[];

/** The subset of KeyboardEvent the normalizer reads, so it can run in tests. */
export interface KeyEventLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  isComposing?: boolean;
  keyCode?: number;
}

const MODIFIER_KEYS = new Set([
  "Control",
  "Alt",
  "AltGraph",
  "Shift",
  "Meta",
  "OS",
  "Super",
  "Hyper",
  "Fn",
  "FnLock",
  "CapsLock",
  "NumLock",
  "ScrollLock",
]);

/** Legacy and awkward `key` values mapped to the names used in serialized shortcuts. */
const KEY_ALIASES: Record<string, string> = {
  " ": "Space",
  Spacebar: "Space",
  "+": "Plus",
  Esc: "Escape",
  Del: "Delete",
  Left: "ArrowLeft",
  Right: "ArrowRight",
  Up: "ArrowUp",
  Down: "ArrowDown",
};

const PRINTABLE_ASCII = /^[\x21-\x7e]$/;

/** Uppercase a single character, unless that turns it into several ("ß" → "SS"). */
function upper(char: string): string {
  const up = char.toUpperCase();
  return up.length === char.length ? up : char;
}

export function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "pc";
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const name = nav.userAgentData?.platform || navigator.platform || "";
  return /mac|iphone|ipad|ipod/i.test(name) ? "mac" : "pc";
}

/** The physical key as a US-layout letter or digit, if it is one. */
function keyFromCode(code: string): string | null {
  const match = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code);
  return match ? (match[1] ?? match[2]) : null;
}

/**
 * Turns a keydown into a chord, or null when the press shouldn't count:
 * a bare modifier, or a key that belongs to an IME composition.
 *
 * Rules, in order:
 * - number row → the digit, keeping Shift (so Shift+1 stays Shift+1, not "!")
 * - ASCII letters → uppercase, keeping Shift
 * - other printable ASCII → the produced character, dropping Shift ("?" not Shift+/)
 * - anything else that is one character (Option+K → "˚", Cyrillic "к") or a dead
 *   key → fall back to the physical key from `code`, so Ctrl+K works on any layout
 */
export function chordFromEvent(event: KeyEventLike): Chord | null {
  if (event.isComposing || event.keyCode === 229) return null;
  if (MODIFIER_KEYS.has(event.key)) return null;

  const raw = KEY_ALIASES[event.key] ?? event.key;
  const physical = keyFromCode(event.code);
  let shift = event.shiftKey;
  let key: string;

  if (/^Digit[0-9]$/.test(event.code)) {
    key = event.code.slice(5);
  } else if (raw.length === 1 && /[a-z]/i.test(raw)) {
    key = raw.toUpperCase();
  } else if (PRINTABLE_ASCII.test(event.key)) {
    key = raw;
    shift = false;
  } else if (raw === "Dead" || raw === "Unidentified") {
    if (!physical) return null;
    key = physical;
  } else if ([...raw].length === 1) {
    key = physical ?? upper(raw);
  } else {
    key = raw;
  }

  return { ctrl: event.ctrlKey, alt: event.altKey, shift, meta: event.metaKey, key };
}

export function chordEquals(a: Chord, b: Chord): boolean {
  return (
    a.key === b.key &&
    a.ctrl === b.ctrl &&
    a.alt === b.alt &&
    a.shift === b.shift &&
    a.meta === b.meta
  );
}

export function shortcutEquals(a: Shortcut, b: Shortcut): boolean {
  return a.length === b.length && a.every((chord, i) => chordEquals(chord, b[i]));
}

/** True when `prefix` is a strictly shorter start of `shortcut`. */
export function isStrictPrefix(prefix: Shortcut, shortcut: Shortcut): boolean {
  return (
    prefix.length < shortcut.length &&
    prefix.every((chord, i) => chordEquals(chord, shortcut[i]))
  );
}

export function hasCommandModifier(chord: Chord): boolean {
  return chord.ctrl || chord.alt || chord.meta;
}

// ── Parsing and serializing ────────────────────────────────────────────────
// Shortcuts are stored as text like "Mod+Shift+K" or "G I". `Mod` is Cmd on a
// Mac and Ctrl elsewhere, which keeps a saved keymap portable between machines.

const MODIFIER_NAMES: Record<string, "ctrl" | "alt" | "shift" | "meta" | "mod"> = {
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  option: "alt",
  opt: "alt",
  shift: "shift",
  meta: "meta",
  cmd: "meta",
  command: "meta",
  super: "meta",
  win: "meta",
  mod: "mod",
};

export function parseChord(text: string, platform: Platform): Chord {
  const parts = text.split("+");
  const rawKey = parts.pop();
  if (!rawKey) throw new Error(`Missing key in "${text}"`);

  const chord: Chord = { ctrl: false, alt: false, shift: false, meta: false, key: "" };
  for (const part of parts) {
    const name = MODIFIER_NAMES[part.toLowerCase()];
    if (!name) throw new Error(`Unknown modifier "${part}" in "${text}"`);
    if (name === "mod") chord[platform === "mac" ? "meta" : "ctrl"] = true;
    else chord[name] = true;
  }
  chord.key = [...rawKey].length === 1 ? upper(rawKey) : (KEY_ALIASES[rawKey] ?? rawKey);
  return chord;
}

export function parseShortcut(text: string, platform: Platform): Shortcut {
  const chords = text.trim().split(/\s+/).filter(Boolean);
  if (chords.length === 0) throw new Error("Empty shortcut");
  return chords.map((chord) => parseChord(chord, platform));
}

export function serializeChord(chord: Chord, platform: Platform): string {
  const mod = platform === "mac" ? chord.meta : chord.ctrl;
  const parts: string[] = [];
  if (mod) parts.push("Mod");
  if (chord.ctrl && platform === "mac") parts.push("Ctrl");
  if (chord.alt) parts.push("Alt");
  if (chord.shift) parts.push("Shift");
  if (chord.meta && platform !== "mac") parts.push("Meta");
  parts.push(chord.key);
  return parts.join("+");
}

export function serializeShortcut(shortcut: Shortcut, platform: Platform): string {
  return shortcut.map((chord) => serializeChord(chord, platform)).join(" ");
}

// ── Display ────────────────────────────────────────────────────────────────

const MAC_KEY_LABELS: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "↩",
  Backspace: "⌫",
  Delete: "⌦",
  Escape: "Esc",
  Tab: "⇥",
  Plus: "+",
};

const PC_KEY_LABELS: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
  Delete: "Del",
  Plus: "+",
};

const SPOKEN_KEYS: Record<string, string> = {
  ArrowUp: "Up arrow",
  ArrowDown: "Down arrow",
  ArrowLeft: "Left arrow",
  ArrowRight: "Right arrow",
  Plus: "Plus",
  "?": "Question mark",
  "/": "Slash",
  ".": "Period",
  ",": "Comma",
  "-": "Minus",
  "=": "Equals",
};

/** Key caps for one chord, in the order each platform prints them. */
export function chordLabels(chord: Chord, platform: Platform): string[] {
  if (platform === "mac") {
    const caps: string[] = [];
    if (chord.ctrl) caps.push("⌃");
    if (chord.alt) caps.push("⌥");
    if (chord.shift) caps.push("⇧");
    if (chord.meta) caps.push("⌘");
    caps.push(MAC_KEY_LABELS[chord.key] ?? chord.key);
    return caps;
  }
  const caps: string[] = [];
  if (chord.ctrl) caps.push("Ctrl");
  if (chord.alt) caps.push("Alt");
  if (chord.shift) caps.push("Shift");
  if (chord.meta) caps.push("Win");
  caps.push(PC_KEY_LABELS[chord.key] ?? chord.key);
  return caps;
}

/** Text for screen readers: "Command Shift K, then G". Symbols like ⌘ read badly. */
export function describeShortcut(shortcut: Shortcut, platform: Platform): string {
  const mac = platform === "mac";
  return shortcut
    .map((chord) => {
      const words: string[] = [];
      if (chord.ctrl) words.push("Control");
      if (chord.alt) words.push(mac ? "Option" : "Alt");
      if (chord.shift) words.push("Shift");
      if (chord.meta) words.push(mac ? "Command" : "Windows");
      words.push(SPOKEN_KEYS[chord.key] ?? chord.key);
      return words.join(" ");
    })
    .join(", then ");
}
