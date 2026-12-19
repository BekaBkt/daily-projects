// Leader election on top of Web Locks: whoever holds the lock is the leader.
// The browser releases the lock when a tab closes or crashes and grants it to
// the next one in the queue, so there are no heartbeats or timeouts to tune.

const aborted = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener("abort", () => resolve(), { once: true });
  });

/**
 * Queues for leadership until `signal` aborts. `onElected` gets a signal that
 * aborts when leadership ends for any reason, including a stolen lock.
 */
export async function runForLeader(
  name: string,
  onElected: (leadership: AbortSignal) => void,
  signal: AbortSignal,
): Promise<void> {
  // navigator.locks only exists in secure contexts. Without it every tab leads
  // itself: duplicated work, but nothing is broken.
  if (!("locks" in navigator)) {
    if (!signal.aborted) onElected(signal);
    return;
  }

  const ended = new AbortController();
  const leadership = AbortSignal.any([signal, ended.signal]);
  try {
    // `signal` only cancels the wait. Once the lock is granted, aborting it does
    // nothing, so the callback has to return a promise that settles on abort.
    await navigator.locks.request(name, { signal }, () => {
      onElected(leadership);
      return aborted(leadership);
    });
  } catch (error) {
    if (!signal.aborted) throw error; // stolen, or onElected threw
  } finally {
    ended.abort();
  }
}
