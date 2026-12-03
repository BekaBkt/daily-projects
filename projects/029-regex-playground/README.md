# 029 · Regex Playground

**Type:** mini-app · **Stack:** React 19, TypeScript, Vite, Web Workers · **Date:** 2026-12-03

A regex tester that shows every match in the text, the capture groups of the selected match with their names and offsets, and how long the run took. The matching happens in a Web Worker with a 500 ms budget, so a pattern like `^(a+)+$` against a long string of `a`s followed by `!` doesn't freeze the tab: the worker gets terminated, a fresh one takes its place, and the status line says the pattern is probably backtracking catastrophically.

## Features

- Pattern field with live validation; the engine's own error message is shown when the pattern doesn't compile
- Flag toggles for `i m s u v y` as `aria-pressed` buttons; `u` and `v` switch each other off since they can't be combined
- Highlighted preview with alternating colors per match and a caret for empty matches like the ones `/x*/` or `/^/m` produce
- Match list with offsets; picking a match shows its groups as `$1`, `$2`… with names, ranges, and groups that didn't participate
- `Enter` / `Shift+Enter` in the pattern field step through matches, like a find bar, and the preview scrolls to the active one
- Samples, including a backtracking trap to see the timeout in action
- Results capped at 1000 matches so a `/./g` over a big paste doesn't build a giant DOM
- Status announced through a `role="status"` region, visible focus rings, light/dark theme, smooth scrolling only without `prefers-reduced-motion`

## What I practiced

- **Killing a stuck worker instead of trying to interrupt it.** A regex that backtracks catastrophically never yields, so there's nothing to cancel from inside. `useMatcher` posts the request, starts a timer, and on timeout calls `worker.terminate()` and drops the reference so the next request creates a new worker. If the user keeps typing while the worker is still busy, it gets terminated right away rather than queuing new work behind a run that may never end. Responses carry a request id, and anything older than the latest is ignored.
- **The `d` flag for group offsets.** With `hasIndices`, every match has `indices[n] = [start, end]` for each group, which is what the groups table shows. `indices.groups` only maps name to range though, so to know that `$2` is called `month` I wrote `captureGroupNames`, a small scanner that counts opening parens while skipping escapes, character classes (nested ones in `v` mode), and `(?:`, `(?=`, `(?<=`, `(?<!`.
- **Leaning on `matchAll` for empty matches.** A hand-written `exec` loop with an empty match never moves `lastIndex` and spins forever. `matchAll` advances past empty matches itself, by a full code point in `u`/`v` mode, so the loop only has to handle the result cap.

## Run

```bash
npm install
npm run dev
```
