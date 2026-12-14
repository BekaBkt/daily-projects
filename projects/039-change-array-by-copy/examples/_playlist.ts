// Pure list helpers for the examples. Every function takes a readonly array
// and returns a new one, so TypeScript rejects `.sort()` or `.splice()` on the
// input and React always sees a fresh reference when something changed.

export type Track = {
  id: string;
  title: string;
  artist: string;
  genre: string;
  seconds: number;
};

export type SortKey = "title" | "artist" | "seconds";
export type SortDirection = "ascending" | "descending";
export type Sort = { key: SortKey; direction: SortDirection } | null;

// One collator for every compare: locale-aware ("Émile" sorts with "E") and
// numeric ("Track 2" before "Track 10"). Creating it once is much cheaper than
// calling localeCompare inside the comparator.
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function compareBy(key: SortKey): (a: Track, b: Track) => number {
  return key === "seconds" ? (a, b) => a.seconds - b.seconds : (a, b) => collator.compare(a[key], b[key]);
}

/**
 * Sorted copy for display. `toSorted` is stable, so tracks with equal keys keep
 * their manual playlist order, and descending is a flipped comparator rather
 * than `toReversed()`, which would also reverse those ties.
 */
export function sortTracks(tracks: readonly Track[], sort: Sort): readonly Track[] {
  if (!sort) return tracks;
  const compare = compareBy(sort.key);
  return tracks.toSorted(sort.direction === "ascending" ? compare : (a, b) => compare(b, a));
}

/** Moves one item to `to`, clamped to the list bounds. Same array back if nothing moves. */
export function moveItem<T>(items: readonly T[], from: number, to: number): readonly T[] {
  const target = Math.max(0, Math.min(items.length - 1, to));
  if (from === target || from < 0 || from >= items.length) return items;
  const item = items[from] as T;
  return items.toSpliced(from, 1).toSpliced(target, 0, item);
}

/** Replaces the item with a matching id. `with` throws RangeError on -1 instead of growing the array. */
export function updateById<T extends { id: string }>(items: readonly T[], id: string, patch: Partial<T>): readonly T[] {
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return items;
  return items.with(index, { ...items[index], ...patch } as T);
}

export function removeById<T extends { id: string }>(items: readonly T[], id: string): readonly T[] {
  const index = items.findIndex((item) => item.id === id);
  return index === -1 ? items : items.toSpliced(index, 1);
}

export const formatDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export const playlist: readonly Track[] = [
  { id: "t1", title: "Night Drive", artist: "Neon Saksaul", genre: "Pop", seconds: 214 },
  { id: "t2", title: "Steppe Wind", artist: "Steppe Static", genre: "Rock", seconds: 251 },
  { id: "t3", title: "Track 10", artist: "Émile Laurent", genre: "Electronic", seconds: 187 },
  { id: "t4", title: "Track 2", artist: "Émile Laurent", genre: "Electronic", seconds: 199 },
  { id: "t5", title: "Almaty Lights", artist: "Neon Saksaul", genre: "Pop", seconds: 263 },
  { id: "t6", title: "Bosphorus", artist: "Steppe Static", genre: "Rock", seconds: 232 },
];
