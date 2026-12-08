# 033 · Shortcut Recorder

**Type:** mini-app · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-08

A keymap editor for a pretend notes app: every action has a shortcut you can re-record by pressing keys, including two-key sequences like `G` then `I`. Each binding is checked against the others and against what the browser and OS already use, so `Cmd+W` is flagged as something the page will never even receive, `Ctrl+F` as overriding find-in-page, and `G` next to `G I` as a sequence that can never fire. A key inspector shows the raw `key`, `code`, `location` and `isComposing` of the last keydown next to the chord it was normalized to, and a "try it" panel runs the live keymap so you can feel the result.

## Features

- Recorder on a regular button: click **Change**, press a combination; a second key within a second makes a sequence; `Esc` cancels; plain `Tab` still moves focus (and cancels), so the recorder never traps keyboard users
- Shortcuts stored as portable text (`Mod+Shift+K`, `G I`), where `Mod` is `⌘` on a Mac and `Ctrl` elsewhere; a Mac / Windows toggle re-reads the same keymap for the other platform
- Platform-correct key caps (`⌃⌥⇧⌘K` vs `Ctrl+Alt+Shift+K`) plus a spoken description for screen readers ("Command Shift K, then G") instead of symbols
- Conflict rules with three severities: duplicates, prefix clashes, browser/OS-reserved combos (error); browser and editing conventions (heads up); single-key shortcuts (note, per WCAG 2.1.4)
- Sequence matcher in the "try it" panel with a pending indicator; single-key shortcuts are skipped while typing in a field, modifier shortcuts still work there
- Keymap persisted to `localStorage` (guarded, falls back to defaults), status changes announced through a `role="status"` region, visible focus rings, light/dark theme, pulse animation only without `prefers-reduced-motion`

## What I practiced

- **`key` vs `code` and when to fall back.** `key` follows the layout, which is what you want for `?` or `/` on AZERTY, but it breaks shortcuts in two common cases: `Option+K` on a Mac reports `"˚"` and `Ctrl+К` on a Russian layout reports `"к"`. `chordFromEvent` keeps `key` while it's printable ASCII and falls back to the physical `code` (`KeyK`) for anything else, including dead keys. Shifted punctuation keeps the produced character and drops Shift (`?`, not `Shift+/`), while the number row always maps to the digit so `Ctrl+Shift+1` doesn't turn into `Ctrl+!`.
- **Sequences need a small state machine.** `createSequenceMatcher` buffers chords with a timeout and answers `match`, `pending` or `none`. If a chord doesn't continue the buffered sequence it gets a second try on its own, so `G` followed by `Mod+K` still opens the palette. Making prefix clashes a conflict instead of adding an ambiguity delay kept the matcher simple and the behavior predictable.
- **Recording keys without breaking the keyboard.** The recorder calls `preventDefault` and `stopPropagation` so the app's own shortcuts don't fire mid-recording, but swallowing Space on keydown isn't enough on a button, because the click happens on keyup; I prevent that keyup too. IME input is ignored via `isComposing` / `keyCode 229`, and the inspector listens in the capture phase so it still sees what the recorder stops.

## Run

```bash
npm install
npm run dev
```
