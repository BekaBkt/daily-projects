import { useCallback, useEffect, useState } from "react";

export const ACTIONS = [
  { id: "palette", label: "Open command palette", defaultShortcut: "Mod+K" },
  { id: "sidebar", label: "Toggle sidebar", defaultShortcut: "Mod+B" },
  { id: "search", label: "Focus search", defaultShortcut: "/" },
  { id: "newNote", label: "New note", defaultShortcut: "Alt+N" },
  { id: "inbox", label: "Go to inbox", defaultShortcut: "G I" },
  { id: "archive", label: "Go to archive", defaultShortcut: "G A" },
  { id: "help", label: "Show keyboard shortcuts", defaultShortcut: "?" },
] as const;

export type ActionId = (typeof ACTIONS)[number]["id"];

/** Serialized shortcuts ("Mod+K", "G I"), or null for an unbound action. */
export type Keymap = Record<ActionId, string | null>;

const STORAGE_KEY = "shortcut-recorder:keymap";

function defaults(): Keymap {
  return Object.fromEntries(ACTIONS.map((a) => [a.id, a.defaultShortcut])) as Keymap;
}

function load(): Keymap {
  const keymap = defaults();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && typeof saved === "object") {
      for (const { id } of ACTIONS) {
        const value = (saved as Record<string, unknown>)[id];
        if (typeof value === "string" || value === null) keymap[id] = value;
      }
    }
  } catch {
    // Storage blocked or corrupted: start from the defaults.
  }
  return keymap;
}

export function useKeymap() {
  const [keymap, setKeymap] = useState<Keymap>(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(keymap));
    } catch {
      // Not persisting is fine; the keymap still works for this visit.
    }
  }, [keymap]);

  const setBinding = useCallback((id: ActionId, shortcut: string | null) => {
    setKeymap((current) => ({ ...current, [id]: shortcut }));
  }, []);

  const reset = useCallback(() => setKeymap(defaults()), []);

  return { keymap, setBinding, reset };
}
