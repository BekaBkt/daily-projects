// 02 · Turning "the next event" into a promise, with a timeout and an abort.
//
// My usual case is waiting for `transitionend` before unmounting something.
// It never fires if the element is display:none, if the transition is turned
// off under prefers-reduced-motion, or if the property didn't actually change,
// so the wait needs a fallback. Three ways to settle, one promise, one cleanup.

type OnceOptions = {
  /** Reject with a TimeoutError if nothing arrives in time. */
  timeoutMs?: number;
  /** Reject with the signal's reason, e.g. when the component unmounts. */
  signal?: AbortSignal;
  /** Ignore events that don't match, e.g. a transitionend from a child. */
  filter?: (event: Event) => boolean;
};

export function once<E extends Event = Event>(
  target: EventTarget,
  type: string,
  { timeoutMs, signal, filter }: OnceOptions = {},
): Promise<E> {
  const { promise, resolve, reject } = Promise.withResolvers<E>();
  // One controller is the cleanup for every path: aborting it removes the
  // listeners registered with its signal and clears the timer.
  const done = new AbortController();
  const settle = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => {
    fn(...args);
    done.abort();
  };
  const win = settle(resolve);
  const fail = settle(reject);

  if (signal?.aborted) {
    fail(signal.reason);
    return promise;
  }

  target.addEventListener(
    type,
    (event) => {
      if (!filter || filter(event)) win(event as E);
    },
    { signal: done.signal },
  );
  signal?.addEventListener("abort", () => fail(signal.reason), { once: true, signal: done.signal });

  if (timeoutMs !== undefined) {
    const timer = setTimeout(
      () => fail(new DOMException(`No "${type}" within ${timeoutMs}ms`, "TimeoutError")),
      timeoutMs,
    );
    done.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  }

  return promise;
}

/** The unmount helper: wait for the transition, but never longer than `ms`. */
export async function afterTransition(element: EventTarget, ms: number, signal?: AbortSignal) {
  try {
    await once(element, "transitionend", {
      timeoutMs: ms,
      signal,
      filter: (event) => event.target === element,
    });
  } catch (error) {
    // A timeout is the expected fallback, not a failure. An abort still is.
    if ((error as DOMException).name !== "TimeoutError") throw error;
  }
}

// --- Demo: runs with `npm run ex:2` -----------------------------------------

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const describe = (p: Promise<unknown>) =>
  p.then(
    (event) => `resolved (${(event as Event).type})`,
    (error: DOMException) => `rejected (${error.name})`,
  );

const button = new EventTarget();

console.log("event arrives first:");
const clicked = describe(once(button, "click", { timeoutMs: 50 }));
button.dispatchEvent(new Event("click"));
console.log(`  ${await clicked}`);
// → resolved (click)

console.log("timeout wins:");
console.log(`  ${await describe(once(button, "click", { timeoutMs: 20 }))}`);
// → rejected (TimeoutError)

console.log("abort wins:");
const controller = new AbortController();
const aborted = describe(once(button, "click", { signal: controller.signal }));
controller.abort();
console.log(`  ${await aborted}`);
// → rejected (AbortError)
// abort() with no argument sets reason to a DOMException named AbortError.

console.log("cleanup after settling:");
let seen = 0;
const source = new EventTarget();
const settled = once(source, "ping", { timeoutMs: 1_000, filter: () => ++seen > 0 });
source.dispatchEvent(new Event("ping"));
await settled;
source.dispatchEvent(new Event("ping"));
source.dispatchEvent(new Event("ping"));
console.log(`  listener ran ${seen} time(s) for 3 events`);
// → listener ran 1 time(s) for 3 events
// What you don't see: the 1s timer was cleared too, so the script doesn't
// sit there waiting for it before the next block.
await sleep(0);

console.log("afterTransition with no transition:");
const panel = new EventTarget();
const started = performance.now();
await afterTransition(panel, 30);
console.log(`  moved on after ~${Math.round((performance.now() - started) / 10) * 10}ms`);
// → moved on after ~30ms (reduced motion: no transitionend, fallback kicks in)
