// A tiny external store over `location.search`, for useSyncExternalStore.
//
// Two browser facts shape it:
// - `history.pushState` / `replaceState` do NOT fire `popstate`. Only Back,
//   Forward and `history.go` do. So the store notifies its own listeners
//   after it navigates, and listens to `popstate` for everything else.
// - The snapshot must be stable between changes. `location.search` is a
//   string, so React can compare it with Object.is. Returning a fresh
//   URLSearchParams from getSnapshot would re-render forever.

type HistoryMethod = (data: unknown, unused: string, url?: string | URL | null) => void;

/** The slice of `window` the store uses. The real `window` satisfies it. */
export interface WindowLike {
  readonly location: { readonly href: string };
  readonly history: { pushState: HistoryMethod; replaceState: HistoryMethod };
  addEventListener(type: "popstate", listener: () => void): void;
  removeEventListener(type: "popstate", listener: () => void): void;
}

export type NavigateMode = "push" | "replace";

export type UrlStore = {
  subscribe(listener: () => void): () => void;
  getSearch(): string;
  navigate(params: URLSearchParams, mode?: NavigateMode): void;
};

export function createUrlStore(win: WindowLike): UrlStore {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  return {
    subscribe(listener) {
      if (listeners.size === 0) win.addEventListener("popstate", emit);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) win.removeEventListener("popstate", emit);
      };
    },

    getSearch: () => new URL(win.location.href).search,

    navigate(params, mode = "push") {
      const url = new URL(win.location.href);
      url.search = params.toString(); // keeps path and #hash; "" drops the "?"
      if (url.href === win.location.href) return; // no duplicate history entries
      if (mode === "push") win.history.pushState(null, "", url);
      else win.history.replaceState(null, "", url);
      emit();
    },
  };
}

/**
 * An in-memory `window` for Node: an entry list, an index, and `back()`
 * that fires `popstate` like the real thing (synchronously here, so the
 * example output is deterministic; browsers dispatch it as a task).
 */
export function createMemoryWindow(initialHref: string) {
  const entries = [new URL(initialHref).href];
  let index = 0;
  const target = new EventTarget();

  const resolve = (url?: string | URL | null) => new URL(url ?? entries[index], entries[index]).href;

  return {
    location: {
      get href() {
        return entries[index];
      },
    },
    history: {
      pushState(_data: unknown, _unused: string, url?: string | URL | null) {
        entries.splice(index + 1, Infinity, resolve(url));
        index = entries.length - 1;
      },
      replaceState(_data: unknown, _unused: string, url?: string | URL | null) {
        entries[index] = resolve(url);
      },
      get length() {
        return entries.length;
      },
    },
    back() {
      if (index === 0) return;
      index -= 1;
      target.dispatchEvent(new Event("popstate"));
    },
    addEventListener: (type: "popstate", listener: () => void) => target.addEventListener(type, listener),
    removeEventListener: (type: "popstate", listener: () => void) => target.removeEventListener(type, listener),
  };
}
