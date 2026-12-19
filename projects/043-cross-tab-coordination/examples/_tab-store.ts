// A value shared by every open tab. Last write wins, ordered by a logical
// clock instead of Date.now(), so two tabs always settle on the same winner.

type Stamp = { clock: number; tab: string };
type Entry<T> = { value: T; stamp: Stamp };
type Message<T> = { type: "hello" | "state"; entry: Entry<T> };

export interface TabStore<T> {
  getSnapshot(): T;
  getInitial(): T;
  set(update: (previous: T) => T): void;
  subscribe(listener: () => void): () => void;
}

// Tab id breaks ties. Which tab wins doesn't matter, only that everyone agrees.
const isNewer = (a: Stamp, b: Stamp) => a.clock > b.clock || (a.clock === b.clock && a.tab > b.tab);

export function createTabStore<T>(name: string, initial: T, tab: string = crypto.randomUUID()): TabStore<T> {
  let entry: Entry<T> = { value: initial, stamp: { clock: 0, tab: "" } };
  let channel: BroadcastChannel | null = null;
  const listeners = new Set<() => void>();

  const commit = (next: Entry<T>) => {
    entry = next;
    for (const listener of [...listeners]) listener();
  };

  const post = (type: Message<T>["type"]) => channel?.postMessage({ type, entry } satisfies Message<T>);

  const onMessage = ({ data }: MessageEvent<Message<T>>) => {
    if (isNewer(data.entry.stamp, entry.stamp)) commit(data.entry);
    // Only answer a hello when we know something the newcomer doesn't.
    else if (data.type === "hello" && isNewer(entry.stamp, data.entry.stamp)) post("state");
  };

  return {
    getSnapshot: () => entry.value,
    getInitial: () => initial,
    set(update) {
      const value = update(entry.value);
      if (Object.is(value, entry.value)) return;
      commit({ value, stamp: { clock: entry.stamp.clock + 1, tab } });
      post("state");
    },
    // The channel opens with the first subscriber and closes with the last, so
    // creating a store has no side effects (safe at module level and in SSR).
    subscribe(listener) {
      listeners.add(listener);
      if (!channel) {
        channel = new BroadcastChannel(name);
        channel.onmessage = onMessage;
        post("hello");
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        channel?.close();
        channel = null;
      };
    },
  };
}
