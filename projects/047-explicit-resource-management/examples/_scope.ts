import { useEffect, type DependencyList } from "react";

/**
 * Setup code for an effect. Register cleanups on `scope`, and pass `signal`
 * to anything that accepts one (addEventListener, fetch).
 */
export type ScopedSetup = (scope: DisposableStack, signal: AbortSignal) => void;

/**
 * Runs `setup` and returns a cleanup function for everything it registered.
 * If `setup` throws halfway, whatever it already registered is released
 * before the error propagates, so a broken effect doesn't leak.
 */
export function scoped(setup: ScopedSetup): () => void {
  using scope = new DisposableStack();
  const controller = new AbortController();
  scope.defer(() => controller.abort());
  setup(scope, controller.signal);
  const owned = scope.move();
  return () => owned.dispose();
}

/** useEffect where cleanup is collected instead of written by hand. */
export function useScopedEffect(setup: ScopedSetup, deps: DependencyList): void {
  // The caller owns `deps`, exactly like useEffect.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => scoped(setup), deps);
}
