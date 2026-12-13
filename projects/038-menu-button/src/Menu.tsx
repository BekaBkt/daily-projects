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
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { moveIndex, typeahead } from "./navigation";
import { computePosition, type Align } from "./position";

/** How the item under focus was activated. Checkbox and radio items use it to decide whether to close. */
type Intent = "pointer" | "enter" | "space";

interface MenuContextValue {
  close: (returnFocus: boolean) => void;
  takeIntent: () => Intent;
}

const MenuContext = createContext<MenuContextValue | null>(null);

function useMenu(): MenuContextValue {
  const ctx = useContext(MenuContext);
  if (!ctx) throw new Error("Menu items must be rendered inside <Menu>.");
  return ctx;
}

const ITEM_SELECTOR = '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]';
const TYPEAHEAD_RESET_MS = 500;

function itemLabel(item: HTMLElement): string {
  return item.dataset.label ?? item.querySelector(".menu-item__label")?.textContent ?? "";
}

/* ------------------------------------------------------------------ Menu */

export interface MenuProps {
  /** Content of the trigger button. */
  trigger: ReactNode;
  /** Accessible name for an icon-only trigger. */
  triggerLabel?: string;
  /** Align the menu with the start or the end edge of the trigger. */
  align?: Align;
  triggerClassName?: string;
  children: ReactNode;
}

export function Menu({ trigger, triggerLabel, align = "start", triggerClassName, children }: MenuProps) {
  const id = useId();
  const triggerId = `${id}trigger`;
  const menuId = `${id}menu`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const initialFocus = useRef<"first" | "last">("first");
  const intent = useRef<Intent>("pointer");
  const typed = useRef({ query: "", timer: 0 });

  const openMenu = (focus: "first" | "last") => {
    initialFocus.current = focus;
    setOpen(true);
  };

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const context = useMemo<MenuContextValue>(
    () => ({
      close,
      takeIntent: () => {
        const value = intent.current;
        intent.current = "pointer";
        return value;
      },
    }),
    [close],
  );

  const getItems = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []);

  // Promote to the top layer, place next to the trigger and move focus in,
  // all before paint so the menu never flashes at the wrong spot.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const anchor = triggerRef.current;
    if (!open || !menu || !anchor) return;

    const usePopover = typeof menu.showPopover === "function";
    if (usePopover) {
      menu.setAttribute("popover", "manual");
      menu.showPopover();
    }

    const place = () => {
      const { top, left, side } = computePosition(
        anchor.getBoundingClientRect(),
        { width: menu.offsetWidth, height: menu.offsetHeight },
        { width: document.documentElement.clientWidth, height: window.innerHeight },
        align,
      );
      menu.style.top = `${top}px`;
      menu.style.left = `${left}px`;
      menu.dataset.side = side;
    };

    place();
    const items = getItems();
    items[initialFocus.current === "first" ? 0 : items.length - 1]?.focus({ preventScroll: true });

    window.addEventListener("resize", place);
    // Capture phase so scrolling any ancestor of the trigger repositions too.
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      if (usePopover && menu.isConnected && menu.matches(":popover-open")) menu.hidePopover();
    };
  }, [open, align]);

  // Light dismiss: a press anywhere outside the trigger and the menu closes
  // it without stealing focus back from whatever was clicked.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, close]);

  useEffect(() => () => window.clearTimeout(typed.current.timer), []);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(event.key === "ArrowDown" ? "first" : "last");
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = getItems();
    const current = items.indexOf(document.activeElement as HTMLElement);

    const next = moveIndex(event.key, current, items.length);
    if (next !== null) {
      event.preventDefault();
      items[next].focus();
      return;
    }

    switch (event.key) {
      case "Escape":
        event.preventDefault();
        close(true);
        return;
      case "Tab":
        // Focus the trigger synchronously and let the browser's default Tab
        // move on from there, so Tab / Shift+Tab land next to the button.
        close(true);
        return;
      case "Enter":
      case " ":
        event.preventDefault();
        if (current >= 0) {
          intent.current = event.key === "Enter" ? "enter" : "space";
          items[current].click();
        }
        return;
    }

    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const state = typed.current;
      window.clearTimeout(state.timer);
      state.query += event.key;
      state.timer = window.setTimeout(() => (state.query = ""), TYPEAHEAD_RESET_MS);

      const match = typeahead(items.map(itemLabel), current, state.query);
      if (match >= 0) items[match].focus();
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className={triggerClassName ?? "menu-trigger"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        onClick={() => (open ? close(false) : openMenu("first"))}
        onKeyDown={onTriggerKeyDown}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-labelledby={triggerId}
          className="menu"
          onKeyDown={onMenuKeyDown}
        >
          <MenuContext value={context}>{children}</MenuContext>
        </div>
      )}
    </>
  );
}

/* ----------------------------------------------------------------- Items */

interface ItemBaseProps {
  children: ReactNode;
  disabled?: boolean;
  /** Label used for typeahead when `children` isn't plain text. */
  textValue?: string;
}

// Menus move focus with the pointer, so keyboard and mouse never disagree
// about which item is "current".
function focusOnHover(event: PointerEvent<HTMLElement>) {
  if (document.activeElement !== event.currentTarget) event.currentTarget.focus({ preventScroll: true });
}

function CheckMark({ kind }: { kind: "check" | "dot" | "none" }) {
  return (
    <span className="menu-item__indicator" aria-hidden="true">
      {kind === "check" && (
        <svg viewBox="0 0 16 16" width="14" height="14">
          <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {kind === "dot" && (
        <svg viewBox="0 0 16 16" width="14" height="14">
          <circle cx="8" cy="8" r="3.5" fill="currentColor" />
        </svg>
      )}
    </span>
  );
}

export interface MenuItemProps extends ItemBaseProps {
  onSelect?: () => void;
  tone?: "default" | "danger";
}

export function MenuItem({ children, onSelect, disabled, textValue, tone = "default" }: MenuItemProps) {
  const { close, takeIntent } = useMenu();
  return (
    <div
      role="menuitem"
      tabIndex={-1}
      className="menu-item"
      data-tone={tone}
      data-label={textValue}
      aria-disabled={disabled || undefined}
      onPointerMove={focusOnHover}
      onClick={() => {
        takeIntent();
        if (disabled) return;
        // Return focus first so an action that opens a dialog can move it again.
        close(true);
        onSelect?.();
      }}
    >
      <CheckMark kind="none" />
      <span className="menu-item__label">{children}</span>
    </div>
  );
}

export interface MenuCheckboxItemProps extends ItemBaseProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

/** Space and clicks toggle and keep the menu open; Enter toggles and closes. */
export function MenuCheckboxItem({ children, checked, onCheckedChange, disabled, textValue }: MenuCheckboxItemProps) {
  const { close, takeIntent } = useMenu();
  return (
    <div
      role="menuitemcheckbox"
      tabIndex={-1}
      className="menu-item"
      data-label={textValue}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      onPointerMove={focusOnHover}
      onClick={() => {
        const intent = takeIntent();
        if (disabled) return;
        onCheckedChange(!checked);
        if (intent === "enter") close(true);
      }}
    >
      <CheckMark kind={checked ? "check" : "none"} />
      <span className="menu-item__label">{children}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- Groups */

export function MenuSeparator() {
  return <div role="separator" className="menu-separator" />;
}

export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="menu-group">
      {/* Names the group through aria-labelledby; hidden so it isn't read twice as stray text. */}
      <div id={labelId} className="menu-group__label" aria-hidden="true">
        {label}
      </div>
      {children}
    </div>
  );
}

interface RadioContextValue {
  value: string;
  onValueChange: (value: string) => void;
}

const RadioContext = createContext<RadioContextValue | null>(null);

export interface MenuRadioGroupProps<T extends string> {
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  children: ReactNode;
}

export function MenuRadioGroup<T extends string>({ label, value, onValueChange, children }: MenuRadioGroupProps<T>) {
  const ctx = useMemo<RadioContextValue>(
    () => ({ value, onValueChange: (next) => onValueChange(next as T) }),
    [value, onValueChange],
  );
  return (
    <MenuGroup label={label}>
      <RadioContext value={ctx}>{children}</RadioContext>
    </MenuGroup>
  );
}

export interface MenuRadioItemProps extends ItemBaseProps {
  value: string;
}

export function MenuRadioItem({ children, value, disabled, textValue }: MenuRadioItemProps) {
  const { close, takeIntent } = useMenu();
  const radio = useContext(RadioContext);
  if (!radio) throw new Error("<MenuRadioItem> must be rendered inside <MenuRadioGroup>.");
  const checked = radio.value === value;

  return (
    <div
      role="menuitemradio"
      tabIndex={-1}
      className="menu-item"
      data-label={textValue}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      onPointerMove={focusOnHover}
      onClick={() => {
        const intent = takeIntent();
        if (disabled) return;
        if (!checked) radio.onValueChange(value);
        if (intent === "enter") close(true);
      }}
    >
      <CheckMark kind={checked ? "dot" : "none"} />
      <span className="menu-item__label">{children}</span>
    </div>
  );
}
