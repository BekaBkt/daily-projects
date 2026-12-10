// A small model of how useOptimistic derives what you see. Not React's code,
// but the same rule: the screen shows `base` with every still-pending
// optimistic value replayed on top through your update function.
//
//   const [shown, addOptimistic] = useOptimistic(base, update);
//
// When `base` changes (a server push, another action finishing), the pending
// values are replayed on the new base. When the action that added a value
// finishes, the value is dropped; if the action saved it, it's in `base` by
// then, and if it failed it simply disappears. There is no rollback step.

export type OptimisticModel<S, V> = {
  /** The real state changed (the `base` argument of useOptimistic). */
  setBase(next: S): void;
  /** addOptimistic(value). Returns a function to call when its action ends. */
  add(value: V): () => void;
  /** What the component renders right now. */
  read(): S;
};

export function createOptimisticModel<S, V>(initial: S, update: (current: S, value: V) => S): OptimisticModel<S, V> {
  let base = initial;
  let pending: { value: V }[] = [];
  return {
    setBase(next) {
      base = next;
    },
    add(value) {
      const entry = { value };
      pending = [...pending, entry];
      return () => {
        pending = pending.filter((p) => p !== entry);
      };
    },
    read() {
      return pending.reduce((state, p) => update(state, p.value), base);
    },
  };
}
