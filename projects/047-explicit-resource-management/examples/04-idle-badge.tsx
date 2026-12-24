// 04 · An "Away" badge whose effect cleans up after itself.
//
// Five listeners, a timer that's re-armed on every event, and an abort
// signal: the kind of effect where the cleanup function quietly drifts out of
// sync with the setup. Here the setup registers each cleanup as it goes.
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { scoped, useScopedEffect } from "./_scope";

export type IdleStatus = "active" | "away";

const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

type IdleOptions = {
  target: EventTarget;
  timeoutMs: number;
  onChange: (status: IdleStatus) => void;
};

/** Reports "away" after `timeoutMs` without input, "active" on the next input. */
export function watchIdle(scope: DisposableStack, signal: AbortSignal, options: IdleOptions): void {
  const { target, timeoutMs, onChange } = options;
  let status: IdleStatus = "active";
  let timer: ReturnType<typeof setTimeout> | undefined;

  const set = (next: IdleStatus) => {
    if (next === status) return;
    status = next;
    onChange(next);
  };
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => set("away"), timeoutMs);
  };
  const onActivity = () => {
    set("active");
    arm();
  };

  for (const type of ACTIVITY_EVENTS) {
    target.addEventListener(type, onActivity, { signal, passive: true });
  }
  // `timer` changes on every event, so the cleanup reads it when it runs.
  scope.defer(() => clearTimeout(timer));
  arm();
}

export function IdleBadge({ timeoutMs = 60_000 }: { timeoutMs?: number }) {
  const [status, setStatus] = useState<IdleStatus>("active");

  useScopedEffect(
    (scope, signal) => watchIdle(scope, signal, { target: window, timeoutMs, onChange: setStatus }),
    [timeoutMs],
  );

  return (
    <p className="idle-badge" data-status={status}>
      <span className="idle-badge__dot" aria-hidden="true" />
      {/* Only the word is a live region, so the change is announced once. */}
      <span role="status">{status === "active" ? "Active" : "Away"}</span>
    </p>
  );
}

export const css = `
.idle-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 0.25rem 0.75rem;
  border-radius: 999px;
  font: 500 0.875rem/1.4 system-ui, sans-serif;
  background: #eef6ee;
  color: #1d4d24;
}
.idle-badge[data-status="away"] {
  background: #f3f1ec;
  color: #5a5245;
}
.idle-badge__dot {
  inline-size: 0.5rem;
  block-size: 0.5rem;
  border-radius: 50%;
  background: currentColor;
  animation: idle-pulse 2s ease-in-out infinite;
}
.idle-badge[data-status="away"] .idle-badge__dot {
  animation: none;
  opacity: 0.5;
}
@keyframes idle-pulse {
  50% { opacity: 0.35; }
}
@media (prefers-reduced-motion: reduce) {
  .idle-badge__dot { animation: none; }
}
`;

// --- Demo: runs with `npm run ex:4` -----------------------------------------

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

console.log("server render (effects don't run):");
console.log(`  ${renderToStaticMarkup(<IdleBadge />)}`);
// → <p class="idle-badge" data-status="active"><span class="idle-badge__dot" aria-hidden="true"></span><span role="status">Active</span></p>

console.log("mount, idle, return, unmount:");
const fakeWindow = new EventTarget();
const cleanup = scoped((scope, signal) =>
  watchIdle(scope, signal, {
    target: fakeWindow,
    timeoutMs: 30,
    onChange: (status) => console.log(`  status → ${status}`),
  }),
);
await sleep(50);
fakeWindow.dispatchEvent(new Event("keydown"));
cleanup();
await sleep(50); // the re-armed timer was cleared…
fakeWindow.dispatchEvent(new Event("pointermove")); // …and the listeners removed
console.log("  quiet after cleanup");
// → status → away, status → active, quiet after cleanup

console.log("setup that throws halfway:");
try {
  scoped((scope, signal) => {
    signal.addEventListener("abort", () => console.log("  signal aborted"));
    scope.defer(() => console.log("  timer cleared"));
    throw new Error("config missing");
  });
} catch (error) {
  console.log(`  caught ${(error as Error).message}`);
}
// → timer cleared, signal aborted, caught config missing
