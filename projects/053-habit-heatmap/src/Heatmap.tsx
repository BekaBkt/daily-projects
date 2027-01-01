import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { addDays, fromKey, toKey, weekdayIndex, type Counts, type DayKey } from "./dates";
import { MAX_LEVEL } from "./useHabits";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthFormat = new Intl.DateTimeFormat(undefined, { month: "short" });
const dayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

export function describeDay(key: DayKey, count: number): string {
  const amount = count === 0 ? "no check-ins" : count === 1 ? "1 check-in" : `${count} check-ins`;
  return `${dayFormat.format(fromKey(key))}: ${amount}`;
}

interface HeatmapProps {
  label: string;
  weeks: Date[][];
  today: Date;
  counts: Counts;
  onSet: (day: DayKey, count: number) => void;
  onFocusDay?: (day: DayKey) => void;
}

export function Heatmap({ label, weeks, today, counts, onSet, onFocusDay }: HeatmapProps) {
  const todayKey = toKey(today);
  const firstDay = weeks[0][0];
  const [focused, setFocused] = useState<DayKey>(todayKey);
  const cellRefs = useRef(new Map<DayKey, HTMLTableCellElement>());
  const moveFocus = useRef(false);

  // Keep the roving tab stop inside the visible range when the window moves.
  const focusedDate = fromKey(focused);
  const inRange = focusedDate >= firstDay && focused <= todayKey;
  const active = inRange ? focused : todayKey;

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    cellRefs.current.get(active)?.focus();
  }, [active]);

  function go(target: Date) {
    const key = toKey(target);
    if (target < firstDay || key > todayKey) return;
    moveFocus.current = true;
    setFocused(key);
    onFocusDay?.(key);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTableCellElement>, date: Date) {
    const key = toKey(date);
    const count = counts[key] ?? 0;
    const row = weekdayIndex(date);

    switch (event.key) {
      case "ArrowRight":
        go(addDays(date, 7));
        break;
      case "ArrowLeft":
        go(addDays(date, -7));
        break;
      case "ArrowDown":
        if (row < 6) go(addDays(date, 1));
        break;
      case "ArrowUp":
        if (row > 0) go(addDays(date, -1));
        break;
      case "Home":
        go(event.ctrlKey ? firstDay : addDays(firstDay, row));
        break;
      case "End": {
        if (event.ctrlKey) {
          go(today);
          break;
        }
        // The last column is the current week; a later weekday there is in
        // the future, so fall back to the same weekday one week earlier.
        const last = addDays(weeks[weeks.length - 1][0], row);
        go(toKey(last) > todayKey ? addDays(last, -7) : last);
        break;
      }
      case "Enter":
      case " ":
        onSet(key, event.shiftKey ? Math.max(0, count - 1) : (count + 1) % (MAX_LEVEL + 1));
        break;
      case "Backspace":
      case "Delete":
        onSet(key, 0);
        break;
      default:
        if (/^[0-9]$/.test(event.key) && Number(event.key) <= MAX_LEVEL) {
          onSet(key, Number(event.key));
          break;
        }
        return;
    }
    event.preventDefault();
  }

  return (
    <div className="heatmap-scroll">
      <table role="grid" className="heatmap" aria-label={label} aria-describedby="heatmap-help">
        <thead>
          <tr>
            <td />
            {weeks.map((week, i) => {
              // Label a column when a month starts inside it (or the first column).
              const starts = week.find((d) => d.getDate() === 1);
              const text = i === 0 ? monthFormat.format(week[6]) : starts ? monthFormat.format(starts) : "";
              return (
                <th key={toKey(week[0])} scope="col" className="month">
                  <span aria-hidden="true">{text}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {WEEKDAYS.map((name, row) => (
            <tr key={name}>
              <th scope="row" className="weekday">
                {/* Every other label is drawn, but all seven are announced. */}
                <span aria-hidden="true">{row % 2 === 0 ? name : ""}</span>
                <span className="visually-hidden">{name}</span>
              </th>
              {weeks.map((week) => {
                const date = week[row];
                const key = toKey(date);
                const future = key > todayKey;
                const count = counts[key] ?? 0;
                return (
                  <td
                    key={key}
                    ref={(el) => {
                      if (el) cellRefs.current.set(key, el);
                      else cellRefs.current.delete(key);
                    }}
                    role="gridcell"
                    className="cell"
                    data-level={future ? undefined : count}
                    data-today={key === todayKey || undefined}
                    aria-disabled={future || undefined}
                    aria-label={future ? undefined : describeDay(key, count)}
                    tabIndex={future ? undefined : key === active ? 0 : -1}
                    onKeyDown={future ? undefined : (e) => handleKeyDown(e, date)}
                    onFocus={future ? undefined : () => {
                      if (key !== focused) setFocused(key);
                      onFocusDay?.(key);
                    }}
                    onClick={
                      future
                        ? undefined
                        : (e) =>
                            onSet(
                              key,
                              e.shiftKey ? Math.max(0, count - 1) : (count + 1) % (MAX_LEVEL + 1),
                            )
                    }
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
