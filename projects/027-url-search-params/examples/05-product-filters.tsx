// 05 · useUrlState: filters that live in the URL, with no router.
//
// The URL is the only source of truth. No useState copy of the filters, so
// nothing to sync: reload, a shared link, and Back/Forward all just work.
// useSyncExternalStore subscribes to the store from _url-store.ts, the
// snapshot is the `location.search` string, and the typed state is derived
// from it with the schema from 03.
import { useCallback, useId, useMemo, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readParams, writeParams, type Fields, type StateOf } from "./_params";
import { productFields } from "./_product-query";
import { createMemoryWindow, createUrlStore, type NavigateMode, type UrlStore } from "./_url-store";

export function useUrlState<F extends Fields>(store: UrlStore, fields: F, serverSearch = "") {
  const search = useSyncExternalStore(store.subscribe, store.getSearch, () => serverSearch);
  // Parse once per distinct query string, so `state` is referentially stable
  // between unrelated renders and safe to use in effect deps.
  const state = useMemo(() => readParams(fields, new URLSearchParams(search)), [fields, search]);

  const update = useCallback(
    (patch: Partial<StateOf<F>>, mode: NavigateMode = "push") => {
      // Read the live URL, not the `search` from this render: two updates in
      // one event handler must not overwrite each other.
      store.navigate(writeParams(fields, new URLSearchParams(store.getSearch()), patch), mode);
    },
    [store, fields],
  );

  return [state, update] as const;
}

type Product = { id: string; name: string; price: number; tags: string[]; inStock: boolean };

type ProductFiltersProps = {
  store: UrlStore;
  products: readonly Product[];
  pageSize?: number;
  serverSearch?: string;
};

const price = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const sorters = {
  relevance: () => 0,
  "price-asc": (a: Product, b: Product) => a.price - b.price,
  "price-desc": (a: Product, b: Product) => b.price - a.price,
} satisfies Record<StateOf<typeof productFields>["sort"], (a: Product, b: Product) => number>;

export function ProductFilters({ store, products, pageSize = 3, serverSearch }: ProductFiltersProps) {
  const [filters, update] = useUrlState(store, productFields, serverSearch);
  const id = useId();

  const allTags = useMemo(() => [...new Set(products.flatMap((p) => p.tags))].sort(), [products]);

  const needle = filters.q.trim().toLocaleLowerCase();
  const matches = products
    .filter((p) => needle === "" || p.name.toLocaleLowerCase().includes(needle))
    .filter((p) => filters.tag.every((tag) => p.tags.includes(tag)))
    .filter((p) => !filters.inStock || p.inStock)
    .toSorted(sorters[filters.sort]);

  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(filters.page, pageCount); // ?page=40 on a 2-page result shows the last page
  const shown = matches.slice((page - 1) * pageSize, page * pageSize);
  const isFiltered = needle !== "" || filters.tag.length > 0 || filters.inStock || filters.sort !== "relevance";

  // Typing replaces the entry; every other control pushes (see 04).
  const onQuery = (event: ChangeEvent<HTMLInputElement>) => update({ q: event.target.value, page: 1 }, "replace");

  const onSort = (event: ChangeEvent<HTMLSelectElement>) =>
    // Validate the DOM value with the same codec instead of casting it.
    update({ sort: productFields.sort.codec.parse([event.target.value]) ?? "relevance", page: 1 });

  const onTag = (tag: string, checked: boolean) =>
    update({ tag: checked ? [...filters.tag, tag] : filters.tag.filter((t) => t !== tag), page: 1 });

  const clear = () => update({ q: "", tag: [], inStock: false, sort: "relevance", page: 1 });

  return (
    <section className="filters" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Lamps and furniture</h2>

      {/* role="search" landmark; Enter in the field must not reload the page. */}
      <form role="search" onSubmit={(event: FormEvent) => event.preventDefault()}>
        <label htmlFor={`${id}-q`}>Search products</label>
        <input id={`${id}-q`} type="search" value={filters.q} onChange={onQuery} aria-describedby={`${id}-status`} />

        <label htmlFor={`${id}-sort`}>Sort by</label>
        <select id={`${id}-sort`} value={filters.sort} onChange={onSort}>
          <option value="relevance">Relevance</option>
          <option value="price-asc">Price: low to high</option>
          <option value="price-desc">Price: high to low</option>
        </select>

        <fieldset>
          <legend>Tags</legend>
          {allTags.map((tag) => (
            <label key={tag}>
              <input
                type="checkbox"
                checked={filters.tag.includes(tag)}
                onChange={(event) => onTag(tag, event.target.checked)}
              />
              {tag}
            </label>
          ))}
        </fieldset>

        <label>
          <input
            type="checkbox"
            checked={filters.inStock}
            onChange={(event) => update({ inStock: event.target.checked, page: 1 })}
          />
          In stock only
        </label>

        <button type="button" onClick={clear} disabled={!isFiltered && filters.q === ""}>
          Clear filters
        </button>
      </form>

      <p id={`${id}-status`} role="status">
        {matches.length === 0 ? "No products match." : `${matches.length} products, page ${page} of ${pageCount}`}
      </p>

      <ul className="filters__results">
        {shown.map((p) => (
          <li key={p.id}>
            {p.name} <span className="filters__price">{price.format(p.price)}</span>
            {!p.inStock && <span className="filters__badge"> · out of stock</span>}
          </li>
        ))}
      </ul>

      {pageCount > 1 && (
        <nav aria-label="Pagination" className="filters__pages">
          <button type="button" onClick={() => update({ page: page - 1 })} disabled={page === 1}>
            Previous<span className="visually-hidden"> page</span>
          </button>
          <button type="button" onClick={() => update({ page: page + 1 })} disabled={page === pageCount}>
            Next<span className="visually-hidden"> page</span>
          </button>
        </nav>
      )}
    </section>
  );
}

// Native controls give keyboard support (Tab, Space, arrow keys in the
// select) for free; the stylesheet only adds visible focus and keeps the
// results fade out of reduced-motion setups.
export const css = `
.filters :is(input, select, button):focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.filters__results > li { animation: fade-in 150ms ease-out; }
@keyframes fade-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .filters__results > li { animation: none; } }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

const products: Product[] = [
  { id: "p1", name: "Brass desk lamp", price: 89, tags: ["brass", "desk"], inStock: true },
  { id: "p2", name: "Oak floor lamp", price: 149, tags: ["oak", "floor"], inStock: true },
  { id: "p3", name: "Brass wall lamp", price: 64, tags: ["brass", "wall"], inStock: false },
  { id: "p4", name: "Oak side table", price: 120, tags: ["oak"], inStock: true },
  { id: "p5", name: "Linen lamp shade", price: 35, tags: ["linen"], inStock: true },
  { id: "p6", name: "Brass floor lamp", price: 179, tags: ["brass", "floor"], inStock: true },
];

// Server render of a shared link. In a browser you'd pass
// `createUrlStore(window)` and the request's query as `serverSearch`.
// Expected: "brass" checked, sort on "Price: low to high", and
// "3 products, page 1 of 1" listing Brass wall lamp ($64.00, out of stock),
// Brass desk lamp ($89.00), Brass floor lamp ($179.00). No pagination nav.
const win = createMemoryWindow("https://shop.test/products?q=lamp&tag=brass&sort=price-asc");
const store = createUrlStore(win);
const html = renderToStaticMarkup(
  <ProductFilters store={store} products={products} serverSearch={store.getSearch()} />,
);
console.log(html.replaceAll("><", ">\n<"));
