import { containsChord } from "./matcher";
import {
  type Platform,
  type Shortcut,
  chordEquals,
  describeShortcut,
  hasCommandModifier,
  isStrictPrefix,
  parseShortcut,
  shortcutEquals,
} from "./shortcut";

export type Severity = "error" | "warning" | "info";

export interface Conflict {
  severity: Severity;
  message: string;
}

export interface NamedBinding {
  id: string;
  label: string;
  shortcut: Shortcut | null;
}

type KnownKind = "reserved" | "browser" | "convention" | "focus";

interface KnownShortcut {
  shortcut: string;
  label: string;
  kind: KnownKind;
  only?: Platform;
}

/**
 * Shortcuts that already mean something before the app gets a say.
 * - reserved: the browser or OS handles them and the page never sees the keydown
 * - browser: the page can preventDefault, but people expect the browser action
 * - convention: text editing and app conventions users rely on everywhere
 * - focus: taking these over breaks keyboard navigation
 */
const KNOWN: readonly KnownShortcut[] = [
  { shortcut: "Mod+W", label: "close the tab", kind: "reserved" },
  { shortcut: "Mod+T", label: "open a new tab", kind: "reserved" },
  { shortcut: "Mod+N", label: "open a new window", kind: "reserved" },
  { shortcut: "Mod+Shift+N", label: "open a private window", kind: "reserved" },
  { shortcut: "Mod+Shift+T", label: "reopen the closed tab", kind: "reserved" },
  { shortcut: "Ctrl+Tab", label: "switch to the next tab", kind: "reserved" },
  { shortcut: "Ctrl+Shift+Tab", label: "switch to the previous tab", kind: "reserved" },
  { shortcut: "Mod+Q", label: "quit the browser", kind: "reserved", only: "mac" },
  { shortcut: "Mod+H", label: "hide the app", kind: "reserved", only: "mac" },
  { shortcut: "Mod+M", label: "minimize the window", kind: "reserved", only: "mac" },
  { shortcut: "Mod+Space", label: "open Spotlight", kind: "reserved", only: "mac" },
  { shortcut: "Alt+F4", label: "close the window", kind: "reserved", only: "pc" },
  { shortcut: "Meta+L", label: "lock the computer", kind: "reserved", only: "pc" },
  { shortcut: "Mod+L", label: "focus the address bar", kind: "browser" },
  { shortcut: "Mod+R", label: "reload the page", kind: "browser" },
  { shortcut: "F5", label: "reload the page", kind: "browser", only: "pc" },
  { shortcut: "Mod+D", label: "bookmark the page", kind: "browser" },
  { shortcut: "Mod+F", label: "find in page", kind: "browser" },
  { shortcut: "Mod+G", label: "find next", kind: "browser" },
  { shortcut: "Mod+P", label: "print", kind: "browser" },
  { shortcut: "Mod+S", label: "save the page", kind: "browser" },
  { shortcut: "Mod+=", label: "zoom in", kind: "browser" },
  { shortcut: "Mod+-", label: "zoom out", kind: "browser" },
  { shortcut: "Mod+0", label: "reset zoom", kind: "browser" },
  { shortcut: "Mod+Z", label: "undo", kind: "convention" },
  { shortcut: "Mod+Shift+Z", label: "redo", kind: "convention" },
  { shortcut: "Mod+Y", label: "redo", kind: "convention", only: "pc" },
  { shortcut: "Mod+A", label: "select all", kind: "convention" },
  { shortcut: "Mod+C", label: "copy", kind: "convention" },
  { shortcut: "Mod+X", label: "cut", kind: "convention" },
  { shortcut: "Mod+V", label: "paste", kind: "convention" },
  { shortcut: "Tab", label: "move focus forward", kind: "focus" },
  { shortcut: "Shift+Tab", label: "move focus back", kind: "focus" },
  { shortcut: "Escape", label: "close dialogs and menus", kind: "focus" },
  { shortcut: "Enter", label: "activate the focused control", kind: "focus" },
  { shortcut: "Space", label: "activate the focused control", kind: "focus" },
];

const known = new Map<Platform, { shortcut: Shortcut; label: string; kind: KnownKind }[]>();

function knownFor(platform: Platform) {
  let list = known.get(platform);
  if (!list) {
    list = KNOWN.filter((k) => !k.only || k.only === platform).map((k) => ({
      ...k,
      shortcut: parseShortcut(k.shortcut, platform),
    }));
    known.set(platform, list);
  }
  return list;
}

function checkKnown(shortcut: Shortcut, platform: Platform): Conflict[] {
  const conflicts: Conflict[] = [];
  for (const k of knownFor(platform)) {
    const [chord] = k.shortcut;
    if (k.kind === "reserved") {
      // The browser grabs these wherever they appear, even mid-sequence.
      if (containsChord(shortcut, chord)) {
        conflicts.push({
          severity: "error",
          message: `${describeShortcut(k.shortcut, platform)} is taken by the browser or OS to ${k.label}; the page never receives it.`,
        });
      }
      continue;
    }
    // Later chords of a pending sequence are swallowed by the app, so only the first one matters.
    if (!chordEquals(shortcut[0], chord)) continue;
    if (k.kind === "browser") {
      conflicts.push({
        severity: "warning",
        message: `Overrides the browser's shortcut to ${k.label}.`,
      });
    } else if (k.kind === "convention") {
      conflicts.push({
        severity: "warning",
        message: `People expect this to ${k.label}, especially inside text fields.`,
      });
    } else {
      conflicts.push({
        severity: "error",
        message: `Breaks keyboard navigation: this key is used to ${k.label}.`,
      });
    }
  }
  return conflicts;
}

/**
 * Checks every binding against the others and against what the platform
 * already uses. Returns conflicts per binding id, most severe first.
 */
export function findConflicts(
  bindings: readonly NamedBinding[],
  platform: Platform,
): Map<string, Conflict[]> {
  const result = new Map<string, Conflict[]>();
  const rank: Record<Severity, number> = { error: 0, warning: 1, info: 2 };

  for (const binding of bindings) {
    const { shortcut } = binding;
    if (!shortcut) continue;
    const conflicts: Conflict[] = [];

    for (const other of bindings) {
      if (other.id === binding.id || !other.shortcut) continue;
      if (shortcutEquals(shortcut, other.shortcut)) {
        conflicts.push({ severity: "error", message: `Same shortcut as “${other.label}”.` });
      } else if (isStrictPrefix(shortcut, other.shortcut)) {
        conflicts.push({
          severity: "error",
          message: `Fires before “${other.label}” can finish, so that sequence never runs.`,
        });
      } else if (isStrictPrefix(other.shortcut, shortcut)) {
        conflicts.push({
          severity: "error",
          message: `Never fires: “${other.label}” matches as soon as its first part is pressed.`,
        });
      }
    }

    conflicts.push(...checkKnown(shortcut, platform));

    if (!hasCommandModifier(shortcut[0]) && conflicts.length === 0) {
      conflicts.push({
        severity: "info",
        message:
          "Single-key shortcut: fine because it can be remapped here and is ignored while typing in fields (WCAG 2.1.4).",
      });
    }

    conflicts.sort((a, b) => rank[a.severity] - rank[b.severity]);
    if (conflicts.length > 0) result.set(binding.id, conflicts);
  }
  return result;
}
