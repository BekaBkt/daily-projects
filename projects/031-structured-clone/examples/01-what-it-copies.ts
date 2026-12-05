// 01 · structuredClone copies what JSON round-trips quietly break.
//
// `JSON.parse(JSON.stringify(x))` was my deep-copy for years. It "works"
// until the state holds a Date, a Map, a Set, `undefined` or a cycle, and
// then it fails silently. structuredClone is the same algorithm the browser
// uses for postMessage, IndexedDB and history.state, exposed as a function.

const draft = {
  title: "Launch notes",
  updatedAt: new Date("2026-12-05T09:30:00Z"),
  tags: new Set(["release", "web"]),
  owners: new Map([["design", { name: "Aru" }]]),
  dueAt: undefined,
  score: NaN,
};

// What the JSON round trip turns it into:
console.log(JSON.parse(JSON.stringify(draft)));
// → {
//     title: 'Launch notes',
//     updatedAt: '2026-12-05T09:30:00.000Z',   ← a string now
//     tags: {},                                ← data gone
//     owners: {},                              ← data gone
//     score: null                              ← NaN became null, dueAt key dropped
//   }

// What structuredClone gives back: same types, same values.
const copy = structuredClone(draft);
console.log(copy.updatedAt instanceof Date, copy.tags.has("web"), copy.owners.get("design"));
// → true true { name: 'Aru' }
console.log("dueAt" in copy, Number.isNaN(copy.score));
// → true true

// It is a deep copy: nested objects are new, so mutating the copy is safe.
copy.owners.get("design")!.name = "Dana";
console.log(draft.owners.get("design")!.name);
// → Aru

// Cycles work. JSON throws on them.
type Node = { id: string; parent?: Node; children: Node[] };
const root: Node = { id: "root", children: [] };
root.children.push({ id: "child", parent: root, children: [] });
const rootCopy = structuredClone(root);
console.log(rootCopy.children[0]!.parent === rootCopy, rootCopy !== root);
// → true true
try {
  JSON.stringify(root);
} catch (error) {
  console.log((error as Error).message.split("\n")[0]);
}
// → Converting circular structure to JSON

// Shared references stay shared. Two fields pointing at the same object
// point at the same (new) object in the copy, not at two separate copies.
const accent = { hex: "#4f46e5" };
const theme = structuredClone({ button: accent, link: accent });
console.log(theme.button === theme.link, theme.button !== accent);
// → true true

// The less obvious supported types: BigInt, -0, RegExp, typed arrays,
// Blob/File, and errors.
const misc = structuredClone({ big: 2n ** 64n, negZero: -0, pattern: /v\d+/gi, bytes: new Uint8Array([1, 2]) });
console.log(misc.big, Object.is(misc.negZero, -0), misc.pattern.flags, misc.bytes);
// → 18446744073709551616n true gi Uint8Array(2) [ 1, 2 ]

// RegExp gotcha: `lastIndex` is not copied. A /g regex mid-scan restarts.
const scanner = /a/g;
scanner.exec("banana");
console.log(scanner.lastIndex, structuredClone(scanner).lastIndex);
// → 2 0

// Errors keep their type, message and stack. Extra own properties are
// dropped. `cause` survives in Node 22; browsers differ, so don't rely on it.
const failure = Object.assign(new TypeError("Bad input", { cause: { field: "email" } }), { status: 422 });
const failureCopy = structuredClone(failure) as TypeError & { status?: number };
console.log(failureCopy instanceof TypeError, failureCopy.message, failureCopy.status, typeof failureCopy.stack);
// → true Bad input undefined string

export {};
