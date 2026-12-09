import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  describeVisible,
  firstSlideAt,
  fullyVisible,
  nearestPosition,
  snapPositions,
  stepIndex,
} from "./carousel-math";

type CarouselProps = {
  /** Accessible name of the carousel, e.g. "Winter trips". */
  label: string;
  /** One child per slide. */
  children: ReactNode;
  /** Rotate slides automatically. Starts paused when the user prefers reduced motion. */
  autoplay?: boolean;
  /** Time each slide stays up while rotating, in ms. */
  interval?: number;
  /** Wrap from the last slide back to the first (and the other way round). */
  loop?: boolean;
  className?: string;
};

/* ---------- browser state as external stores ---------- */

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const mql = window.matchMedia(REDUCED_MOTION);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}
const getReducedMotion = () => window.matchMedia(REDUCED_MOTION).matches;

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const getPageVisible = () => document.visibilityState === "visible";

/** Scroll events stop for this long before a programmatic scroll counts as settled. */
const SETTLE_MS = 120;

type Layout = {
  /** Scroll offsets the track can stop at, one per step of the picker. */
  positions: number[];
  /** First slide resting at each position. */
  leading: number[];
  /** Slides that are fully in view. */
  visible: number[];
};

const sameList = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

export function Carousel({
  label,
  children,
  autoplay = false,
  interval = 6000,
  loop = true,
  className,
}: CarouselProps) {
  const slides = Children.toArray(children);
  const count = slides.length;

  const id = useId();
  const trackId = `${id}-track`;
  const rootRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const rotationButtonRef = useRef<HTMLButtonElement>(null);
  /** Slide a programmatic scroll is heading to; scroll sync waits until it lands. */
  const targetRef = useRef<number | null>(null);

  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => false);
  const pageVisible = useSyncExternalStore(subscribeVisibility, getPageVisible, () => true);

  const canRotate = autoplay && count > 1;
  /** Current snap position (not slide): with several slides in view they differ. */
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<Layout>({ positions: [0], leading: [0], visible: [0] });
  const steps = layout.positions.length;
  const [playing, setPlaying] = useState(() => canRotate && !reducedMotion);
  const [hovered, setHovered] = useState(false);
  const [onScreen, setOnScreen] = useState(true);

  // "playing" is the user's choice; "rotating" is whether the timer runs right now.
  const rotating = canRotate && steps > 1 && playing && !hovered && pageVisible && onScreen;

  useEffect(() => {
    if (reducedMotion) setPlaying(false);
  }, [reducedMotion]);

  /* ---------- scrolling ---------- */

  /** Read geometry from the DOM and work out positions, current step and visible slides. */
  const measure = useCallback((syncIndex: boolean) => {
    const track = trackRef.current;
    if (!track) return;
    const slideEls = Array.from(track.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement,
    );
    const offsets = slideEls.map((el) => el.offsetLeft);
    const maxScroll = track.scrollWidth - track.clientWidth;
    const positions = snapPositions(offsets, maxScroll);
    const leading = firstSlideAt(offsets, positions, maxScroll);
    const current = nearestPosition(track.scrollLeft, positions);

    let visible = fullyVisible(
      slideEls.map((el) => ({ start: el.offsetLeft, end: el.offsetLeft + el.offsetWidth })),
      track.scrollLeft,
      track.scrollLeft + track.clientWidth,
    );
    // A slide wider than the track is never fully visible; fall back to the leading one.
    if (visible.length === 0) visible = [leading[current] ?? 0];

    // Bail out with the same object when nothing changed, so scrolling doesn't re-render.
    setLayout((prev) =>
      sameList(prev.positions, positions) &&
      sameList(prev.leading, leading) &&
      sameList(prev.visible, visible)
        ? prev
        : { positions, leading, visible },
    );
    if (syncIndex) setIndex(current);
  }, []);

  const scrollToIndex = useCallback(
    (target: number) => {
      const track = trackRef.current;
      const left = layout.positions[target];
      if (!track || left === undefined) return;

      setIndex(target);
      // If nothing will scroll, no scroll events come to settle the target.
      if (Math.abs(track.scrollLeft - left) < 1) return;

      targetRef.current = target;
      track.scrollTo({ left, behavior: reducedMotion ? "auto" : "smooth" });
    },
    [layout.positions, reducedMotion],
  );

  // Measure before the first paint, and again whenever the track or slides resize.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    measure(true);
    const observer = new ResizeObserver(() => measure(targetRef.current === null));
    observer.observe(track);
    for (const slide of Array.from(track.children)) observer.observe(slide);
    return () => observer.disconnect();
  }, [measure, count]);

  // Keep the current step in sync with scrolling the user does (swipe, trackpad, keys).
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    let frame = 0;
    let settleTimer = 0;

    const settle = () => {
      targetRef.current = null;
      measure(true);
    };

    const onScroll = () => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(settle, SETTLE_MS);
      // A smooth scroll from 1 to 5 passes 2, 3 and 4; don't flash those.
      if (targetRef.current !== null) return;
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          measure(true);
        });
      }
    };

    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
    };
  }, [measure]);

  /* ---------- autoplay ---------- */

  // Only rotate while at least part of the carousel is on screen.
  useEffect(() => {
    const root = rootRef.current;
    if (!canRotate || !root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setOnScreen(entry.isIntersecting);
      },
      { threshold: 0.25 },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [canRotate]);

  // A timeout per slide (not an interval) so every slide, including one the
  // user just picked, gets the full time.
  useEffect(() => {
    if (!rotating) return;
    const timer = window.setTimeout(() => {
      scrollToIndex(stepIndex(index, 1, steps, true));
    }, interval);
    return () => window.clearTimeout(timer);
  }, [rotating, index, steps, interval, scrollToIndex]);

  /* ---------- interaction ---------- */

  const stop = () => setPlaying(false);

  const go = (delta: number) => {
    stop();
    scrollToIndex(stepIndex(index, delta, steps, loop));
  };

  const goTo = (target: number) => {
    stop();
    scrollToIndex(target);
  };

  // Focus anywhere but the play/pause button stops rotation for good,
  // so content never moves away from someone reading or tabbing through it.
  const handleFocus = (event: FocusEvent<HTMLElement>) => {
    if (event.target !== rotationButtonRef.current) stop();
  };

  const handleControlsKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const actions: Record<string, () => void> = {
      ArrowLeft: () => go(-1),
      ArrowRight: () => go(1),
      Home: () => goTo(0),
      End: () => goTo(steps - 1),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const atStart = !loop && index === 0;
  const atEnd = !loop && index === steps - 1;

  return (
    <section
      ref={rootRef}
      className={["carousel", className].filter(Boolean).join(" ")}
      aria-roledescription="carousel"
      aria-label={label}
      onFocus={handleFocus}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <div className="carousel__controls" onKeyDown={handleControlsKeyDown}>
        {canRotate && (
          <button
            ref={rotationButtonRef}
            type="button"
            className="carousel__button"
            aria-label={playing ? "Stop automatic slide show" : "Start automatic slide show"}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
        )}

        <div className="carousel__dots" role="group" aria-label="Choose slide">
          {layout.positions.map((_, i) => (
            <button
              key={i}
              type="button"
              className="carousel__dot"
              aria-label={`Show slide ${(layout.leading[i] ?? i) + 1}`}
              aria-current={i === index ? "true" : undefined}
              aria-controls={trackId}
              onClick={() => goTo(i)}
            />
          ))}
        </div>

        <button
          type="button"
          className="carousel__button"
          aria-label="Previous slide"
          aria-controls={trackId}
          aria-disabled={atStart || undefined}
          onClick={() => !atStart && go(-1)}
        >
          <ChevronIcon direction="left" />
        </button>
        <button
          type="button"
          className="carousel__button"
          aria-label="Next slide"
          aria-controls={trackId}
          aria-disabled={atEnd || undefined}
          onClick={() => !atEnd && go(1)}
        >
          <ChevronIcon direction="right" />
        </button>
      </div>

      <div
        id={trackId}
        ref={trackRef}
        className="carousel__track"
        onPointerDown={stop}
      >
        {slides.map((slide, i) => (
          <div
            key={isValidElement(slide) && slide.key != null ? slide.key : i}
            className="carousel__slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}`}
            // Partly hidden slides can't take focus, so Tab never scrolls the track sideways.
            inert={!layout.visible.includes(i)}
          >
            {slide}
          </div>
        ))}
      </div>

      {canRotate && (
        <div className="carousel__progress" aria-hidden="true">
          {/* Remounts whenever the timer restarts, so the bar matches it. */}
          {rotating && (
            <span key={index} style={{ animationDuration: `${interval}ms` }} />
          )}
        </div>
      )}

      {/* Silent while rotating; otherwise announces the new slide after a change. */}
      <p className="visually-hidden" aria-live={playing ? "off" : "polite"} aria-atomic="true">
        {describeVisible(layout.visible, count)}
      </p>
    </section>
  );
}

/* ---------- icons ---------- */

function ChevronIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d={direction === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
      <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
    </svg>
  );
}
