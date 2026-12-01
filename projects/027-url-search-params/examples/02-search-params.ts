// 02 · URLSearchParams: encoding, repeated keys, and stable keys.
//
// It speaks application/x-www-form-urlencoded, not "percent-encode
// everything". That one fact explains most of the surprises below.

// Both `+` and `%20` decode to a space. A literal `%` that isn't an escape
// is kept as-is, and gets escaped on the way out.
const read = new URLSearchParams("q=a+b&r=a%20b&t=50%");
console.log(read.get("q"), "|", read.get("r"), "|", read.get("t"));
// → a b | a b | 50%
console.log(read.toString());
// → q=a+b&r=a+b&t=50%25

// So it re-serializes. Touching `url.searchParams` rewrites the whole query,
// which changes a URL you only meant to add one param to. Don't compare
// `location.search` strings before and after; compare parsed values.
const url = new URL("https://x.test/?q=a%20b&tag=x");
console.log(url.search);
// → ?q=a%20b&tag=x
url.searchParams.set("page", "2");
console.log(url.search);
// → ?q=a+b&tag=x&page=2

// Encoding goes the other way too: `+` and `&` in values are escaped for
// you. Building `?q=${value}` by hand turns "c++ & go" into three params.
const write = new URLSearchParams();
write.set("q", "c++ & go");
console.log(write.toString(), "vs", encodeURIComponent("c++ & go"));
// → q=c%2B%2B+%26+go vs c%2B%2B%20%26%20go

// Repeated keys are the idiomatic way to send a list: ?tag=red&tag=blue.
// `get` returns the first, `getAll` returns all of them.
const tags = new URLSearchParams("tag=red&tag=blue&page=2");
console.log(tags.get("tag"), tags.getAll("tag"), tags.size);
// → red [ 'red', 'blue' ] 3

// Object.fromEntries quietly keeps the *last* duplicate. Don't use it to
// read filters.
console.log(Object.fromEntries(tags));
// → { tag: 'blue', page: '2' }

// `has` and `delete` take an optional value, so removing one chip from a
// multi-select doesn't need getAll → filter → delete → append.
console.log(tags.has("tag", "blue"));
// → true
tags.delete("tag", "red");
console.log(tags.toString());
// → tag=blue&page=2

// Constructing: a record for single values, entries for repeated keys.
// Values must be strings; numbers are a type error, not a coercion.
console.log(new URLSearchParams({ page: String(2) }).toString());
// → page=2
console.log(
  new URLSearchParams([
    ["tag", "a"],
    ["tag", "b"],
  ]).toString(),
);
// → tag=a&tag=b

// The leading "?" is ignored. A key without "=" has the value "", and so
// does `a=`, so "present but empty" and "missing" (null) are different.
console.log(new URLSearchParams("?q=x").get("q"), JSON.stringify(new URLSearchParams("flag").get("flag")));
// → x ""
console.log(new URLSearchParams("a=1&a=").getAll("a"), new URLSearchParams("").get("a"));
// → [ '1', '' ] null

// Cache keys: the same filters in a different order are a different string.
// `sort()` is stable (repeated keys keep their relative order), so sorted
// output works as a key for a fetch cache or React Query.
export function cacheKey(search: string): string {
  const params = new URLSearchParams(search);
  params.sort();
  return params.toString();
}

console.log(cacheKey("?sort=price&q=lamp&tag=b&tag=a") === cacheKey("tag=b&q=lamp&tag=a&sort=price"));
// → true
console.log(cacheKey("?sort=price&q=lamp&tag=b&tag=a"));
// → q=lamp&sort=price&tag=b&tag=a
