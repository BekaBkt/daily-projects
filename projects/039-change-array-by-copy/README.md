# 039 · Change Array by Copy for React State

**Type:** TIL · **Stack:** TypeScript, React 19, Node 22 (`tsx`) · **Date:** 2026-12-14

I knew `.sort()` mutates, and I still shipped a table where clicking a column header did nothing, because I sorted the state array in place and handed React the same reference. ES2023 added copying versions of the mutating array methods (`toSorted`, `toReversed`, `toSpliced`, `with`), and ES2024 added `Object.groupBy` / `Map.groupBy`. Together they cover almost every list update I write in reducers without spread-and-slice tricks. These examples show the in-place sort bug next to its fix, build a playlist reducer from the new methods, go through the edge cases of `groupBy`, and end with an accessible playlist table where sorting and grouping are derived from the stored order.

## Key points

- **`01-sort-mutates.ts`**: `state.sort()` returns the same array, so `Object.is(prev, next)` is true and React skips the update. It also rewrites the "previous" state. `toSorted` is stable, which matters for descending order: a flipped comparator keeps ties in playlist order, while `toSorted().toReversed()` swaps them. The copy methods turn holes into `undefined`, typed arrays have them too (except `toSpliced`), and `Array.prototype.toSorted.call` works on array-likes.
- **`02-list-reducer.ts`** + **`_playlist.ts`**: move, rename, insert and remove are each one call: `toSpliced` for structure, `with` for replacing a single item. A no-op returns the *same* array so React can bail out, and an update keeps every unchanged row's identity for `React.memo`. `with(10, x)` throws a `RangeError` where `a[10] = x` would quietly add holes. It still accepts `-1` as "last", so a `findIndex` miss has to be checked first.
- **`03-group-by.ts`**: `Object.groupBy` returns a null-prototype object typed as `Partial<Record<K, T[]>>`, so an empty group is missing, not `[]`. Integer-like keys always enumerate in ascending order, whatever order they were first seen in. `Map.groupBy` keeps insertion order and real key types, and groups by identity, so an object like `{ label, max }` can be the bucket key.
- **`04-playlist.tsx`**: the manual order is the only state. The visible list is `sortTracks(tracks, sort)` and then `Map.groupBy` by genre, recomputed on each render, so clearing the sort brings the user's order back. Headers are buttons inside `<th aria-sort>` that cycle ascending → descending → off. Move buttons swap with the neighbour in the *visible* group, use `aria-disabled` so focus survives at the edges, and focus is restored after the keyed row is moved in the DOM. A `role="status"` region announces sorts and moves. The moved-row highlight fades and stays still under `prefers-reduced-motion`.

## What I practiced

- **Returning the same reference on purpose.** I used to think of immutability as "always make a copy". The reducer helpers make a copy only when something changed and otherwise return the input, so `useReducer` and `React.memo` can skip work.
- **Keeping derived order out of state.** Storing the sorted list was what made my old table lose the manual order. Now state holds one canonical array, and sorting and grouping are cheap copies made during render.
- **Reading the `groupBy` types.** `Partial<Record<…>>` and the integer-key ordering rule both surprised me. In UI code that has to show empty sections or a fixed order, I now reach for `Map.groupBy` plus an explicit key list.

## Run

```bash
npm install
npm run examples   # runs 01–04 with tsx; each file prints what it demonstrates
npm run typecheck  # strict tsc
```

Expected output is written under each `console.log` as `// →` comments (Node 22: `toSorted` needs Node 20+, `groupBy` needs Node 21+). Example 04 server-renders the table in its initial state. To try it interactively, drop `Playlist` and its `css` string into any React 19 app (e.g. a Vite project like [001](../001-haunted-focus-timer)).
