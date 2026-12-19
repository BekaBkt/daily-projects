// 04 · An unread badge that polls once, no matter how many tabs are open.
//
// The leader tab polls and writes to the shared store; every tab renders from
// the store. Any tab can mark messages as read. Open the component in two tabs
// and close the one that says "this tab": the other takes over.
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { runForLeader } from "./_leader";
import { createTabStore, type TabStore } from "./_tab-store";

export type Inbox = { unread: number; checkedAt: number | null };

export const inboxStore = createTabStore<Inbox>("inbox", { unread: 0, checkedAt: null });

function useTabStore<T>(store: TabStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getInitial);
}

/** Runs `work` in exactly one tab, and reports whether it's this one. */
function useLeader(name: string, work: (leadership: AbortSignal) => void): boolean {
  const [isLeader, setIsLeader] = useState(false);

  useEffect(() => {
    const unmounted = new AbortController();
    runForLeader(
      name,
      (leadership) => {
        setIsLeader(true);
        leadership.addEventListener("abort", () => setIsLeader(false), { once: true });
        work(leadership);
      },
      unmounted.signal,
    ).catch((error: unknown) => console.warn(`Leadership of "${name}" ended`, error));
    return () => unmounted.abort();
  }, [name, work]);

  return isLeader;
}

// Waits for each request before scheduling the next, so slow responses never overlap.
function poll(task: () => Promise<void>, interval: number, signal: AbortSignal) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async () => {
    try {
      await task();
    } catch (error) {
      if (!signal.aborted) console.warn("Poll failed, will retry", error);
    }
    if (!signal.aborted) timer = setTimeout(tick, interval);
  };
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  void tick();
}

// Stand-in for fetch("/api/inbox/new", { signal }).
const fetchNewMessages = async (signal: AbortSignal): Promise<number> => {
  await new Promise((resolve) => setTimeout(resolve, 300));
  signal.throwIfAborted();
  return Math.floor(Math.random() * 3);
};

// Module-level, so its identity is stable and useLeader's effect runs once.
const pollInbox = (leadership: AbortSignal) =>
  poll(
    async () => {
      const added = await fetchNewMessages(leadership);
      inboxStore.set(({ unread }) => ({ unread: unread + added, checkedAt: Date.now() }));
    },
    4000,
    leadership,
  );

const formatTime = new Intl.DateTimeFormat("en", { timeStyle: "medium" });

export function InboxBadge() {
  const id = useId();
  const { unread, checkedAt } = useTabStore(inboxStore);
  const isLeader = useLeader("inbox-poller", pollInbox);

  const markRead = () => {
    inboxStore.set((inbox) => (inbox.unread === 0 ? inbox : { ...inbox, unread: 0 }));
  };

  return (
    <section className="inbox" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Inbox</h2>
      {/* Only the count is live. Announcing the "checked at" time on every
          poll would talk over the user every four seconds. */}
      <p role="status" className="inbox__count">
        {unread === 0 ? "No unread messages" : `${unread} unread ${unread === 1 ? "message" : "messages"}`}
      </p>
      {/* aria-disabled keeps focus on the button after it has done its job. */}
      <button type="button" onClick={markRead} aria-disabled={unread === 0}>
        Mark all as read
      </button>
      <p className="inbox__meta">
        <span className="inbox__dot" data-leader={isLeader || undefined} aria-hidden="true" />
        Polling from {isLeader ? "this tab" : "another tab"}.{" "}
        {checkedAt === null ? "Not checked yet." : `Last checked at ${formatTime.format(checkedAt)}.`}
      </p>
    </section>
  );
}

export const css = `
.inbox { max-width: 22rem; padding: 1rem 1.25rem; border: 1px solid #cbd5e1; border-radius: 0.75rem; font-family: system-ui, sans-serif; }
.inbox h2 { margin: 0; font-size: 1rem; }
.inbox__count { margin: 0.5rem 0 1rem; font-size: 1.5rem; font-weight: 600; }
.inbox button { padding: 0.5rem 0.875rem; border: 1px solid #1d4ed8; border-radius: 0.5rem; background: #1d4ed8; color: #fff; font: inherit; cursor: pointer; }
.inbox button[aria-disabled="true"] { border-color: #64748b; background: #fff; color: #475569; cursor: default; }
.inbox button:focus-visible { outline: 3px solid #f59e0b; outline-offset: 2px; }
.inbox__meta { margin: 1rem 0 0; color: #475569; font-size: 0.875rem; }
.inbox__dot { display: inline-block; width: 0.5rem; height: 0.5rem; margin-right: 0.375rem; border-radius: 50%; background: #94a3b8; }
.inbox__dot[data-leader] { background: #16a34a; animation: inbox-pulse 1.5s ease-in-out infinite alternate; }
@keyframes inbox-pulse { to { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .inbox__dot[data-leader] { animation: none; } }
`;

// On the server no effect runs: no channel is opened, no lock is requested, and
// the store hands out its initial value.
console.log(renderToStaticMarkup(<InboxBadge />).replaceAll("><", ">\n<"));
