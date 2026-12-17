import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  GRID_KEYS,
  addMonths,
  clampDay,
  formatInput,
  formatPattern,
  isOutOfRange,
  isSameDay,
  isSameMonth,
  monthGrid,
  moveFocus,
  parseInput,
  startOfDay,
  weekStartFor,
  weekdayNames,
} from "./calendar";
import type { GridKey } from "./calendar";

export interface DatePickerProps {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  locale?: string;
  min?: Date | null;
  max?: Date | null;
  /** Days that are in range but can't be picked (sold out, weekends...). */
  isDateUnavailable?: (date: Date) => boolean;
  /** Shown under the field, e.g. why some days are unavailable. */
  description?: string;
  required?: boolean;
}

const FOCUSABLE = 'button:not([disabled]), [tabindex="0"]';

const Chevron = ({ flip }: { flip?: boolean }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
    <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const CalendarIcon = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <rect x="3" y="4.5" width="14" height="12.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path d="M3 8.5h14M7 2.75v3.5M13 2.75v3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export function DatePicker({
  label,
  value,
  onChange,
  locale = navigator.language,
  min = null,
  max = null,
  isDateUnavailable,
  description,
  required,
}: DatePickerProps) {
  const id = useId();
  const inputId = `${id}-input`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const dialogId = `${id}-dialog`;
  const headingId = `${id}-heading`;

  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => (value ? formatInput(value, locale) : ""));
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(() => clampDay(value ?? startOfDay(new Date()), min, max));

  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLTableElement>(null);
  // Only move DOM focus to a cell when the user is driving the grid, not
  // when the month changes from the prev/next buttons.
  const focusCellOnRender = useRef(false);

  const today = startOfDay(new Date());
  const weekStart = useMemo(() => weekStartFor(locale), [locale]);
  const weekdays = useMemo(() => weekdayNames(locale, weekStart), [locale, weekStart]);
  const pattern = useMemo(() => formatPattern(locale), [locale]);
  const rtl = useMemo(() => {
    try {
      const loc = new Intl.Locale(locale) as Intl.Locale & { getTextInfo?: () => { direction: string } };
      return loc.getTextInfo?.().direction === "rtl";
    } catch {
      return false;
    }
  }, [locale]);

  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(focused);
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
  const weeks = monthGrid(focused.getFullYear(), focused.getMonth(), weekStart);

  const isSelectable = (d: Date) => !isOutOfRange(d, min, max) && !isDateUnavailable?.(d);

  // Keep the text field in sync when the value or locale changes from outside.
  useEffect(() => {
    setText(value ? formatInput(value, locale) : "");
    setError(null);
  }, [value, locale]);

  useLayoutEffect(() => {
    if (!open || !focusCellOnRender.current) return;
    focusCellOnRender.current = false;
    gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  });

  // Close on a press outside, without stealing focus from where it lands.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function openDialog() {
    setFocused(clampDay(value ?? today, min, max));
    focusCellOnRender.current = true;
    setOpen(true);
  }

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }

  function select(d: Date) {
    if (!isSelectable(d)) return;
    onChange(d);
    close();
  }

  function commitText() {
    if (!text.trim()) {
      setError(required ? "Enter a date." : null);
      if (value) onChange(null);
      return;
    }
    const parsed = parseInput(text, locale);
    if (!parsed) return setError(`That isn't a valid date. Use ${pattern}.`);
    if (isOutOfRange(parsed, min, max)) return setError("That date is outside the allowed range.");
    if (isDateUnavailable?.(parsed)) return setError("That date isn't available.");
    setError(null);
    if (!isSameDay(parsed, value)) onChange(parsed);
    // Normalise "1/5/26" to "01/05/2026" even if the value didn't change.
    setText(formatInput(parsed, locale));
  }

  function onInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") commitText();
    if (event.key === "ArrowDown" && event.altKey) {
      event.preventDefault();
      openDialog();
    }
  }

  function onGridKeyDown(event: ReactKeyboardEvent<HTMLTableElement>) {
    if (GRID_KEYS.has(event.key)) {
      event.preventDefault();
      focusCellOnRender.current = true;
      setFocused((current) =>
        moveFocus(current, event.key as GridKey, { weekStart, rtl, shift: event.shiftKey, min, max }),
      );
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      select(focused);
    }
  }

  function onDialogKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) return;
    // aria-modal only tells assistive tech; keep keyboard focus inside too.
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const prevMonth = addMonths(focused, -1);
  const nextMonth = addMonths(focused, 1);
  const prevDisabled = !!min && prevMonth < startOfDay(min) && !isSameMonth(prevMonth, min);
  const nextDisabled = !!max && nextMonth > startOfDay(max) && !isSameMonth(nextMonth, max);
  const monthName = (d: Date) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(d);

  const describedBy = error ? `${hintId} ${errorId}` : hintId;

  return (
    <div className="dp" ref={rootRef} lang={locale} dir={rtl ? "rtl" : undefined}>
      <label className="dp-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="dp-anchor">
        <div className="dp-field" data-invalid={error ? "" : undefined}>
          <input
            id={inputId}
            className="dp-input"
            inputMode="numeric"
            autoComplete="off"
            placeholder={pattern}
            value={text}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            onChange={(e) => setText(e.target.value)}
            onBlur={commitText}
            onKeyDown={onInputKeyDown}
          />
          <button
            ref={buttonRef}
            type="button"
            className="dp-trigger"
            aria-label={value ? `Change date, ${fullDate.format(value)}` : "Choose date"}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? dialogId : undefined}
            onClick={() => (open ? close() : openDialog())}
          >
            <CalendarIcon />
          </button>
        </div>
        {open && (
          <div
            ref={dialogRef}
            id={dialogId}
            className="dp-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={headingId}
            onKeyDown={onDialogKeyDown}
          >
            <div className="dp-header">
              <button
                type="button"
                className="dp-nav"
                aria-label={`Previous month, ${monthName(prevMonth)}`}
                disabled={prevDisabled}
                onClick={() => setFocused(clampDay(prevMonth, min, max))}
              >
                <Chevron flip={rtl} />
              </button>
              <h2 id={headingId} className="dp-heading" aria-live="polite">
                {monthLabel}
              </h2>
              <button
                type="button"
                className="dp-nav"
                aria-label={`Next month, ${monthName(nextMonth)}`}
                disabled={nextDisabled}
                onClick={() => setFocused(clampDay(nextMonth, min, max))}
              >
                <Chevron flip={!rtl} />
              </button>
            </div>

            <table ref={gridRef} className="dp-grid" role="grid" aria-labelledby={headingId} onKeyDown={onGridKeyDown}>
              <thead>
                <tr>
                  {weekdays.map((w) => (
                    <th key={w.long} scope="col" abbr={w.long}>
                      {w.narrow}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <tr key={week[0].toDateString()}>
                    {week.map((d) => {
                      const isFocused = isSameDay(d, focused);
                      const selectable = isSelectable(d);
                      return (
                        <td
                          key={d.toDateString()}
                          className="dp-day"
                          tabIndex={isFocused ? 0 : -1}
                          aria-label={fullDate.format(d)}
                          aria-selected={isSameDay(d, value)}
                          aria-disabled={selectable ? undefined : true}
                          aria-current={isSameDay(d, today) ? "date" : undefined}
                          data-outside={isSameMonth(d, focused) ? undefined : ""}
                          onClick={() => {
                            setFocused(clampDay(d, min, max));
                            select(d);
                          }}
                        >
                          {d.getDate()}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="dp-footer">
              <button
                type="button"
                className="dp-link"
                disabled={!isSelectable(today)}
                onClick={() => select(today)}
              >
                Today
              </button>
              <button type="button" className="dp-link" onClick={() => close()}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
      <p id={hintId} className="dp-hint">
        {description ? `${description} ` : ""}Format: {pattern}
      </p>
      <p id={errorId} className="dp-error" aria-live="polite">
        {error}
      </p>

    </div>
  );
}
