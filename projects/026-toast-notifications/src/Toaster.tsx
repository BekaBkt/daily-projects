import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { toast as defaultToast } from "./toast";
import type { Toast, ToastStore, ToastTone } from "./toast-store";

export type Placement = "top-center" | "top-end" | "bottom-center" | "bottom-end";

interface ToasterProps {
  store?: ToastStore;
  placement?: Placement;
  /** `KeyboardEvent.key` that moves focus into the toasts. */
  hotkey?: string;
  label?: string;
}

interface Announcement {
  key: string;
  text: string;
  urgent: boolean;
}

const ANNOUNCEMENT_TTL = 7_000;
const SWIPE_SLOP = 4;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isOpen = (el: HTMLElement) => el.dataset.state === "open";

function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

function announcementText(toast: Toast, hotkey: string): string {
  const parts = [toast.title, toast.description];
  if (toast.action) parts.push(`${toast.action.label} available, press ${hotkey} to reach it`);
  return parts.filter(Boolean).join(". ");
}

export function Toaster({
  store = defaultToast.store,
  placement = "bottom-end",
  hotkey = "F8",
  label = "Notifications",
}: ToasterProps) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const listRef = useRef<HTMLOListElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const [pageHidden, setPageHidden] = useState(() => document.hidden);
  const paused = hovered || focused || swiping || pageHidden;

  useEffect(() => {
    const onChange = () => setPageHidden(document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // F8 (or whatever hotkey) jumps to the first open toast from anywhere on the page.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== hotkey || event.defaultPrevented) return;
      const first = listRef.current?.querySelector<HTMLElement>('[data-toast][data-state="open"]');
      if (!first) return;
      event.preventDefault();
      first.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [hotkey]);

  // New and updated toasts are announced by appending a node to a live region that
  // was already in the DOM; a freshly mounted region is often not read at all.
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const announcedRef = useRef(new Set<string>());
  useEffect(() => {
    const fresh: Announcement[] = [];
    for (const t of state.active) {
      const key = `${t.id}:${t.version}`;
      if (!t.open || announcedRef.current.has(key)) continue;
      announcedRef.current.add(key);
      fresh.push({ key, text: announcementText(t, hotkey), urgent: t.tone === "error" });
    }
    if (fresh.length === 0) return;
    setAnnouncements((list) => [...list, ...fresh]);
    window.setTimeout(() => {
      setAnnouncements((list) => list.filter((a) => !fresh.includes(a)));
    }, ANNOUNCEMENT_TTL);
  }, [state.active, hotkey]);

  // Whatever closed the focused toast (Escape, a button, a swipe, a timer, toast.dismiss()),
  // focus moves to a neighbour, or back to where it was before entering the region.
  useLayoutEffect(() => {
    const list = listRef.current;
    const active = document.activeElement;
    if (!list || !(active instanceof HTMLElement) || !list.contains(active)) return;
    const current = active.closest<HTMLElement>("[data-toast]");
    if (!current || isOpen(current)) return;

    const items = [...list.querySelectorAll<HTMLElement>("[data-toast]")];
    const index = items.indexOf(current);
    const next =
      items.slice(index + 1).find(isOpen) ?? items.slice(0, index).reverse().find(isOpen);
    if (next) {
      next.focus();
      return;
    }
    const back = returnFocusRef.current;
    returnFocusRef.current = null;
    if (back?.isConnected) back.focus();
    else active.blur();
  }, [state]);

  const onFocus = (event: FocusEvent<HTMLOListElement>) => {
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !event.currentTarget.contains(from)) {
      returnFocusRef.current = from;
    }
    setFocused(true);
  };

  const onBlur = (event: FocusEvent<HTMLOListElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    returnFocusRef.current = null;
    setFocused(false);
  };

  // Keep DOM order equal to visual order so Tab walks the stack top to bottom.
  const ordered = placement.startsWith("top") ? [...state.active].reverse() : state.active;
  const polite = announcements.filter((a) => !a.urgent);
  const urgent = announcements.filter((a) => a.urgent);

  return createPortal(
    <>
      <section className="toaster" data-placement={placement} aria-label={`${label} (${hotkey})`}>
        <ol
          ref={listRef}
          className="toast-list"
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={onFocus}
          onBlur={onBlur}
        >
          {ordered.map((t) => (
            <ToastItem
              key={t.id}
              toast={t}
              paused={paused}
              onDismiss={() => store.dismiss(t.id)}
              onRemove={() => store.remove(t.id)}
              onSwipingChange={setSwiping}
            />
          ))}
        </ol>
      </section>
      <div className="sr-only" aria-live="polite">
        {polite.map((a) => (
          <p key={a.key}>{a.text}</p>
        ))}
      </div>
      <div className="sr-only" aria-live="assertive">
        {urgent.map((a) => (
          <p key={a.key}>{a.text}</p>
        ))}
      </div>
    </>,
    document.body,
  );
}

/** Counts down only while not paused, and keeps the time that was left across pauses. */
function useAutoDismiss(duration: number, paused: boolean, resetKey: number, onExpire: () => void) {
  const expire = useLatest(onExpire);
  const remaining = useRef(duration);

  useEffect(() => {
    remaining.current = duration;
  }, [duration, resetKey]);

  useEffect(() => {
    if (paused || !Number.isFinite(duration)) return;
    const startedAt = performance.now();
    const timer = window.setTimeout(() => expire.current(), Math.max(0, remaining.current));
    return () => {
      window.clearTimeout(timer);
      remaining.current -= performance.now() - startedAt;
    };
  }, [paused, duration, resetKey, expire]);
}

interface ToastItemProps {
  toast: Toast;
  paused: boolean;
  onDismiss: () => void;
  onRemove: () => void;
  onSwipingChange: (swiping: boolean) => void;
}

type SwipeState = "idle" | "move" | "end";

function ToastItem({ toast, paused, onDismiss, onRemove, onSwipingChange }: ToastItemProps) {
  const ref = useRef<HTMLLIElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const remove = useLatest(onRemove);
  const drag = useRef<{ pointerId: number; startX: number; dx: number; moving: boolean } | null>(
    null,
  );
  const [swipe, setSwipe] = useState<SwipeState>("idle");
  const timerPaused = paused || !toast.open;

  useAutoDismiss(toast.duration, timerPaused, toast.version, onDismiss);

  // Don't leave the whole stack paused if this toast goes away mid-drag.
  const swipingChange = useLatest(onSwipingChange);
  useEffect(
    () => () => {
      if (drag.current?.moving) swipingChange.current(false);
    },
    [swipingChange],
  );

  // Removal normally waits for the exit animation; the timeout covers the cases where
  // animationend never fires (reduced motion, a hidden tab, styles not loaded).
  useEffect(() => {
    if (toast.open) return;
    if (prefersReducedMotion()) {
      remove.current();
      return;
    }
    const fallback = window.setTimeout(() => remove.current(), 600);
    return () => window.clearTimeout(fallback);
  }, [toast.open, remove]);

  const setOffset = (px: number) => ref.current?.style.setProperty("--swipe-x", `${px}px`);

  const onPointerDown = (event: PointerEvent<HTMLLIElement>) => {
    if (event.button !== 0 || !toast.open) return;
    if ((event.target as HTMLElement).closest("button, a")) return;
    drag.current = { pointerId: event.pointerId, startX: event.clientX, dx: 0, moving: false };
  };

  const onPointerMove = (event: PointerEvent<HTMLLIElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== event.pointerId) return;
    d.dx = event.clientX - d.startX;
    if (!d.moving && Math.abs(d.dx) > SWIPE_SLOP) {
      d.moving = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setSwipe("move");
      onSwipingChange(true);
    }
    if (d.moving) setOffset(d.dx);
  };

  const endDrag = (event: PointerEvent<HTMLLIElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!d.moving) return;
    onSwipingChange(false);

    const threshold = Math.min(100, event.currentTarget.offsetWidth * 0.4);
    if (!cancelled && Math.abs(d.dx) > threshold) {
      event.currentTarget.style.setProperty("--swipe-dir", String(Math.sign(d.dx)));
      setSwipe("end");
      onDismiss();
    } else {
      setSwipe("idle");
      setOffset(0);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onDismiss();
  };

  return (
    <li
      ref={ref}
      className="toast"
      data-toast=""
      data-tone={toast.tone}
      data-state={toast.open ? "open" : "closed"}
      data-swipe={swipe}
      tabIndex={toast.open ? 0 : -1}
      aria-labelledby={titleId}
      aria-describedby={toast.description ? descriptionId : undefined}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && !toast.open) remove.current();
      }}
    >
      <ToneIcon tone={toast.tone} />
      <div className="toast-body">
        <p id={titleId} className="toast-title">
          {toast.title}
        </p>
        {toast.description && (
          <p id={descriptionId} className="toast-description">
            {toast.description}
          </p>
        )}
      </div>
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.action?.onClick();
            onDismiss();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        className="toast-close"
        aria-label="Dismiss notification"
        onClick={onDismiss}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
      {Number.isFinite(toast.duration) && (
        <span
          key={toast.version}
          className="toast-progress"
          aria-hidden="true"
          style={{
            animationDuration: `${toast.duration}ms`,
            animationPlayState: timerPaused ? "paused" : "running",
          }}
        />
      )}
    </li>
  );
}

function ToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === "loading") return <span className="toast-icon spinner" aria-hidden="true" />;
  const paths: Record<Exclude<ToastTone, "loading">, string> = {
    neutral: "M10 9v5M10 6.2v.1",
    success: "M6.5 10.2l2.3 2.3 4.7-5",
    error: "M10 6v4.5M10 13.6v.1",
  };
  return (
    <svg className="toast-icon" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8" />
      <path d={paths[tone]} />
    </svg>
  );
}
