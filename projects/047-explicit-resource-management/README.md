# 047 · Explicit Resource Management: using and DisposableStack

**Type:** TIL · **Stack:** TypeScript, React 19, Node 24 (`tsx`) · **Date:** 2026-12-24

Most of the leaks I've shipped in frontend code were cleanups that existed but didn't run: a reader not cancelled after an early `return`, a timer re-armed after the effect's cleanup was written, a half-finished setup that threw and left its first two listeners behind. The `using` declaration fixes this at the language level: a value with a `[Symbol.dispose]()` method is released when its block exits, whichever way it exits. It runs natively in Node 24 and current Chromium, and TypeScript has typed it since 5.2. These examples cover the rules that surprised me, the `DisposableStack` helpers, and end with a React effect that collects its cleanup as it goes instead of repeating it by hand at the bottom.

## Key points

- **`01-using-basics.ts`**: resources close in reverse order, after the return value is computed, and also when the block throws. If dispose throws too, you get a `SuppressedError` that keeps both errors. `null` and `undefined` are allowed, so an optional resource needs no `if`. The pattern I'll reach for most: `override(obj, key, value)` changes something for one scope and puts it back.
- **`02-await-using.ts`**: `await using` disposes one resource at a time, in reverse, and the block doesn't continue until all of them have finished. Wrapping a `ReadableStream` reader so that leaving a loop early cancels the source and releases the lock takes five lines.
- **`03-disposable-stack.ts`**: `use` takes a disposable, `adopt` takes a value plus its release function, and `defer` takes a plain callback. `move()` solves the constructor problem: if step three fails, steps one and two are closed; if it succeeds, ownership moves to the returned object and the local `using` disposes nothing. Disposing twice is a no-op, and adding to a disposed stack throws a `ReferenceError`.
- **`_scope.ts`** + **`04-idle-badge.tsx`**: `scoped(setup)` gives the setup a `DisposableStack` and an `AbortSignal` and returns the cleanup React expects. The idle badge registers five listeners with `{ signal }` and one deferred `clearTimeout`, and the cleanup can't fall out of sync with the setup. Only the "Active" / "Away" word is a `role="status"` region, and the pulsing dot stops under `prefers-reduced-motion`.

## What I practiced

- **Registering cleanup next to the thing it cleans up.** Before, an effect was setup at the top and a `return () => { … }` at the bottom that I had to keep in sync by hand. With `scope.defer` right after `setTimeout`, adding a resource and adding its cleanup is the same edit.
- **Transferring ownership with `move()`.** I used to write `try { … } catch { closeEverything(); throw }` in factory functions, and it always missed whatever was added last. `using stack` plus `return new Thing(stack.move())` covers both the failure and the success path without a `catch`.
- **Reading mutable state at dispose time.** The idle timer is replaced on every input, so the cleanup closes over the variable, not over the first timer id. A cleanup that captured the id at registration would clear a timer that had already fired.

## Good to know

- TypeScript needs `"lib": ["ESNext"]` (or `esnext.disposable`) for the `Disposable` types. A file with top-level `await using` must be a module, hence the `export {}` at the end of the example scripts.
- Check browser support before shipping it untranspiled. Where it's missing, TypeScript or esbuild can lower the `using` syntax, and `core-js` polyfills `DisposableStack` and `SuppressedError`.
- React's effect cleanup is still a plain function. `scoped` just adapts one model to the other; Strict Mode's mount, unmount, mount cycle works because each run gets a fresh stack.

## Run

```bash
npm install
npm run examples   # runs 01–04 with tsx; each file prints what it demonstrates
npm run typecheck  # strict tsc
```

Node 24+ is needed for native `using` and `DisposableStack`. Expected output is written below each block as `// →` comments. Example 04 server-renders the badge and drives `watchIdle` with a plain `EventTarget` in place of `window`. To see the badge live, drop `IdleBadge` and its `css` string into any React 19 app (e.g. a Vite project like [001](../001-haunted-focus-timer)).
