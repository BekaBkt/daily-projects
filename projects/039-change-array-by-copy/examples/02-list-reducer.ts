// 02 · A playlist reducer with no spread-and-slice gymnastics.
//
// Before ES2023, immutable list updates meant `map` with an id check for an
// update, `filter` for a remove, and `[...a.slice(0, i), x, ...a.slice(i)]`
// for an insert. `with(i, x)` and `toSpliced(i, n, ...xs)` are the copying
// versions of `a[i] = x` and `splice`, so each case is one readable call.
import { moveItem, playlist, removeById, updateById, type Track } from "./_playlist";

type Action =
  | { type: "move"; from: number; to: number }
  | { type: "rename"; id: string; title: string }
  | { type: "remove"; id: string }
  | { type: "insert"; at: number; track: Track };

function reducer(state: readonly Track[], action: Action): readonly Track[] {
  switch (action.type) {
    case "move":
      return moveItem(state, action.from, action.to);
    case "rename":
      return updateById(state, action.id, { title: action.title });
    case "remove":
      return removeById(state, action.id);
    case "insert":
      return state.toSpliced(action.at, 0, action.track);
  }
}

const ids = (tracks: readonly Track[]) => tracks.map((t) => t.id).join(" ");

// 1. Each action returns a new array; the input is untouched.
let state = playlist;
const moved = reducer(state, { type: "move", from: 4, to: 0 });
console.log(ids(state), "→", ids(moved));
// → t1 t2 t3 t4 t5 t6 → t5 t1 t2 t3 t4 t6

// 2. A no-op returns the *same* array, so React can bail out of the render.
console.log(reducer(moved, { type: "move", from: 0, to: -3 }) === moved);
// → true   (to is clamped to 0, which is where t5 already is)
console.log(reducer(moved, { type: "remove", id: "nope" }) === moved);
// → true

// 3. Updates only replace the one changed object. Unchanged rows keep their
//    identity, so a React.memo row component skips them.
state = reducer(moved, { type: "rename", id: "t2", title: "Steppe Wind (live)" });
console.log(state[2]?.title, state[1] === moved[1], state[2] === moved[2]);
// → Steppe Wind (live) true false

// 4. Insert and remove in one call each.
state = reducer(state, {
  type: "insert",
  at: 1,
  track: { id: "t7", title: "Interlude", artist: "Steppe Static", genre: "Rock", seconds: 64 },
});
state = reducer(state, { type: "remove", id: "t3" });
console.log(ids(state));
// → t5 t7 t1 t2 t4 t6

// 5. Negative indices count from the end, like at().
console.log(state.with(-1, state[0] as Track).at(-1)?.id);
// → t5

// 6. `with` is stricter than bracket assignment. a[10] = x silently grows the
//    array with holes; a.with(10, x) throws, so an off-by-one is a loud error.
//    The one gap: a findIndex miss is -1, which `with` reads as "last item",
//    so the -1 check in updateById still matters.
const copy = [...state];
copy[10] = state[0] as Track;
console.log(copy.length);
// → 11   (indices 6–9 are holes)
try {
  state.with(10, state[0] as Track);
} catch (error) {
  console.log((error as Error).name, (error as Error).message);
  // → RangeError Invalid index : 10
}
