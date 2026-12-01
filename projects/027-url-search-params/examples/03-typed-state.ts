// 03 · Treat the query string as typed, validated state.
//
// A product list keeps its filters in the URL so they survive reloads,
// can be shared, and work with Back. The URL is user input, so every
// param needs parsing with a fallback, not `as` casts.
import { readParams, writeParams } from "./_params";
import { productFields, type ProductQuery } from "./_product-query";

// _product-query.ts:
//   q: field(text, ""),
//   page: field(int({ min: 1, max: 500 }), 1),
//   sort: field(oneOf(["relevance", "price-asc", "price-desc"]), "relevance"),
//   tag: field(list, []),
//   inStock: field(flag, false),
//
// ProductQuery is inferred from it:
//   { q: string; page: number; sort: "relevance" | "price-asc" | "price-desc"; tag: string[]; inStock: boolean }

// A hand-edited URL: bad page, unknown sort, a duplicate and an empty tag,
// plus a tracking param the app doesn't own.
const messy = new URLSearchParams("?page=abc&sort=cheap&tag=red&tag=red&tag=&inStock=1&utm_source=mail");
console.log(readParams(productFields, messy));
// → { q: '', page: 1, sort: 'relevance', tag: [ 'red' ], inStock: true }

// Things that look numeric but aren't what a user meant.
const pages = ["", "0", "2", "1e3", "3.5", "999", " 4"].map(
  (raw) => readParams(productFields, new URLSearchParams({ page: raw })).page,
);
console.log(pages.join(" "));
// → 1 1 2 1 1 1 1

// Writing: changing a filter resets the page. Defaults are dropped from the
// URL; utm_source is kept.
const current = new URLSearchParams("q=lamp&page=3&utm_source=mail");
const next = writeParams(productFields, current, { sort: "price-asc", page: 1 });
console.log(next.toString());
// → q=lamp&utm_source=mail&sort=price-asc

// Back to defaults gives back the original "clean" URL.
const cleared = writeParams(productFields, next, { q: "", sort: "relevance", tag: [] });
console.log(JSON.stringify(cleared.toString()));
// → "utm_source=mail"

// Lists become repeated keys, deduped.
console.log(writeParams(productFields, new URLSearchParams(), { tag: ["wood", "oak", "wood"] }).toString());
// → tag=wood&tag=oak

// Round trip: read(write(state)) is the same state for any valid state.
const state: ProductQuery = { q: "desk lamp", page: 4, sort: "price-desc", tag: ["brass"], inStock: true };
const roundTrip = readParams(productFields, writeParams(productFields, new URLSearchParams(), state));
console.log(JSON.stringify(roundTrip) === JSON.stringify(state));
// → true
