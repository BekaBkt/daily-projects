import { useEffect, useRef, useState } from "react";
import type { Match, MatchRequest, MatchResponse } from "./regex";

export type MatcherState =
  | { kind: "idle" }
  | { kind: "done"; matches: Match[]; truncated: boolean; elapsed: number }
  | { kind: "error"; message: string }
  | { kind: "timeout"; ms: number };

interface Options {
  timeout?: number;
  debounce?: number;
  limit?: number;
}

function createWorker(): Worker {
  return new Worker(new URL("./matcher.worker.ts", import.meta.url), {
    type: "module",
  });
}

/**
 * Runs the regex in a worker. A worker stuck in catastrophic backtracking
 * never answers and can't be interrupted from inside, so the only way out is
 * `terminate()` and a fresh worker for the next request.
 */
export function useMatcher(
  pattern: string,
  flags: string,
  text: string,
  { timeout = 500, debounce = 120, limit = 1000 }: Options = {},
): MatcherState {
  const [state, setState] = useState<MatcherState>({ kind: "idle" });
  const workerRef = useRef<Worker | null>(null);
  const busyRef = useRef(false);
  const lastIdRef = useRef(0);

  useEffect(
    () => () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      busyRef.current = false;
    },
    [],
  );

  useEffect(() => {
    const id = ++lastIdRef.current;

    if (pattern === "") {
      if (busyRef.current) {
        workerRef.current?.terminate();
        workerRef.current = null;
        busyRef.current = false;
      }
      setState({ kind: "idle" });
      return;
    }

    let timeoutTimer: number | undefined;

    const debounceTimer = window.setTimeout(() => {
      // Still chewing on an older pattern: don't queue behind it.
      if (busyRef.current) {
        workerRef.current?.terminate();
        workerRef.current = null;
      }

      const worker = workerRef.current ?? createWorker();
      workerRef.current = worker;
      busyRef.current = true;

      worker.onmessage = (event: MessageEvent<MatchResponse>) => {
        busyRef.current = false;
        const res = event.data;
        if (res.id !== lastIdRef.current) return;
        window.clearTimeout(timeoutTimer);
        setState(
          res.ok
            ? {
                kind: "done",
                matches: res.matches,
                truncated: res.truncated,
                elapsed: res.elapsed,
              }
            : { kind: "error", message: res.error },
        );
      };

      const request: MatchRequest = { id, pattern, flags, text, limit };
      worker.postMessage(request);

      timeoutTimer = window.setTimeout(() => {
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
        busyRef.current = false;
        setState({ kind: "timeout", ms: timeout });
      }, timeout);
    }, debounce);

    return () => {
      window.clearTimeout(debounceTimer);
      window.clearTimeout(timeoutTimer);
    };
  }, [pattern, flags, text, timeout, debounce, limit]);

  return state;
}
