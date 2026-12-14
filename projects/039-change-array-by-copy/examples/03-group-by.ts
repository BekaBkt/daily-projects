// 03 · Object.groupBy and Map.groupBy replace the hand-written reduce.
//
// Grouping rows for a sectioned list used to be a `reduce` with
// `(acc[key] ??= []).push(item)`. ES2024 ships it as Object.groupBy (string
// keys) and Map.groupBy (any key, by identity). Both are copies: the input is
// not touched and each group is a fresh array, so they fit React state well.
import { formatDuration, playlist, type Track } from "./_playlist";

// 1. Object.groupBy returns a null-prototype object with keys in first-seen order.
const byGenre = Object.groupBy(playlist, (t) => t.genre);
console.log(Object.keys(byGenre), Object.getPrototypeOf(byGenre));
// → [ 'Pop', 'Rock', 'Electronic' ] null
// No prototype means no `byGenre.hasOwnProperty`, and a genre called
// "constructor" or "__proto__" can't collide with Object.prototype.
console.log("toString" in byGenre, Object.hasOwn(byGenre, "Pop"));
// → false true

// 2. The type is Partial<Record<K, T[]>>: a group that got no items is absent,
//    not an empty array. TypeScript makes you handle that.
const genres = ["Pop", "Rock", "Jazz"] as const;
const grouped = Object.groupBy(playlist, (t) => t.genre as (typeof genres)[number]);
for (const genre of genres) {
  const tracks = grouped[genre] ?? [];
  console.log(genre, tracks.length);
}
// → Pop 2
//   Rock 2
//   Jazz 0

// 3. Keys are coerced to strings, and integer-like keys always enumerate in
//    ascending order, whatever order they were first seen in. Longest-first
//    input still comes out 3 before 4. Map.groupBy keeps insertion order and
//    the real number keys.
const longestFirst = playlist.toSorted((a, b) => b.seconds - a.seconds);
const toMinute = (t: Track) => Math.floor(t.seconds / 60);
console.log(Object.keys(Object.groupBy(longestFirst, toMinute)));
// → [ '3', '4' ]
console.log([...Map.groupBy(longestFirst, toMinute).keys()]);
// → [ 4, 3 ]

// 4. Map.groupBy groups by identity, so an object can be the key. Here each
//    track is bucketed under a shared "length band" object that carries its
//    own label and limit, which a string key would have to be parsed back from.
type Band = { label: string; max: number };
const bands: readonly Band[] = [
  { label: "Short", max: 200 },
  { label: "Medium", max: 240 },
  { label: "Long", max: Infinity },
];
const bandFor = (t: Track) => bands.find((b) => t.seconds <= b.max) as Band;
const byBand = Map.groupBy(playlist, bandFor);
for (const [band, tracks] of byBand) {
  const total = tracks.reduce((sum, t) => sum + t.seconds, 0);
  console.log(`${band.label} (≤ ${band.max === Infinity ? "∞" : formatDuration(band.max)}):`, tracks.length, formatDuration(total));
}
// → Medium (≤ 4:00): 2 7:26
//   Long (≤ ∞): 2 8:34
//   Short (≤ 3:20): 2 6:26

// 5. Two-way split is just groupBy with a boolean-ish key. findLast and
//    findLastIndex (ES2023) round out the "search from the end" case.
const { long = [], short = [] } = Object.groupBy(playlist, (t) => (t.seconds > 240 ? "long" : "short"));
console.log(long.map((t) => t.id), short.map((t) => t.id));
// → [ 't2', 't5' ] [ 't1', 't3', 't4', 't6' ]
console.log(playlist.findLast((t) => t.genre === "Pop")?.title, playlist.findLastIndex((t) => t.genre === "Jazz"));
// → Almaty Lights -1
