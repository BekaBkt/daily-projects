# 027 · URL State with URLSearchParams

**Type:** TIL · **Stack:** TypeScript, React 19, Node 22 (`tsx`) · **Date:** 2026-12-01

Filters, sort order and the current page belong in the URL: then reload, a shared link and the Back button all work without extra code. I kept building those URLs with template strings and reading them with `Object.fromEntries`, and kept shipping small bugs (lost repeated keys, `+` in values, a search box where Back deleted one letter at a time). These examples go through what `URL` and `URLSearchParams` actually do, then build a typed query-string schema and a router-free `useUrlState` hook on top of `useSyncExternalStore`.

## Key points

- **`01-parsing.ts`**: `new URL(input, base)` resolves like `<a href>`, and the trailing slash on the base decides whether `api/items` lands under `/v1/`. Normalization (case, default port, dot segments), `URL.canParse` / `URL.parse` instead of try/catch, editing `search` and `hash` as properties, and a `safeHref` that checks the parsed `protocol` because `"java\tscript:"` still parses as `javascript:`.
- **`02-search-params.ts`**: form encoding: `+` and `%20` both read as a space, `toString()` writes `+`, and touching `url.searchParams` re-serializes the whole query. Repeated keys with `getAll`, `Object.fromEntries` keeping only the last duplicate, `has` / `delete` with a value, `""` vs `null`, and `sort()` for stable cache keys.
- **`03-typed-state.ts`** + **`_params.ts`**: a codec per param (`text`, `int`, `oneOf`, `flag`, `list`) with a fallback. Reading never throws (`?page=abc` → 1, `?sort=cheap` → default), writing drops defaults and keeps params the app doesn't own (`utm_source`). The state type is inferred from the schema, including the `sort` union.
- **`04-history.ts`** + **`_url-store.ts`**: an external store over `location.search`. `pushState` doesn't fire `popstate`, so the store notifies itself after navigating; the snapshot is a string so `useSyncExternalStore` can compare it. Typing uses `replace`, discrete choices use `push`, and a no-op navigation adds no history entry. Runs in Node with an in-memory `window`.
- **`05-product-filters.tsx`**: `useUrlState(store, fields)` and a product list with search, sort, tag checkboxes, "in stock only" and pagination, with no `useState` copy of the filters. Native controls, a `role="search"` form, a `role="status"` result count, a pagination `nav`, visible focus rings, and a fade-in that is off under `prefers-reduced-motion`. Server-renders a shared link.

## What I practiced

- **The URL is user input, so parse it like user input.** Every param goes through a codec with a fallback, and the `<select>` value goes through the same codec instead of an `as` cast. Old bookmarks and hand-edited links now land on a valid page instead of a blank list.
- **One source of truth means no syncing.** Keeping filters in `useState` and mirroring them to the URL was where my Back-button bugs came from. Reading them from `location.search` with `useSyncExternalStore` removed the effect entirely, and `update` reads the live URL so two patches in one handler don't overwrite each other.
- **Normalize where you use a value, not where you store it.** My first `text` codec trimmed values, which made the controlled search input eat the space between two words. Trimming moved to the filter.

## Run

```bash
npm install
npm run examples   # runs 01–05 with tsx; each file prints what it demonstrates
npm run typecheck  # strict tsc
```

Expected output is written under each `console.log` as `// →` comments (Node 22). `URL.parse` needs Node 22+, Chrome 126+, Firefox 126+ or Safari 18+; `has` / `delete` with a value need Chrome 117+, Firefox 115+ or Safari 17+.
