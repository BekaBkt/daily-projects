// 04 · push vs replace, and why the store notifies itself.
//
// Rule of thumb I settled on:
// - push for discrete choices a user may want to undo with Back
//   (sort, a filter chip, page 2),
// - replace for continuous input (each keystroke in a search box), so Back
//   leaves the page instead of deleting one letter at a time.
import { readParams, writeParams } from "./_params";
import { productFields, type ProductQuery } from "./_product-query";
import { createMemoryWindow, createUrlStore, type NavigateMode } from "./_url-store";

const win = createMemoryWindow("https://shop.test/products#grid");
const store = createUrlStore(win);

let renders = 0;
const unsubscribe = store.subscribe(() => {
  renders += 1;
  const state = readParams(productFields, new URLSearchParams(store.getSearch()));
  console.log(`  render ${renders}: ${store.getSearch() || "(no query)"} → q=${JSON.stringify(state.q)} sort=${state.sort}`);
});

function update(patch: Partial<ProductQuery>, mode: NavigateMode) {
  const current = new URLSearchParams(store.getSearch());
  store.navigate(writeParams(productFields, current, patch), mode);
}

console.log("typing 'oak' with replace:");
for (const q of ["o", "oa", "oak"]) update({ q, page: 1 }, "replace");
// →   render 1: ?q=o → q="o" sort=relevance
// →   render 2: ?q=oa → q="oa" sort=relevance
// →   render 3: ?q=oak → q="oak" sort=relevance

console.log("sort with push:");
update({ sort: "price-asc", page: 1 }, "push");
// →   render 4: ?q=oak&sort=price-asc → q="oak" sort=price-asc

console.log("same sort again (no-op, no entry, no render):");
update({ sort: "price-asc", page: 1 }, "push");

console.log("history entries:", win.history.length, "| hash kept:", win.location.href);
// → history entries: 2 | hash kept: https://shop.test/products?q=oak&sort=price-asc#grid

console.log("Back (fires popstate):");
win.back();
// →   render 5: ?q=oak → q="oak" sort=relevance

// Last listener gone → the popstate listener is removed as well.
unsubscribe();
win.back(); // index is already 0: nothing happens, nothing logs
console.log("renders after unsubscribe:", renders);
// → renders after unsubscribe: 5
