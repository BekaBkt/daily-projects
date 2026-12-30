// 01 · Promise.withResolvers() returns the promise and its two settle functions.
//
// It's the "deferred" every codebase used to write by hand, now built in
// (ES2024, Node 22, every current browser).

// Before: smuggle the functions out of the executor.
let resolveLater!: (value: string) => void;
const before = new Promise<string>((resolve) => {
  resolveLater = resolve;
});
resolveLater("hand-rolled");
console.log(`before: ${await before}`);

// After: same thing, no `!`, no `let`.
const { promise, resolve } = Promise.withResolvers<string>();
resolve("built in");
console.log(`after:  ${await promise}`);
// → before: hand-rolled, after: built in

console.log("settles once:");
{
  const { promise, resolve, reject } = Promise.withResolvers<number>();
  resolve(1);
  resolve(2); // ignored, silently
  reject(new Error("too late")); // ignored too: no unhandled rejection
  console.log(`  value ${await promise}`);
}
// → value 1
// Calling resolve again is not an error, which is what makes "first one wins"
// races (click vs. timeout vs. abort) safe without a `settled` flag.

console.log("throws are not caught for you:");
{
  // The executor wraps its body in try/catch and turns a throw into a rejection.
  const caught = new Promise<number>(() => {
    JSON.parse("{oops");
  });
  console.log(`  executor: ${await caught.then(String, (e: Error) => `rejected (${e.name})`)}`);

  // With withResolvers there is no executor, so a throw goes to the caller.
  function parseLater(text: string): Promise<unknown> {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    resolve(JSON.parse(text)); // throws synchronously, promise never settles
    return promise;
  }
  try {
    await parseLater("{oops");
  } catch (error) {
    console.log(`  withResolvers: thrown (${(error as Error).name}) before a promise existed`);
  }
}
// → executor: rejected (SyntaxError), withResolvers: thrown (SyntaxError) before a promise existed
// If a function returns a promise, keep its failures in the promise:
// try { resolve(work()) } catch (e) { reject(e) }.

console.log("the type:");
{
  // PromiseWithResolvers<T> is exported by lib.es2024, handy for queues.
  const waiting: PromiseWithResolvers<void>[] = [];
  const ticket = () => {
    const d = Promise.withResolvers<void>();
    waiting.push(d);
    return d.promise;
  };
  const order: string[] = [];
  const a = ticket().then(() => order.push("a"));
  const b = ticket().then(() => order.push("b"));
  for (const d of waiting.splice(0).reverse()) d.resolve();
  await Promise.all([a, b]);
  console.log(`  released in order: ${order.join(", ")}`);
}
// → released in order: b, a
// Resolution order is the order resolve() was called, not creation order.

export {};
