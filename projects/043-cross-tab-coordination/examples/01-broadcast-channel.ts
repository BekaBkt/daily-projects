// 01 · BroadcastChannel: what gets delivered, to whom, and what doesn't.
//
// Each BroadcastChannel instance below stands in for one tab. Same-origin tabs
// behave the same way as several instances in one process.
import { createTabStore } from "./_tab-store";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const settle = () => sleep(30);

// --- The sender never hears itself -----------------------------------------
const a = new BroadcastChannel("demo");
const b = new BroadcastChannel("demo");
const heard: string[] = [];
a.onmessage = ({ data }) => heard.push(`a got ${data}`);
b.onmessage = ({ data }) => heard.push(`b got ${data}`);
a.postMessage("hi");
console.log("right after postMessage:", heard); // → [] (delivery is async)
await settle();
console.log("a moment later:", heard); // → [ 'b got hi' ]
// So `a` has to update its own state by hand. Relying on the message alone
// leaves the tab the user clicked in as the only one that's out of date.

// --- Messages are structured clones, not JSON -------------------------------
let received: unknown;
b.onmessage = ({ data }) => (received = data);
a.postMessage({ at: new Date(0), ids: new Set([1, 2]) });
await settle();
console.log(received); // → { at: 1970-01-01T00:00:00.000Z, ids: Set(2) { 1, 2 } }
try {
  a.postMessage({ onClick: () => {} });
} catch (error) {
  console.log((error as DOMException).name); // → DataCloneError
}

// --- Nothing is replayed to a tab that opens later ---------------------------
a.postMessage("sent before c existed");
const c = new BroadcastChannel("demo");
let late: unknown = "nothing";
c.onmessage = ({ data }) => (late = data);
await settle();
console.log("c received:", late); // → c received: nothing
for (const channel of [a, b, c]) channel.close();

// --- The store fixes both: local commit, plus a hello for newcomers ----------
const tab1 = createTabStore("theme", "light", "tab-1");
const tab2 = createTabStore("theme", "light", "tab-2");
const stops = [tab1.subscribe(() => {})];
tab1.set(() => "dark");
console.log(tab1.getSnapshot(), tab2.getSnapshot()); // → dark light
stops.push(tab2.subscribe(() => {})); // tab 2 opens, says hello, gets the state
await settle();
console.log(tab1.getSnapshot(), tab2.getSnapshot()); // → dark dark

// --- Concurrent writes converge, but one of them is lost ---------------------
tab1.set(() => "sepia");
tab2.set(() => "contrast");
console.log(tab1.getSnapshot(), tab2.getSnapshot()); // → sepia contrast
await settle();
console.log(tab1.getSnapshot(), tab2.getSnapshot()); // → contrast contrast
// Fine for a theme or a filter. Not for a cart, where both adds must survive:
// that needs a merge per item, or a read-modify-write under a lock (see 02).
for (const stop of stops) stop();
