import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { getTargetIndex, type Orientation } from "./roving";

export type Activation = "automatic" | "manual";

interface TabsContextValue {
  value: string;
  select: (value: string) => void;
  orientation: Orientation;
  activation: Activation;
  tabId: (value: string) => string;
  panelId: (value: string) => string;
}

interface TabListContextValue {
  /** The tab that currently holds focus, or `null` when focus is outside the list. */
  focused: string | null;
  setFocused: (value: string) => void;
}

const TabsContext = createContext<TabsContextValue | null>(null);
const TabListContext = createContext<TabListContextValue | null>(null);

function useTabsContext(component: string): TabsContextValue {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error(`<${component}> must be rendered inside <Tabs>`);
  return ctx;
}

function useTabListContext(): TabListContextValue {
  const ctx = useContext(TabListContext);
  if (!ctx) throw new Error("<Tab> must be rendered inside <TabList>");
  return ctx;
}

/* ------------------------------------------------------------------ Tabs */

type ValueProps =
  | { value: string; onValueChange: (value: string) => void; defaultValue?: never }
  | { defaultValue: string; onValueChange?: (value: string) => void; value?: never };

export type TabsProps = ValueProps & {
  orientation?: Orientation;
  /**
   * `automatic`: arrow keys select the tab they land on (good for cheap panels).
   * `manual`: arrow keys only move focus, Enter or Space selects.
   */
  activation?: Activation;
  className?: string;
  children: ReactNode;
};

export function Tabs({
  value: controlledValue,
  defaultValue,
  onValueChange,
  orientation = "horizontal",
  activation = "automatic",
  className,
  children,
}: TabsProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue ?? "");
  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : uncontrolledValue;

  const select = useCallback(
    (next: string) => {
      if (next === value) return;
      if (!isControlled) setUncontrolledValue(next);
      onValueChange?.(next);
    },
    [value, isControlled, onValueChange],
  );

  const baseId = useId();
  const ctx = useMemo<TabsContextValue>(
    () => ({
      value,
      select,
      orientation,
      activation,
      tabId: (v) => `${baseId}-tab-${encodeURIComponent(v)}`,
      panelId: (v) => `${baseId}-panel-${encodeURIComponent(v)}`,
    }),
    [value, select, orientation, activation, baseId],
  );

  return (
    <TabsContext.Provider value={ctx}>
      <div className={["tabs", className].filter(Boolean).join(" ")} data-orientation={orientation}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

/* --------------------------------------------------------------- TabList */

interface IndicatorRect {
  start: number;
  size: number;
}

/**
 * Measures the selected tab relative to the list (the list is the offset
 * parent). It re-measures after every render, which also catches changes
 * that don't resize anything, like flipping `dir`, and whenever the list or
 * a tab resizes, e.g. when fonts load or a label changes.
 */
function useIndicator(
  listRef: RefObject<HTMLDivElement | null>,
  orientation: Orientation,
): { rect: IndicatorRect | null; ready: boolean } {
  const [rect, setRect] = useState<IndicatorRect | null>(null);
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!tab) {
      setRect(null);
      return;
    }
    const next =
      orientation === "horizontal"
        ? { start: tab.offsetLeft, size: tab.offsetWidth }
        : { start: tab.offsetTop, size: tab.offsetHeight };
    // Returning the previous object bails out of the re-render.
    setRect((prev) => (prev && prev.start === next.start && prev.size === next.size ? prev : next));
  }, [listRef, orientation]);

  useLayoutEffect(measure);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    list.querySelectorAll('[role="tab"]').forEach((tab) => observer.observe(tab));
    return () => observer.disconnect();
  }, [listRef, measure]);

  // Turn transitions on only after the first position is painted, so the
  // indicator doesn't slide in from 0 on page load.
  useEffect(() => {
    if (!rect || ready) return;
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, [rect, ready]);

  return { rect, ready };
}

function getTabs(list: HTMLElement): HTMLButtonElement[] {
  return Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
}

export type TabListProps = {
  className?: string;
  children: ReactNode;
} & ({ "aria-label": string } | { "aria-labelledby": string });

export function TabList({ className, children, ...labelling }: TabListProps) {
  const tabs = useTabsContext("TabList");
  const listRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const { rect, ready } = useIndicator(listRef, tabs.orientation);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = listRef.current;
    if (!list || event.altKey || event.ctrlKey || event.metaKey) return;

    const items = getTabs(list);
    const current = items.findIndex((tab) => tab === document.activeElement);
    if (current === -1) return;

    const target = getTargetIndex(
      event.key,
      current,
      items.map((tab) => tab.disabled),
      {
        orientation: tabs.orientation,
        direction: getComputedStyle(list).direction === "rtl" ? "rtl" : "ltr",
      },
    );
    if (target === null) return;

    event.preventDefault();
    const tab = items[target];
    tab.focus();
    const next = tab.dataset.value;
    if (tabs.activation === "automatic" && next !== undefined) tabs.select(next);
  };

  // When focus leaves the list, the roving tab stop goes back to the
  // selected tab, so Tab-ing back in always lands on it.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(null);
  };

  const listCtx = useMemo<TabListContextValue>(() => ({ focused, setFocused }), [focused]);

  const indicatorStyle = rect
    ? ({ "--indicator-start": `${rect.start}px`, "--indicator-size": `${rect.size}px` } as CSSProperties)
    : undefined;

  return (
    <TabListContext.Provider value={listCtx}>
      <div
        ref={listRef}
        role="tablist"
        aria-orientation={tabs.orientation}
        className={["tab-list", className].filter(Boolean).join(" ")}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        style={indicatorStyle}
        {...labelling}
      >
        {children}
        {rect && <span className="tab-indicator" data-ready={ready || undefined} aria-hidden="true" />}
      </div>
    </TabListContext.Provider>
  );
}

/* ------------------------------------------------------------------- Tab */

export interface TabProps {
  value: string;
  disabled?: boolean;
  children: ReactNode;
}

export function Tab({ value, disabled = false, children }: TabProps) {
  const tabs = useTabsContext("Tab");
  const list = useTabListContext();
  const ref = useRef<HTMLButtonElement>(null);
  const selected = tabs.value === value;
  const tabbable = (list.focused ?? tabs.value) === value;

  // Keep the selected tab visible in a scrolling list. Only reacts to the
  // tab becoming selected, so nothing scrolls on first render.
  const wasSelected = useRef(selected);
  useEffect(() => {
    if (selected && !wasSelected.current) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      ref.current?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: reduced ? "auto" : "smooth",
      });
    }
    wasSelected.current = selected;
  }, [selected]);

  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      id={tabs.tabId(value)}
      aria-selected={selected}
      aria-controls={tabs.panelId(value)}
      tabIndex={tabbable ? 0 : -1}
      disabled={disabled}
      data-value={value}
      className="tab"
      onClick={() => tabs.select(value)}
      onFocus={() => list.setFocused(value)}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------- TabPanel */

export interface TabPanelProps {
  value: string;
  /** Keep the content mounted while hidden, e.g. to preserve form state. */
  keepMounted?: boolean;
  className?: string;
  children: ReactNode;
}

export function TabPanel({ value, keepMounted = false, className, children }: TabPanelProps) {
  const tabs = useTabsContext("TabPanel");
  const selected = tabs.value === value;

  // The panel element always exists so `aria-controls` never points at
  // nothing; only its content is conditional.
  return (
    <div
      role="tabpanel"
      id={tabs.panelId(value)}
      aria-labelledby={tabs.tabId(value)}
      hidden={!selected}
      tabIndex={0}
      className={["tab-panel", className].filter(Boolean).join(" ")}
    >
      {selected || keepMounted ? children : null}
    </div>
  );
}
