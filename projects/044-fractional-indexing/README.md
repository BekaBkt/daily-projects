# 044 · Fractional Indexing

**Type:** Algorithm · **Stack:** TypeScript (strict), Vitest · **Date:** 2026-12-20

A drag-and-drop list that stores `position: 0, 1, 2…` has to rewrite every row after the drop. With fractional indexing each row stores a string key instead, and moving a row only means finding a new key between its two new neighbours. This project implements the keys with no dependencies: `keyBetween(before, after)` for one insert, `keysBetween(before, after, count)` for pasting many rows, and `moveItem(items, from, to)`, which returns exactly the rows to save after a drop.

```
A  a0              A  a0
B  a1              D  a0V   <- the only row written
C  a2      drag    B  a1
D  a3     D up     C  a2
```

## Approach

A key is an integer part followed by an optional fraction, written in base 62 with the digits in ASCII order (`0-9A-Za-z`), so plain string comparison is numeric comparison.

1. **Integer part.** The first letter stores its length: `a5` has one digit, `b00` two, `c000` three. Longer numbers start with a later letter, so `az` sorts before `b00`. `Z`, `Y`, `X`… do the same downwards for inserts at the top of the list.
2. **Append and prepend** increment or decrement the integer part and drop the fraction.
3. **Insert between** returns the next integer if it fits in the gap. Otherwise it walks both fractions digit by digit, copies the shared prefix, and picks the middle digit at the first place with room.
4. **Bulk insert** bisects the gap: middle key first, then both halves.

## Key points

- **Why not a float?** `(a + b) / 2` runs out of precision after about 53 inserts into the same gap. Strings just get longer.
- **No trailing zeros.** `a1` and `a10` would be the same number but different strings, with nothing between them. `keyBetween` never produces such a key and rejects one as input.
- **Equal keys happen.** Two offline clients inserting into the same gap compute the same key. `compareOrdered` breaks the tie by id so that everyone sees the same order, and `moveItem` gives the rest of the tied run new keys when something is dropped inside it.
- **Compare by code unit.** `"a0".localeCompare("Zz")` puts `a0` first, which is the wrong way round. Sort with `<` in JavaScript and a binary collation in the database (`COLLATE "C"` in Postgres).

## Complexity

L = key length, n = list length, k = number of new keys.

| Operation | Time | Key length |
| --- | --- | --- |
| `keyBetween` | O(L) | at most one or two characters longer than its neighbours |
| n appends or prepends | O(L) each | O(log n): 4 characters after 10,000 |
| n inserts into the same gap | O(L) each | O(n): 169 characters after 1,000 at the front of the gap, 202 at the back |
| `keysBetween` | O(k · L) | O(log k) extra: 1,000 keys between `a0` and `a1` fit in 4 characters |
| `moveItem` | O(n) to copy the list | 1 row written, or the rest of the run if keys are tied |

The same-gap case is the real weakness. If a list is edited that way for long enough, regenerate its keys once with `keysBetween(null, null, n)`.

## What I practiced

- **Encoding order into strings.** Putting the length in the first letter is what makes variable-length numbers sort correctly as text, and it is why appending stays cheap instead of adding a digit every few inserts.
- **Finding the invariant that keeps a function total.** "No trailing zero" looks cosmetic, but it guarantees that there is always a string between two valid keys, so the midpoint loop always terminates.
- **Testing against a simpler model.** `moveItem` is compared with a plain `splice` for every pair of indices, both with unique keys and with all keys equal, which says more than a handful of hand-picked moves.

## How to run

```bash
npm install
npm test           # vitest run
npm run typecheck  # strict tsc over solution and tests
```

```ts
import { compareOrdered, moveItem } from "./solution";

function handleDrop(from: number, to: number) {
  const patches = moveItem(rows, from, to);
  const orders = new Map(patches.map((patch) => [patch.id, patch.order]));

  setRows((current) =>
    current
      .map((row) => ({ ...row, order: orders.get(row.id) ?? row.order }))
      .sort(compareOrdered),
  );
  void saveOrders(patches);
}
```
