// 03 · A tiny DataLoader: many load(id) calls, one request per tick.
//
// Ten avatars on a page each call load(userId) on their own. Instead of ten
// requests, every call made in the same tick is collected and sent once.
// The trick is handing out a promise now and settling it later, from somewhere
// else entirely: exactly what withResolvers is for.

export function createLoader<K, V>(fetchMany: (keys: readonly K[]) => Promise<Map<K, V>>) {
  let pending = new Map<K, PromiseWithResolvers<V>>();
  const cache = new Map<K, Promise<V>>();

  function flush() {
    const batch = pending;
    pending = new Map();
    fetchMany([...batch.keys()]).then(
      (results) => {
        for (const [key, deferred] of batch) {
          if (results.has(key)) deferred.resolve(results.get(key) as V);
          else deferred.reject(new Error(`No result for ${String(key)}`));
        }
      },
      (error: unknown) => {
        for (const deferred of batch.values()) deferred.reject(error);
      },
    );
  }

  return {
    load(key: K): Promise<V> {
      const cached = cache.get(key);
      if (cached) return cached; // same key, same tick or later: one promise

      const deferred = Promise.withResolvers<V>();
      // The first key of a tick schedules the flush; microtasks run after the
      // current render/handler finishes but before the browser paints.
      if (pending.size === 0) queueMicrotask(flush);
      pending.set(key, deferred);
      cache.set(key, deferred.promise);
      // Don't cache failures, so the next load() retries.
      deferred.promise.catch(() => cache.delete(key));
      return deferred.promise;
    },
    /** Drop a cached value, e.g. after a mutation. */
    clear(key: K) {
      cache.delete(key);
    },
  };
}

// --- Demo: runs with `npm run ex:3` -----------------------------------------

type User = { id: number; name: string };
const db = new Map<number, User>([
  [1, { id: 1, name: "Ada" }],
  [2, { id: 2, name: "Grace" }],
  [3, { id: 3, name: "Linus" }],
]);

let failNext = false;
const users = createLoader<number, User>(async (ids) => {
  console.log(`  fetch /users?ids=${ids.join(",")}`);
  await new Promise((resolve) => setTimeout(resolve, 5));
  if (failNext) {
    failNext = false;
    throw new Error("503");
  }
  return new Map(ids.flatMap((id) => (db.has(id) ? [[id, db.get(id)!] as const] : [])));
});

console.log("same tick, duplicates included:");
const names = await Promise.all([1, 2, 1, 3].map((id) => users.load(id).then((u) => u.name)));
console.log(`  ${names.join(", ")}`);
// → fetch /users?ids=1,2,3, then Ada, Grace, Ada, Linus

console.log("cached, no request:");
console.log(`  ${(await users.load(2)).name}`);
// → Grace

console.log("one missing key rejects only itself:");
const results = await Promise.allSettled([users.load(4), users.load(5).catch(() => "skipped")]);
console.log(`  ${results.map((r) => r.status).join(", ")}`);
// → fetch /users?ids=4,5, then rejected, fulfilled

console.log("a failed batch isn't cached:");
failNext = true;
users.clear(1);
const first = await users.load(1).then(
  () => "ok",
  (e: Error) => `failed (${e.message})`,
);
const retry = await users.load(1).then((u) => `ok (${u.name})`);
console.log(`  ${first}, retry ${retry}`);
// → fetch ids=1 twice, then failed (503), retry ok (Ada)
