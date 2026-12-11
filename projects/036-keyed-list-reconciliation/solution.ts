/**
 * Keyed list reconciliation: given the keys of the children currently on
 * screen and the keys the next render wants, produce the smallest set of
 * DOM-style operations (insert, move, remove) that turns one into the other.
 *
 * Same idea as the keyed children diff in Vue 3, Inferno and ivi:
 * trim the common prefix and suffix, then keep the longest run of nodes that
 * are already in the right relative order and move only the rest.
 */

/**
 * Indices of one longest strictly increasing subsequence of `seq`.
 * Entries below 0 are treated as holes (new nodes with no old position)
 * and never take part. Returned indices are ascending.
 *
 * Patience sorting with predecessor links: O(n log n) time, O(n) space.
 */
export function longestIncreasingSubsequence(seq: readonly number[]): number[] {
  // tails[len] = index into seq of the smallest tail of any increasing
  // subsequence of length len + 1 seen so far.
  const tails: number[] = [];
  // prev[i] = index of the element before seq[i] in the best run ending at i.
  const prev = new Array<number>(seq.length).fill(-1);

  for (let i = 0; i < seq.length; i++) {
    const value = seq[i]!;
    if (value < 0) continue;

    // First tail whose value is >= value (strictly increasing, so equal
    // values replace rather than extend).
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (seq[tails[mid]!]! < value) lo = mid + 1;
      else hi = mid;
    }

    if (lo > 0) prev[i] = tails[lo - 1]!;
    tails[lo] = i;
  }

  const result = new Array<number>(tails.length);
  let k = tails.length > 0 ? tails[tails.length - 1]! : -1;
  for (let i = tails.length - 1; i >= 0; i--) {
    result[i] = k;
    k = prev[k]!;
  }
  return result;
}

/**
 * One step of a patch. `before` is the key of the node to insert in front of,
 * or `null` to append at the end, exactly like `parent.insertBefore(node, ref)`.
 * Applied in order, the steps turn `prev` into `next`.
 */
export type Op<K> =
  | { type: "remove"; key: K }
  | { type: "insert"; key: K; before: K | null }
  | { type: "move"; key: K; before: K | null };

export interface PatchStats {
  /** Nodes present in both lists that were not touched. */
  kept: number;
  moved: number;
  inserted: number;
  removed: number;
}

export interface Patch<K> {
  ops: Op<K>[];
  stats: PatchStats;
}

function assertUnique<K>(keys: readonly K[], name: string): void {
  const seen = new Set<K>();
  for (const key of keys) {
    if (seen.has(key)) {
      throw new Error(`Duplicate key ${String(key)} in ${name}`);
    }
    seen.add(key);
  }
}

/**
 * Diffs two keyed lists. Removals come first, then moves and inserts from
 * right to left, so every `before` anchor is already in its final place when
 * an op refers to it.
 *
 * The number of moves is minimal: every node outside one longest increasing
 * subsequence of old positions has to move, and no other node does.
 */
export function reconcile<K>(prev: readonly K[], next: readonly K[]): Patch<K> {
  assertUnique(prev, "prev");
  assertUnique(next, "next");

  const ops: Op<K>[] = [];
  const stats: PatchStats = { kept: 0, moved: 0, inserted: 0, removed: 0 };

  // 1. Common prefix.
  let start = 0;
  let prevEnd = prev.length - 1;
  let nextEnd = next.length - 1;
  while (start <= prevEnd && start <= nextEnd && prev[start] === next[start]) {
    start++;
  }

  // 2. Common suffix.
  while (start <= prevEnd && start <= nextEnd && prev[prevEnd] === next[nextEnd]) {
    prevEnd--;
    nextEnd--;
  }
  stats.kept = start + (prev.length - 1 - prevEnd);

  const anchorAfter = (j: number): K | null => (j + 1 < next.length ? next[j + 1]! : null);

  // 3. Old middle used up: everything left in the new middle is an insert.
  if (start > prevEnd) {
    for (let j = nextEnd; j >= start; j--) {
      ops.push({ type: "insert", key: next[j]!, before: anchorAfter(j) });
      stats.inserted++;
    }
    return { ops, stats };
  }

  // 4. New middle used up: everything left in the old middle goes.
  if (start > nextEnd) {
    for (let i = start; i <= prevEnd; i++) {
      ops.push({ type: "remove", key: prev[i]! });
      stats.removed++;
    }
    return { ops, stats };
  }

  // 5. General case. Map each new key to its index in the new middle.
  const nextIndex = new Map<K, number>();
  for (let j = start; j <= nextEnd; j++) nextIndex.set(next[j]!, j - start);

  // oldIndexOf[j] = position in prev of the node that ends up at
  // next[start + j], or -1 if that node is new.
  const middleLength = nextEnd - start + 1;
  const oldIndexOf = new Array<number>(middleLength).fill(-1);
  let needsMoves = false;
  let lastPlaced = -1;

  for (let i = start; i <= prevEnd; i++) {
    const key = prev[i]!;
    const j = nextIndex.get(key);
    if (j === undefined) {
      ops.push({ type: "remove", key });
      stats.removed++;
      continue;
    }
    oldIndexOf[j] = i;
    // Walking prev in order, the new positions only ever go up unless
    // something was reordered. If they never drop, nothing moves and the
    // LIS can be skipped entirely.
    if (j < lastPlaced) needsMoves = true;
    else lastPlaced = j;
  }

  const stable = needsMoves ? longestIncreasingSubsequence(oldIndexOf) : [];
  let s = stable.length - 1;

  for (let j = middleLength - 1; j >= 0; j--) {
    const position = start + j;
    const key = next[position]!;
    const before = anchorAfter(position);

    if (oldIndexOf[j] === -1) {
      ops.push({ type: "insert", key, before });
      stats.inserted++;
    } else if (needsMoves && (s < 0 || stable[s] !== j)) {
      ops.push({ type: "move", key, before });
      stats.moved++;
    } else {
      stats.kept++;
      if (needsMoves) s--;
    }
  }

  return { ops, stats };
}

/**
 * Applies ops to a copy of `list`, the way a renderer would apply them to a
 * parent element's children. Useful for tests and for previewing a patch.
 */
export function applyPatch<K>(list: readonly K[], ops: readonly Op<K>[]): K[] {
  const out = [...list];

  const indexOrThrow = (key: K): number => {
    const index = out.indexOf(key);
    if (index === -1) throw new Error(`Key ${String(key)} is not in the list`);
    return index;
  };
  const insertAt = (key: K, before: K | null) => {
    if (before === null) out.push(key);
    else out.splice(indexOrThrow(before), 0, key);
  };

  for (const op of ops) {
    switch (op.type) {
      case "remove":
        out.splice(indexOrThrow(op.key), 1);
        break;
      case "insert":
        if (out.includes(op.key)) throw new Error(`Key ${String(op.key)} is already in the list`);
        insertAt(op.key, op.before);
        break;
      case "move":
        out.splice(indexOrThrow(op.key), 1);
        insertAt(op.key, op.before);
        break;
    }
  }
  return out;
}
