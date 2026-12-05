// 04 · Undo/redo with snapshots: why clone, why freeze, and what it costs.
import { commit, createHistory, draftOf, redo, undo } from "./_history";

type Board = {
  name: string;
  updatedAt: Date;
  cards: { id: number; text: string; labels: Set<string> }[];
};

// The bug this replaces. A naive history pushes the *same* object every time,
// so all entries are the current state and undo does nothing visible.
{
  const state: Board = { name: "Sprint", updatedAt: new Date(0), cards: [] };
  const naive: Board[] = [];
  naive.push(state);
  state.cards.push({ id: 1, text: "Write docs", labels: new Set() });
  naive.push(state);
  console.log(naive[0] === naive[1], naive[0]!.cards.length);
  // → true 1   ← "before" already contains the card
}

// With snapshots each entry is its own frozen copy, Date and Set included
// (the JSON version would turn the Set into {} and the Date into a string).
let history = createHistory<Board>({ name: "Sprint", updatedAt: new Date(0), cards: [] });

let draft = draftOf(history);
draft.cards.push({ id: 1, text: "Write docs", labels: new Set(["docs"]) });
history = commit(history, draft);

draft = draftOf(history);
draft.cards[0]!.labels.add("p1");
draft.cards.push({ id: 2, text: "Ship it", labels: new Set() });
draft.updatedAt = new Date("2026-12-05T12:00:00Z");
history = commit(history, draft);

// The caller still holds `draft`. Mutating it after commit can't reach the
// stored snapshot because commit cloned it.
draft.cards.length = 0;
console.log(history.present.cards.length, [...history.present.cards[0]!.labels]);
// → 2 [ 'docs', 'p1' ]

// Snapshots are frozen, so accidental in-place edits fail loudly in strict
// mode (ES modules are always strict) instead of corrupting the past.
try {
  (history.present.cards as unknown as Board["cards"]).pop();
} catch (error) {
  console.log((error as Error).name);
}
// → TypeError

history = undo(history);
console.log(history.present.cards.map((card) => card.text), [...history.present.cards[0]!.labels]);
// → [ 'Write docs' ] [ 'docs' ]
history = undo(history);
history = undo(history); // nothing left: returns the same object
console.log(history.present.cards.length, history.past.length, history.future.length);
// → 0 0 2
history = redo(history);
console.log(history.present.cards.length, history.present.updatedAt.getTime());
// → 1 0

// A new edit after undo drops the redo branch, like every editor does.
history = commit(history, { ...draftOf(history), name: "Sprint 2" });
console.log(history.present.name, history.future.length);
// → Sprint 2 0

// The cost. Full snapshots are O(size of state) per commit, in time and in
// memory. Measure before reaching for patches or structural sharing: for a
// form, a board or a small canvas this is microseconds.
const bigBoard: Board = {
  name: "Backlog",
  updatedAt: new Date(),
  cards: Array.from({ length: 1_000 }, (_, id) => ({ id, text: `Card ${id}`, labels: new Set(["a", "b"]) })),
};
let bigHistory = createHistory(bigBoard);
const start = performance.now();
for (let i = 0; i < 100; i += 1) bigHistory = commit(bigHistory, bigBoard, 50);
const perCommit = (performance.now() - start) / 100;
console.log(bigHistory.past.length, perCommit < 50 ? "under 50ms per commit" : `${perCommit.toFixed(1)}ms per commit`);
// → 50 under 50ms per commit   (about 1–2ms on my laptop for 1,000 cards)
