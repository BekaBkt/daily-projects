# 051 · Promise.withResolvers for UI Flows

**Type:** TIL · **Stack:** TypeScript, React 19, Node 22 (`tsx`) · **Date:** 2026-12-30

A lot of UI code hands out a promise in one place and settles it somewhere else: a click, a timeout, a batched response, a dialog button. I used to do that by pulling `resolve` out of a `new Promise` executor into a `let`. `Promise.withResolvers()` (ES2024, in Node 22 and every current browser) returns `{ promise, resolve, reject }` directly, and TypeScript has typed it since 5.4 as `PromiseWithResolvers<T>`. These examples go through the rules worth knowing, then use it for three things I actually build: waiting for an event with a fallback, a per-tick request batcher, and an `await confirm()` backed by a native `<dialog>`.

## Key points

- **`01-basics.ts`**: a promise settles once. Later `resolve`/`reject` calls are ignored, which is what makes "first one wins" races safe without a `settled` flag. The catch: there's no executor, so a synchronous throw goes to the caller instead of becoming a rejection. Promises are settled in the order `resolve()` is called, not the order they were created.
- **`02-once-event.ts`**: `once(target, type, { timeoutMs, signal, filter })` resolves on the event, or rejects with a `TimeoutError` or the signal's reason. A single internal `AbortController` is the cleanup for all three paths: it removes the listeners and clears the timer. `afterTransition()` builds on it, because `transitionend` never fires when motion is reduced or the element is hidden.
- **`03-batch-loader.ts`**: a small DataLoader. Every `load(id)` in the same tick gets a deferred, the first one schedules a `queueMicrotask` flush, and one request answers all of them. Duplicate keys share a promise, a missing key rejects only itself, and failures are dropped from the cache so the next call retries.
- **`_confirm.ts`** + **`04-confirm-dialog.tsx`**: `confirm(message, options)` pushes a deferred onto a queue and returns its promise. `<ConfirmHost>` reads the front of the queue with `useSyncExternalStore` and shows it with `showModal()`, so focus trapping, Escape and the inert page come from the browser. `<form method="dialog">` buttons set `returnValue`. An `AbortSignal` withdraws the question if the caller unmounts. Focus styles are visible, and the entry animation is turned off under `prefers-reduced-motion`.

## What I practiced

- **Keeping the settle functions out of React.** The store holds the `resolve` callbacks and React only sees plain request objects. That's why the call site can be `if (await confirm(…)) remove()`: no `isOpen` state and no `onConfirm` prop for the caller to manage.
- **Using one AbortController as the cleanup for every path.** In `once()` the event, the timeout and the external abort all end with `done.abort()`, so I don't need to remember which listener or timer each path left behind.
- **Dialog details I had wrong.** `returnValue` keeps its value between `showModal()` calls, so I reset it before each one. Otherwise pressing Escape on the second question repeats the first answer. React's `autoFocus` runs while the dialog is still closed, so I move focus after `showModal()` instead. A destructive action focuses Cancel.

## Good to know

- `Promise.withResolvers` needs `"lib": ["ES2024"]` or `ESNext`. For older targets, a polyfill is the three-line executor version from `01`.
- Settling a deferred from the outside means it's easy to forget one. Every path that drops an entry (answer, abort, failed batch) has to settle its promise, or the caller's `await` hangs forever and nothing errors.
- `Promise.try` (ES2025) is the other half: it runs a function and turns a synchronous throw into a rejection. It needs Node 23+ or a polyfill, so these examples stick to `try`/`catch`.

## Run

```bash
npm install
npm run examples   # runs 01–04 with tsx; each file prints what it demonstrates
npm run typecheck  # strict tsc
```

Node 22+ is enough. Expected output is written below each block as `// →` comments. Node has no `<dialog>`, so example 04 drives the store the way `ConfirmHost` does and prints the server-rendered markup. To try the dialog in a browser, render `<ConfirmHost store={store} />` once near the root of any React 19 app (e.g. a Vite project like [001](../001-haunted-focus-timer)), add the exported `css`, and pass `store.confirm` to `DeleteProjectButton`.
