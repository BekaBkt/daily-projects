// A confirm() you can await, backed by a queue of deferreds.
//
// The caller writes `if (await confirm("Delete?")) remove()`, and the dialog
// that answers it is rendered somewhere else, once, by <ConfirmHost>. The
// store keeps the resolve functions; React only ever sees plain data.

export type ConfirmOptions = {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Styles the confirm button as dangerous and focuses Cancel by default. */
  destructive?: boolean;
  /** Answer `false` and drop the request, e.g. when the caller unmounts. */
  signal?: AbortSignal;
};

export type ConfirmRequest = {
  readonly id: number;
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly destructive: boolean;
};

type Entry = { request: ConfirmRequest; resolve: (ok: boolean) => void };

export function createConfirmStore() {
  const queue: Entry[] = [];
  const listeners = new Set<() => void>();
  let nextId = 1;
  const emit = () => listeners.forEach((listener) => listener());

  function settle(id: number, ok: boolean) {
    const index = queue.findIndex((entry) => entry.request.id === id);
    if (index === -1) return; // already answered or aborted
    const [entry] = queue.splice(index, 1);
    entry!.resolve(ok);
    emit();
  }

  return {
    confirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
      const { promise, resolve } = Promise.withResolvers<boolean>();
      const { signal } = options;
      if (signal?.aborted) {
        resolve(false);
        return promise;
      }
      const request: ConfirmRequest = {
        id: nextId++,
        title: options.title ?? "Are you sure?",
        message,
        confirmLabel: options.confirmLabel ?? "Confirm",
        cancelLabel: options.cancelLabel ?? "Cancel",
        destructive: options.destructive ?? false,
      };
      queue.push({ request, resolve });
      signal?.addEventListener("abort", () => settle(request.id, false), { once: true });
      emit();
      return promise;
    },

    /** Called by the host when the user answers the dialog it is showing. */
    answer: settle,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** The request on screen. Same object until it's answered, as useSyncExternalStore needs. */
    getSnapshot(): ConfirmRequest | null {
      return queue[0]?.request ?? null;
    },

    get size() {
      return queue.length;
    },
  };
}

export type ConfirmStore = ReturnType<typeof createConfirmStore>;
