// 01 · `new URL()` is a parser, a resolver and a normalizer.
//
// Building URLs with template strings is how double slashes, missing `?`
// and unencoded spaces end up in production. `new URL(input, base)` does
// the resolution the browser does for <a href>, and the result is always a
// valid, normalized URL (or a TypeError).

const resolve = (input: string, base?: string) => {
  try {
    return new URL(input, base).href;
  } catch (error) {
    return (error as Error).name;
  }
};

// Spaces get encoded, the path is resolved against the base origin.
console.log(resolve("/search?q=a b", "https://shop.test/docs/"));
// → https://shop.test/search?q=a%20b

// Gotcha: the trailing slash on the base decides everything. Without it the
// last segment is treated as a "file" and replaced.
console.log(resolve("api/items", "https://x.test/v1"));
// → https://x.test/api/items
console.log(resolve("api/items", "https://x.test/v1/"));
// → https://x.test/v1/api/items
console.log(resolve("/api/items", "https://x.test/v1/")); // leading slash = from the origin
// → https://x.test/api/items
console.log(resolve("../img.png", "https://x.test/a/b/c"));
// → https://x.test/a/img.png

// A small helper that makes the API base safe either way.
const withSlash = (base: string) => (base.endsWith("/") ? base : `${base}/`);
const apiUrl = (path: string, base = "https://x.test/v1") => new URL(path.replace(/^\//, ""), withSlash(base));
console.log(apiUrl("/items").href, apiUrl("items").href);
// → https://x.test/v1/items https://x.test/v1/items

// Normalization: lowercase scheme and host, default port dropped, dot
// segments removed. Handy for comparing or deduping links.
console.log(resolve("HTTPS://Example.COM:443/a/./b/../c?x#y"));
// → https://example.com/a/c?x#y

// Validation without try/catch: `URL.canParse` (boolean) and `URL.parse`
// (URL | null). A relative path is only valid with a base.
console.log(URL.canParse("/path"), URL.canParse("/path", "https://x.test"), URL.canParse("not a url"));
// → false true false
console.log(URL.parse("nope"), URL.parse("//cdn.test/a.js", "https://x.test")?.href);
// → null https://cdn.test/a.js

// Setting parts is safer than string surgery. An empty search drops the `?`.
const page = new URL("https://x.test/p?q=1#top");
page.search = "";
console.log(page.href);
// → https://x.test/p#top
page.search = "a=1"; // the leading "?" is optional
page.hash = "";
console.log(page.href);
// → https://x.test/p?a=1

// User-supplied links: the parser strips leading whitespace and tabs and
// lowercases the scheme, so a regex on the raw string misses these.
// Check `protocol` on the parsed URL instead.
for (const raw of ["javascript:alert(1)", "  JavaScript:alert(1)", "java\tscript:alert(1)"]) {
  console.log(JSON.stringify(raw), new URL(raw).protocol);
}
// → "javascript:alert(1)" javascript:
// → "  JavaScript:alert(1)" javascript:
// → "java\tscript:alert(1)" javascript:

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function safeHref(raw: string, base: string): string | undefined {
  const url = URL.parse(raw, base);
  return url && SAFE_PROTOCOLS.has(url.protocol) ? url.href : undefined;
}

console.log(
  ["/profile", "mailto:hi@x.test", "java\tscript:alert(1)", "data:text/html,hi"].map((raw) =>
    safeHref(raw, "https://x.test/"),
  ),
);
// → [ 'https://x.test/profile', 'mailto:hi@x.test', undefined, undefined ]
