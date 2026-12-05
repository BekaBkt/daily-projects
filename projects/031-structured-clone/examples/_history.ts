// A bounded undo/redo history that stores structuredClone snapshots.
//
// Two rules make it safe to hand snapshots out:
// 1. Clone on the way in, so later mutations by the caller can't reach
//    into the history.
// 2. Deep-freeze the stored copy, so code that receives a snapshot can't
//    mutate it in place either. (Cloning a frozen object gives back an
//    unfrozen one, so freezing has to happen after the clone, see 02.)
//
// Reads are free: no clone on the way out, the frozen object is shared.

export type DeepReadonly<T> = T extends (infer U)[]
  ? readonly DeepReadonly<U>[]
  : T extends Map<infer K, infer V>
    ? ReadonlyMap<K, DeepReadonly<V>>
    : T extends Set<infer U>
      ? ReadonlySet<DeepReadonly<U>>
      : T extends Date
        ? T
        : T extends object
          ? { readonly [P in keyof T]: DeepReadonly<T[P]> }
          : T;

export type HistoryState<T> = {
  readonly past: readonly DeepReadonly<T>[];
  readonly present: DeepReadonly<T>;
  readonly future: readonly DeepReadonly<T>[];
};

// Object.freeze doesn't stop Map#set or Set#add, so collections are left as
// they are (the DeepReadonly type still hides their mutators). Plain objects
// and arrays are frozen all the way down.
function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value !== "object" || value === null || seen.has(value)) return value;
  seen.add(value);
  if (value instanceof Map) {
    for (const entry of value.values()) deepFreeze(entry, seen);
  } else if (value instanceof Set) {
    for (const entry of value) deepFreeze(entry, seen);
  } else if (!ArrayBuffer.isView(value)) {
    // Typed arrays can't be frozen while they have elements.
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key], seen);
    Object.freeze(value);
  }
  return value;
}

export function snapshot<T>(value: T | DeepReadonly<T>): DeepReadonly<T> {
  return deepFreeze(structuredClone(value)) as DeepReadonly<T>;
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return { past: [], present: snapshot(initial), future: [] };
}

// `next` may be a fresh object or a mutated working copy; either way it is
// cloned, so the caller keeps full ownership of what it passed in.
export function commit<T>(history: HistoryState<T>, next: T, limit = 50): HistoryState<T> {
  const past = [...history.past, history.present];
  return {
    past: past.length > limit ? past.slice(past.length - limit) : past,
    present: snapshot(next),
    future: [], // a new edit after undo discards the redo branch
  };
}

// Swap the present without adding an undo step. Used to coalesce a burst of
// edits (dragging a color picker, typing a name) into one entry.
export function replace<T>(history: HistoryState<T>, next: T): HistoryState<T> {
  return { past: history.past, present: snapshot(next), future: [] };
}

export function undo<T>(history: HistoryState<T>): HistoryState<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redo<T>(history: HistoryState<T>): HistoryState<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest };
}

// An editable working copy of the present snapshot. This is the one place
// the history clones on the way out: mutate the draft freely, then commit it.
export function draftOf<T>(history: HistoryState<T>): T {
  return structuredClone(history.present) as T;
}
