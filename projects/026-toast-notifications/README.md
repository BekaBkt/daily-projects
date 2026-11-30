# 026 · Toast Notifications

**Type:** component · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-11-30

A toast system with a small imperative API (`toast()`, `toast.success()`, `toast.error()`, `toast.promise()`, `toast.dismiss()`) and a `<Toaster />` that renders the stack. The goal was a toast that doesn't vanish before you've read it: timers pause while you hover, focus or leave the tab, screen readers hear every message through live regions, and keyboard users can jump into the stack with `F8`. The demo is a little file list where delete has an Undo toast and uploads show one toast that goes from loading to success or error.

## Features

- `toast(title, { description, duration, action, id })`; reusing an `id` updates the toast in place and restarts its timer
- `toast.promise(promise, { loading, success, error })` keeps one toast for the whole request, messages can be functions of the result or the error
- At most three toasts on screen, the rest wait in a queue and slide in as slots free up
- Sensible default durations: 5 s, 8 s for errors, at least 10 s when there's an action button, loading toasts stay until they resolve
- Timers pause on hover, on focus inside the stack, while a swipe is in progress and while the tab is hidden, and resume with the time that was left; a progress bar shows it
- New and updated toasts are announced through polite and assertive (`error`) live regions that are always in the DOM; toasts with an action say how to reach it
- `F8` focuses the newest stack, `Tab` walks through toasts and their buttons, `Esc` dismisses the focused one; when a focused toast closes, focus moves to its neighbour or back to where you were
- Swipe (or drag) horizontally to dismiss, with pointer capture and `touch-action: pan-y` so vertical page scrolling still works
- Four placements (`bottom-end`, `bottom-center`, `top-end`, `top-center`), DOM order matches visual order
- Enter, exit and swipe-out animations; `prefers-reduced-motion` turns them, the spinner and the progress bar off. Focus rings, light, dark and forced-colors styles

## What I practiced

- **A pausable timer is a remaining-time counter.** `useAutoDismiss` starts a `setTimeout` for whatever time is left and, in the effect cleanup, subtracts the time that actually passed. Pausing is just the effect re-running with `paused = true`, and a `version` bump from an update resets the budget, so there's no interval ticking every 100 ms.
- **Store outside React, view inside.** The queue lives in plain reducer functions (`upsert`, `close`, `remove`, `promote`) behind a tiny store read with `useSyncExternalStore`. That's what lets `toast()` be called from anywhere, including a promise callback after the component that started it has unmounted.
- **Closing is two steps.** `dismiss` only flips `open` to `false`, the item plays its exit animation and calls `remove` on `animationend` (with a timeout fallback, and immediately under reduced motion). Only open toasts count toward the limit, so the next queued toast enters while the old one is leaving. One layout effect that watches the state handles focus for every way a toast can close.

## Run

```bash
npm install
npm run dev
```
