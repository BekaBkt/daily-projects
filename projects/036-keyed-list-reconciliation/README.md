# 036 · Keyed List Reconciliation

**Type:** Algorithm · **Stack:** TypeScript (strict), Vitest · **Date:** 2026-12-11

When a list re-renders with `key`s, the framework has the keys on screen and the keys it wants, and has to turn one into the other with as few DOM operations as possible. Moving a node is not free: it can restart CSS transitions, drop focus, reset an iframe or a playing video, and cost layout. This project implements the keyed children diff used by Vue 3, Inferno and ivi with no dependencies. `reconcile(prev, next)` returns a list of `remove`, `insert` and `move` ops with `insertBefore`-style anchors, and `applyPatch` replays them on an array, which is how the tests prove each patch is correct.

```
prev   a b │ c d e f │ g          1. trim the shared prefix and suffix
next   a b │ e c d x │ g

old positions of next's middle:     e→4  c→2  d→3  x→new
longest increasing run:                  c    d          ← stay put
everything else:                    f is removed, e moves, x is inserted
```

## Approach

1. **Validate.** Duplicate keys in either list throw: with duplicates there is no single right answer, and frameworks warn about it for the same reason.
2. **Trim** the common prefix and suffix. Appends, prepends and edits at one end never get past this step.
3. **Shortcuts.** If one middle is empty, the other is all inserts or all removes.
4. **Index** the new middle by key, then walk the old middle once: keys that are gone become `remove` ops, the rest fill `oldIndexOf[j]`, the old position of the node that ends up at new slot `j` (`-1` for new nodes). If the new slots only ever go up during this walk, nothing was reordered.
5. **Keep the longest increasing subsequence** of `oldIndexOf`. Those nodes are already in the right relative order, so they stay where they are.
6. **Walk the new middle right to left.** New nodes are inserted, nodes outside the LIS are moved, each before the node to its right, which is already in its final place.

## Key points

- **Fewest moves.** Any set of nodes left untouched must already be in order, which makes it an increasing subsequence of old positions. The longest one leaves the fewest nodes to move. The random tests check `moved` against a quadratic LIS on 500 lists, and that dragging one item in a list of 50 always gives exactly one op.
- **Right to left.** Going backwards means every `before` anchor is either in the trimmed suffix or was placed one step earlier. Going forwards would need anchors that have not been placed yet.
- **Removes first.** Dropping gone nodes before any move keeps them from being used as anchors and makes the ops valid for a real `parentNode.insertBefore` loop.
- **LIS with holes.** New nodes have no old position, so `-1` entries are skipped rather than filtered out first, keeping the returned indices aligned with the new slots.
- **Skipping the LIS.** The "did any slot go down" flag means lists that only gained or lost items never pay for the LIS.
- **Moves are counted, not inferred.** `stats` reports kept, moved, inserted and removed nodes, so a caller can decide, for example, to skip FLIP animations for nodes that were never touched.

## Complexity

n = items in the longer list, m = items in the middle after trimming.

| Step | Time | Space |
| --- | --- | --- |
| Duplicate check | O(n) | O(n) |
| Prefix and suffix trim | O(n) | O(1) |
| Index and removals | O(m) | O(m) |
| LIS (patience sorting with predecessor links) | O(m log m) | O(m) |
| `reconcile` total | O(n + m log m) | O(n) |
| `applyPatch` (testing helper, array splices) | O(ops · n) | O(n) |

Fully shuffling 10,000 keys takes about 2.5 ms in Node, moving one of them about 1.7 ms, most of it the duplicate check and the key map.

## What I practiced

- **Seeing the LIS hiding in a UI problem.** I knew "keep the longest increasing subsequence" as a line from the Vue source. Writing the proof that untouched nodes must form an increasing run of old positions is what made it click, and it turned straight into the random test that checks the move count is minimal.
- **O(n log n) LIS that returns indices, not a length.** The textbook version only gives the length. Keeping a predecessor link per element and walking back from the last tail recovers the actual run, and treating `-1` as a hole kept it in step with the new slots without building a filtered copy.
- **Testing a patch by replaying it.** Asserting exact op lists only made sense for tiny cases. For everything else `applyPatch(prev, ops)` must equal `next`, so the stats tests only need to pin counts. When my hand-written count for a mixed case failed while the replay passed, working it through showed the four surviving nodes were fully reversed, so the code was right and my expectation was not.

## How to run

```bash
npm install
npm test           # vitest run
npm run typecheck  # strict tsc over solution and tests
```

```ts
import { reconcile } from "./solution";

function renderList(
  parent: HTMLElement,
  nodes: Map<string, HTMLElement>,
  next: string[],
  create: (key: string) => HTMLElement,
) {
  const prev = [...parent.children].map((el) => (el as HTMLElement).dataset.key!);
  const nodeFor = (key: string | null) => (key === null ? null : nodes.get(key)!);

  for (const op of reconcile(prev, next).ops) {
    if (op.type === "remove") {
      nodes.get(op.key)!.remove();
      nodes.delete(op.key);
    } else {
      if (op.type === "insert") nodes.set(op.key, create(op.key));
      parent.insertBefore(nodes.get(op.key)!, nodeFor(op.before));
    }
  }
}
```
