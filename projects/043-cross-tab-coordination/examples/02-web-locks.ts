// 02 · Web Locks: a mutex that works across tabs and workers.
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const { locks } = navigator;

// --- The lock lasts as long as the callback's promise ------------------------
const log: string[] = [];
const job = (name: string, ms: number) =>
  locks.request("report", async () => {
    log.push(`${name} start`);
    await sleep(ms);
    log.push(`${name} end`);
  });
await Promise.all([job("A", 20), job("B", 1)]);
console.log(log.join(", ")); // → A start, A end, B start, B end

// A throw releases it too, and rejects the request. There's no unlock() to forget.
await locks.request("report", () => Promise.reject(new Error("boom"))).catch((e: Error) => console.log(e.message)); // → boom
console.log(await locks.request("report", () => "free again")); // → free again

// --- ifAvailable: skip instead of waiting ------------------------------------
await locks.request("sync", async () => {
  const result = await locks.request("sync", { ifAvailable: true }, (lock) => (lock ? "synced" : "someone else is on it"));
  console.log(result); // → someone else is on it
});
// Without ifAvailable that nested request would deadlock: locks aren't reentrant.

// --- signal: give up waiting -------------------------------------------------
const giveUp = new AbortController();
setTimeout(() => giveUp.abort(), 10);
await locks.request("sync", async () => {
  await locks
    .request("sync", { signal: giveUp.signal }, () => "never runs")
    .catch((e: DOMException) => console.log(e.name)); // → AbortError
});
// In a browser, AbortSignal.timeout(10) is shorter and rejects with TimeoutError.

// --- The bug I wanted this for: refreshing a token from several tabs ----------
// Refresh tokens are often single-use. If three tabs wake up together and all
// refresh, the first wins and the other two get logged out.
const createAuth = () => {
  let session = { token: "t0", expired: true }; // stands in for localStorage
  let refreshes = 0;
  const refresh = async () => {
    const id = ++refreshes;
    await sleep(5);
    session = { token: `t${id}`, expired: false };
  };
  return { read: () => session, refresh, count: () => refreshes };
};

const threeTabs = <T,>(run: () => Promise<T>) => Promise.all([run(), run(), run()]);

const naive = createAuth();
await threeTabs(async () => {
  if (naive.read().expired) await naive.refresh();
});
console.log("without a lock:", naive.count(), "refreshes"); // → without a lock: 3 refreshes

const locked = createAuth();
const getToken = async () => {
  const current = locked.read();
  if (!current.expired) return current.token; // fast path, no lock
  return locks.request("auth-refresh", async () => {
    // Check again: whoever held the lock before us may have refreshed already.
    // Leaving this out still gives three refreshes, just politely one by one.
    if (locked.read().expired) await locked.refresh();
    return locked.read().token;
  });
};
console.log(await threeTabs(getToken), locked.count(), "refresh"); // → [ 't1', 't1', 't1' ] 1 refresh

export {};
