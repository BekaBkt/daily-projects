export type ToastTone = "neutral" | "success" | "error" | "loading";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastInput {
  /** Reuse an id to update a toast in place (e.g. loading → success). */
  id?: string;
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Milliseconds before it closes on its own. `Infinity` keeps it until dismissed. */
  duration?: number;
  action?: ToastAction;
}

export interface Toast {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  duration: number;
  action?: ToastAction;
  /** false while the exit animation plays; the toast is removed afterwards. */
  open: boolean;
  /** Bumped on every update so the timer and the announcement start over. */
  version: number;
}

export interface ToastState {
  active: Toast[];
  queued: Toast[];
}

export const EMPTY_STATE: ToastState = { active: [], queued: [] };

const MIN_ACTION_DURATION = 10_000;

export function defaultDuration(tone: ToastTone, hasAction: boolean): number {
  if (tone === "loading") return Infinity;
  const base = tone === "error" ? 8_000 : 5_000;
  // Someone has to read the toast and reach the button before it disappears.
  return hasAction ? Math.max(base, MIN_ACTION_DURATION) : base;
}

function build(id: string, input: ToastInput, version: number): Toast {
  const tone = input.tone ?? "neutral";
  return {
    id,
    title: input.title,
    description: input.description,
    tone,
    duration: input.duration ?? defaultDuration(tone, Boolean(input.action)),
    action: input.action,
    open: true,
    version,
  };
}

/** Insert a new toast at the back of the queue, or replace an existing one where it stands. */
export function upsert(state: ToastState, id: string, input: ToastInput): ToastState {
  const replace = (list: Toast[]) =>
    list.map((t) => (t.id === id ? build(id, input, t.version + 1) : t));

  if (state.active.some((t) => t.id === id)) {
    return { ...state, active: replace(state.active) };
  }
  if (state.queued.some((t) => t.id === id)) {
    return { ...state, queued: replace(state.queued) };
  }
  return { ...state, queued: [...state.queued, build(id, input, 0)] };
}

/** Start closing a toast. Queued ones were never seen, so they go straight away. */
export function close(state: ToastState, id?: string): ToastState {
  const matches = (t: Toast) => id === undefined || t.id === id;
  return {
    active: state.active.map((t) => (matches(t) && t.open ? { ...t, open: false } : t)),
    queued: state.queued.filter((t) => !matches(t)),
  };
}

/** Drop a toast once its exit animation has finished. */
export function remove(state: ToastState, id: string): ToastState {
  if (!state.active.some((t) => t.id === id)) return state;
  return { ...state, active: state.active.filter((t) => t.id !== id) };
}

/**
 * Move queued toasts into free slots. Only open toasts count against the limit,
 * so the next one slides in while the previous one is still animating out.
 */
export function promote(state: ToastState, limit: number): ToastState {
  const free = limit - state.active.filter((t) => t.open).length;
  if (free <= 0 || state.queued.length === 0) return state;
  return {
    active: [...state.active, ...state.queued.slice(0, free)],
    queued: state.queued.slice(free),
  };
}

export interface ToastStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ToastState;
  show(input: ToastInput): string;
  dismiss(id?: string): void;
  remove(id: string): void;
}

export function createToastStore({ limit = 3 }: { limit?: number } = {}): ToastStore {
  let state = EMPTY_STATE;
  let seq = 0;
  const listeners = new Set<() => void>();

  const commit = (next: ToastState) => {
    next = promote(next, limit);
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    show(input) {
      const id = input.id ?? `toast-${++seq}`;
      commit(upsert(state, id, input));
      return id;
    },
    dismiss: (id) => commit(close(state, id)),
    remove: (id) => commit(remove(state, id)),
  };
}
