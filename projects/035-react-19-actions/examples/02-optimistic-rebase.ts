// 02 · useOptimistic rebases instead of rolling back.
//
// My old optimistic pattern: copy the list, push the new item, and on error
// restore the copy. That restore is a time machine: anything that arrived
// while the request was in flight gets erased with it. useOptimistic never
// stores "the list plus my item". It stores the pending value and recomputes
// on every render, which is why its update function has to be pure.
import { createOptimisticModel } from "./_optimistic";

type Item = { id: string; body: string; pending?: true };
const show = (items: Item[]) => items.map((i) => (i.pending ? `${i.body} (sending)` : i.body)).join(" | ");

// --- the snapshot-and-restore way -------------------------------------------
let list: Item[] = [{ id: "c1", body: "Shipping Friday?" }];
const backup = list;
list = [...list, { id: "temp", body: "Thursday?", pending: true }]; // optimistic
list = [...list, { id: "c2", body: "Friday is fine" }]; // a teammate's comment arrives over the socket
list = backup; // our request failed → restore
console.log(show(list));
// → Shipping Friday?        ← the teammate's comment is gone until a refetch

// --- the useOptimistic way ---------------------------------------------------
const append = (items: Item[], item: Item) => [...items, item];
const thread = createOptimisticModel<Item[], Item>([{ id: "c1", body: "Shipping Friday?" }], append);

const settle = thread.add({ id: "temp", body: "Thursday?", pending: true });
console.log(show(thread.read()));
// → Shipping Friday? | Thursday? (sending)

thread.setBase([
  { id: "c1", body: "Shipping Friday?" },
  { id: "c2", body: "Friday is fine" },
]);
console.log(show(thread.read()));
// → Shipping Friday? | Friday is fine | Thursday? (sending)
//   The pending item was replayed on the new base, so it stays last.

settle(); // the request failed: the action ends without adding to base
console.log(show(thread.read()));
// → Shipping Friday? | Friday is fine

// On success the action returns the saved comment as new state *before* its
// optimistic value is dropped, so there's no flicker between the two.
const settle2 = thread.add({ id: "temp2", body: "Thursday?", pending: true });
thread.setBase([...thread.read().filter((i) => !i.pending), { id: "c3", body: "Thursday?" }]);
settle2();
console.log(show(thread.read()));
// → Shipping Friday? | Friday is fine | Thursday?

// The update function runs again on every rebase (and twice in StrictMode).
// Side effects inside it, or a `Date.now()` id generated there, break that:
let calls = 0;
const counted = createOptimisticModel<number, number>(0, (n, by) => (calls++, n + by));
counted.add(1);
counted.setBase(10);
counted.read();
counted.read();
console.log(calls);
// → 2   one replay per read; build the optimistic item before calling addOptimistic
