# 031 · structuredClone and Undo History

**Type:** TIL · **Stack:** TypeScript, React 19, Node 22 (`tsx`) · **Date:** 2026-12-05

`JSON.parse(JSON.stringify(state))` was my deep copy for years, and it kept failing silently: Dates came back as strings, Sets as `{}`, `undefined` keys vanished and cycles threw. `structuredClone` is the algorithm behind `postMessage`, IndexedDB and `history.state`, exposed as a global function. These examples cover what it copies, what it throws on, what it drops without telling you, how transfer moves buffers instead of copying them, and then use it for an undo/redo history with frozen snapshots and a React palette editor on top.

## Key points

- **`01-what-it-copies.ts`**: Date, Map, Set, `undefined`, `NaN`, `-0`, BigInt, RegExp, typed arrays and errors survive. Cycles work and shared references stay shared (two fields pointing at one object still point at one object in the copy). Gotchas: a `/g` regex loses its `lastIndex`, and errors lose their extra own properties.
- **`02-what-it-refuses.ts`**: functions, symbols, promises, WeakMaps and DOM nodes throw a `DataCloneError` (a `DOMException`, not a `TypeError`). The quiet losses are worse: class instances come back as plain objects while TypeScript still types them as the class, getters become frozen values, symbol keys and non-enumerable props disappear, and a frozen object clones into a mutable one. Fix: clone the data, revive the class explicitly, and an `assertCloneable` guard for state that must stay cloneable.
- **`03-transfer.ts`**: `{ transfer: [buffer] }` moves an `ArrayBuffer` instead of copying it and detaches the source, which then reads as empty instead of throwing. Transfer takes the whole buffer even when you send a small view of it. Shown with `structuredClone` and with a real `MessageChannel`, the same path a Worker uses.
- **`04-undo-history.ts`** + **`_history.ts`**: a bounded undo/redo history. Clone on the way in so the caller keeps ownership of its object, deep-freeze the snapshot so nobody edits the past in place, and share frozen snapshots on read. A `draftOf` helper hands out a mutable copy to edit and commit. About 1–2 ms per commit for a 1,000-card board.
- **`05-palette-editor.tsx`**: `useReducer` over the history. Each edit mutates a draft like normal objects, with no nested spreads. Color-picker drags and typing coalesce into one undo step via a coalesce key that ends on blur. Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z or Ctrl+Y work, but not inside text fields, which keep their native undo. Undo and Redo buttons have `aria-keyshortcuts` and say what they will undo, a `role="status"` region announces "Undid …", focus rings are visible, and the swatch transition is off under `prefers-reduced-motion`.

## What I practiced

- **Know what a deep copy actually preserves.** The types say `structuredClone<T>(v): T`, but for a class instance that's false: no prototype, no methods. I now keep app state as plain data (objects, arrays, Map, Set, Date) and put behaviour in functions, which makes it cloneable, serializable and easy to snapshot.
- **Ownership at the boundary.** The history clones what it's given and freezes what it stores, so a caller mutating its own object after `commit` can't corrupt the past. My first version cloned on read instead and paid for a copy on every render.
- **Undo steps are a UX decision, not a data one.** One snapshot per `change` event made Undo walk back through 40 shades of purple. Coalescing by field until blur matches what users expect, and keeping the step labels next to the snapshots lets the UI say what Undo will do.

## Run

```bash
npm install
npm run examples   # runs 01–05 with tsx; each file prints what it demonstrates
npm run typecheck  # strict tsc
```

Expected output is written under each `console.log` as `// →` comments (Node 22). `structuredClone` is in every current browser (Chrome 98+, Firefox 94+, Safari 15.4+) and Node 17+; `ArrayBuffer.prototype.detached` needs Chrome 114+, Firefox 122+, Safari 17.4+ or Node 22.
