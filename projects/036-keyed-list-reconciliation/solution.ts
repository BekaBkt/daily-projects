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
