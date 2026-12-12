# 037 · Grid Areas Editor

**Type:** mini-app · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-12

A visual editor for CSS `grid-template-areas`. You select cells by dragging or with the keyboard, give them an area name, and get a column-aligned `grid-template-areas` block, the track sizes and the `grid-area` rules, ready to paste. Areas that aren't one filled rectangle (L-shapes, holes, two separate pieces) get a hatched pattern and an explanation, because the browser doesn't skip just the bad area: it drops the whole declaration. The live preview only renders a layout the browser would accept. You can also paste an existing `grid-template-areas` value to load it and keep editing.

## Features

- Selection grid built as an ARIA `grid` with `aria-multiselectable` and a roving tabindex: arrow keys move, `Shift` + arrows extend the selection, `Home`/`End` (with `Ctrl` for corners), `Enter` assigns the name, `Delete` clears, `Ctrl`/`⌘` + `A` selects all, `Esc` collapses the selection
- Pointer drag selection that also works on touch: cells are found with `elementFromPoint`, so it doesn't depend on `pointerenter`
- Validation with a clear message per broken area, e.g. "header covers 2 cells but its bounding box has 3"
- Area names checked as a CSS `<custom-ident>`: keywords like `inherit`, `auto` or `span` are rejected
- Editable column and row sizes (`minmax(10rem, 1fr)` counts as one track, `1fr 1fr` doesn't), gap, and a resizable preview
- Importer that follows the spec tokenizer, with readable errors for ragged rows and stray characters
- Stable per-name colors in OKLCH, light/dark themes, visible focus rings, status messages in a `role="status"` region, and no transitions with `prefers-reduced-motion`

## What I practiced

- **Checking a rectangle with one comparison.** For each name I track the bounding box and how many cells use it. The area is valid exactly when the count equals the box size. That single check catches L-shapes, holes and disconnected copies, and it's O(cells) with no flood fill.
- **Reading the spec tokenizer instead of guessing.** In an area string a run of dots is one null cell, so `"a ... b"` is three columns, not five. Any character that isn't whitespace or part of a name makes the whole value invalid. Names also have to be valid `<custom-ident>`s, so a name starting with a digit tokenizes fine but can't be used from `grid-area` without escaping. I reject it up front.
- **Keyboard-first selection in a grid.** The anchor and focus model (like a text selection) made `Shift` + arrows, `Shift` + click and drag all one code path. The roving tabindex only moves DOM focus when focus is already inside the grid, so the toolbar buttons don't steal it back.

## Run

```bash
npm install
npm run dev
```
