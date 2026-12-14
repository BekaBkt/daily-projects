// 01 · `.sort()` sorts in place, and in React that is two bugs at once.
//
// It mutates whatever array you call it on (props, state, a memoized value),
// and it returns that same reference, so a setState with the "new" array is
// skipped by React's Object.is bailout. ES2023's change-array-by-copy methods
// (toSorted, toReversed, toSpliced, with) return a new array and leave the
// original alone.
import { compareBy, playlist, type Track } from "./_playlist";

// React bails out of a state update when Object.is(prev, next) is true. This is
// the same check, so it shows whether a setState would re-render.
const wouldRerender = (prev: unknown, next: unknown) => !Object.is(prev, next);
const titles = (tracks: readonly Track[]) => tracks.map((t) => t.title).join(", ");

// 1. The old bug: sorting state in place. `readonly Track[]` would reject this
//    at compile time, which is why the helpers take readonly arrays; the cast
//    stands in for the many codebases that type state as plain `Track[]`.
const state = [...playlist] as Track[];
const sortedInPlace = state.sort(compareBy("title"));
console.log(sortedInPlace === state, wouldRerender(state, sortedInPlace));
// → true false   (same array: React skips the update, the table doesn't change)
console.log(titles(state));
// → Almaty Lights, Bosphorus, Night Drive, Steppe Wind, Track 2, Track 10
//   (…but the "previous" state was rewritten too, so undo has nothing to go back to)

// 2. The usual fix was `[...arr].sort()`. toSorted says the same thing directly.
const original = playlist;
const byTitle = original.toSorted(compareBy("title"));
console.log(wouldRerender(original, byTitle), titles(original));
// → true Night Drive, Steppe Wind, Track 10, Track 2, Almaty Lights, Bosphorus

// 3. Stability matters for "sort by artist": equal artists keep playlist order.
console.log(titles(original.toSorted(compareBy("artist"))));
// → Track 10, Track 2, Night Drive, Almaty Lights, Steppe Wind, Bosphorus

// 4. toReversed is not "descending". It also flips the ties, so the two
//    Émile Laurent tracks swap. A flipped comparator keeps them in order.
const byArtist = original.toSorted(compareBy("artist"));
const artistDesc = (a: Track, b: Track) => compareBy("artist")(b, a);
console.log(titles(byArtist.toReversed()));
// → Bosphorus, Steppe Wind, Almaty Lights, Night Drive, Track 2, Track 10
console.log(titles(original.toSorted(artistDesc)));
// → Steppe Wind, Bosphorus, Night Drive, Almaty Lights, Track 10, Track 2

// 5. The copy methods never leave holes: empty slots come back as undefined.
//    (sort() would move holes to the end and keep them as holes.)
// eslint-disable-next-line no-sparse-arrays
const sparse = [3, , 1];
console.log(sparse.toSorted(), 1 in sparse.toSorted());
// → [ 1, 3, undefined ] true

// 6. Typed arrays have them too (minus toSpliced). Array-likes such as a
//    NodeList or `arguments` don't, but the generic call works on them.
console.log(new Uint8Array([3, 1, 2]).toSorted());
// → Uint8Array(3) [ 1, 2, 3 ]
const arrayLike = { length: 3, 0: "c", 1: "a", 2: "b" };
console.log(Array.prototype.toSorted.call(arrayLike));
// → [ 'a', 'b', 'c' ]
