# 043 · Coordinating Tabs: BroadcastChannel and Web Locks

**Type:** TIL · **Stack:** TypeScript, React 19, Node 24 (`tsx`) · **Date:** 2026-12-19

People keep the same app open in five tabs, and by default every one of them polls the same endpoint, refreshes the same token and shows its own idea of the unread count. Two browser APIs cover this without a server or a library: `BroadcastChannel` sends messages between same-origin tabs, and Web Locks (`navigator.locks`) is a mutex they all share. These examples go through the parts of each that surprised me, build a small shared store and a leader election helper, and end with an inbox badge where one tab polls and the rest just render.

## Key points

- **`01-broadcast-channel.ts`**: the sender doesn't receive its own message, so it has to update itself. Messages are structured clones: `Date` and `Set` arrive intact, a function throws `DataCloneError`. Nothing is replayed to a tab that opens later.
- **`_tab-store.ts`**: a shared value with the `subscribe` / `getSnapshot` shape of `useSyncExternalStore`. A new tab says `hello` with its own entry, and only tabs that know something newer answer. Writes are ordered by a logical clock with the tab id as tie-breaker, so all tabs settle on the same value. It's last write wins: of two simultaneous writes one is lost, which is fine for a theme and wrong for a cart.
- **`02-web-locks.ts`**: a lock lasts exactly as long as the callback's promise, and a throw releases it too. `ifAvailable` skips instead of waiting, `signal` gives up waiting, and nested requests for the same lock deadlock. Three tabs refreshing an expired token go from 3 refreshes to 1, but only if the token is checked again *inside* the lock.
- **`_leader.ts`** + **`03-leader-election.ts`**: hold a lock on a promise that doesn't settle and you are the leader. When the tab closes or crashes, the browser hands the lock to the next one in the queue. `signal` stops working once the lock is granted, and a stolen lock doesn't stop the old holder's code, so `onElected` gets its own signal that aborts in every case.
- **`04-inbox-badge.tsx`**: the leader polls, every tab reads the store, and any tab can mark messages as read. Only the count is a `role="status"` region, so the "last checked" time isn't announced on every poll. The button uses `aria-disabled` to keep focus after it's pressed, and the leader dot stops pulsing under `prefers-reduced-motion`.

## What I practiced

- **Using a lock's lifetime as state.** The usual `localStorage` recipe for "only one tab polls" needs heartbeats and a timeout to guess when the leader is gone. With a held lock the browser already knows, and the whole election is one `request` call.
- **Passing an `AbortSignal` down to say "your turn is over".** Unmounting, closing and a stolen lock all end leadership in different ways. Merging them with `AbortSignal.any` means the polling code handles one signal and doesn't care about the reason.
- **Opening resources in `subscribe`, not at creation.** The channel opens with the first subscriber and closes with the last, so the store can live at module level, survives Strict Mode's double mount and does nothing during server rendering.

## Good to know

- `navigator.locks` needs a secure context (HTTPS or localhost). Without it `runForLeader` lets every tab lead itself.
- The leader may be a background tab, and browsers throttle timers there. Polling can get slower than the interval says.

## Run

```bash
npm install
npm run examples   # runs 01–04 with tsx; each file prints what it demonstrates
npm run typecheck  # strict tsc
```

Expected output is written next to each `console.log` as `// →` comments. Node 24.5+ is needed for `navigator.locks`. Example 04 server-renders the badge in its initial state. To try it for real, drop `InboxBadge` and its `css` string into any React 19 app (e.g. a Vite project like [001](../001-haunted-focus-timer)) and open it in two tabs.
