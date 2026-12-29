# 050 · Sortable Data Table

**Type:** component · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-29

A generic `<DataTable<T, K>>` that stays a real HTML `<table>`: caption, column and row headers, sort buttons inside the header cells, and a checkbox column for selection. Columns are described with a `value` accessor (what to sort by) and an optional `render` (what to show), so formatted numbers still sort as numbers. Sorting supports several columns at once, keeps ties in their original order and always pushes empty cells to the bottom. All of the sort rules live in a small pure module (`sort.ts`) that the component only calls. The demo lists the planets and dwarf planets of the Solar System, where "Discovered" is empty for everything known since antiquity.

## Features

- Click a header to sort ascending → descending → unsorted; a plain click on another column starts over with that column
- `Shift` + click (or `Shift` + `Enter`) adds a column as a tie-breaker; numbered badges show the priority
- Stable sort, numeric-aware string comparison (`Intl.Collator` with `numeric: true`), dates and numbers compared as values
- Missing values (`null`, `undefined`, `NaN`) sink to the bottom in both directions
- `aria-sort` on the primary column, priority and direction of secondary columns read out from the button text, and a polite live region that announces "Sorted by Type, ascending, then Diameter, descending."
- Optional selection: a header checkbox with a real indeterminate state, and `Shift` + click to select or clear a range in the order rows are currently shown
- Sticky header inside a scroll container that is a labelled, focusable region, so keyboard users can scroll it too
- Tabular numerals, right-aligned numeric columns, light and dark themes, focus rings, forced-colors support, and the chevron animation is turned off with `prefers-reduced-motion`

## What I practiced

- I separated "what a click means" from rendering: `toggleSort(rules, key, additive)` returns the next list of rules and `sortRows` decorates each row with its sort values once, sorts, then breaks ties by original index. That made the multi-column cycle easy to check in isolation and keeps accessor calls out of the comparator.
- I read up on `aria-sort` and learned it is meant for one header at a time, so for multi-column sorts I put it only on the primary column and spelled out "sort priority 2, descending" as visually hidden text in the other buttons, with the live region covering the full order.
- I didn't want to depend on browsers copying `shiftKey` onto the click that `Enter` fires on a button, so I handle Shift + `Enter` in `onKeyDown` and `preventDefault` the default click. For range selection I keep the anchor as a row id rather than an index, so it survives re-sorting.

## Run

```bash
npm install
npm run dev
```
