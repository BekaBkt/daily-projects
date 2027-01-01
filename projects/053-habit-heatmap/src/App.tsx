import { useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { buildWeeks, startOfDay, streaks, toKey, type DayKey } from "./dates";
import { Heatmap, describeDay } from "./Heatmap";
import { MAX_LEVEL, useHabits } from "./useHabits";

const WEEK_COUNT = 53;

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function App() {
  // Fixed for the session; a tab left open past midnight keeps its grid
  // until reload, which is fine for a tracker you open daily.
  const [today] = useState(() => startOfDay(new Date()));
  const weeks = useMemo(() => buildWeeks(today, WEEK_COUNT), [today]);
  const { state, active, dispatch } = useHabits(today);
  const [draft, setDraft] = useState("");
  const [focusedDay, setFocusedDay] = useState<DayKey>(() => toKey(today));
  const [announcement, setAnnouncement] = useState("");

  const stats = useMemo(() => {
    if (!active) return null;
    const firstKey = toKey(weeks[0][0]);
    let activeDays = 0;
    let total = 0;
    for (const [key, count] of Object.entries(active.counts)) {
      if (key < firstKey || count <= 0) continue;
      activeDays++;
      total += count;
    }
    return { ...streaks(active.counts, today), activeDays, total };
  }, [active, weeks, today]);

  function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim()) return;
    dispatch({ type: "add", name: draft });
    setAnnouncement(`Added ${draft.trim()}`);
    setDraft("");
  }

  function handleSet(day: DayKey, count: number) {
    dispatch({ type: "set", day, count });
    setAnnouncement(describeDay(day, count));
  }

  return (
    <main
      className="page"
      style={{ "--hue": active?.hue ?? 152 } as CSSProperties}
    >
      <header className="intro">
        <h1>Habit Heatmap</h1>
        <p>
          A year of check-ins at a glance. Each square is a day; click it or press <kbd>Enter</kbd>{" "}
          to add a check-in (up to {MAX_LEVEL}), <kbd>Shift</kbd> to take one back.
        </p>
      </header>

      <section className="habits" aria-labelledby="habits-title">
        <h2 id="habits-title">Habits</h2>
        {state.habits.length > 0 ? (
          <ul className="habit-list">
            {state.habits.map((habit) => (
              <li key={habit.id} style={{ "--hue": habit.hue } as CSSProperties}>
                <button
                  type="button"
                  className="habit"
                  aria-pressed={habit.id === state.activeId}
                  onClick={() => dispatch({ type: "select", id: habit.id })}
                >
                  <span className="swatch" aria-hidden="true" />
                  {habit.name}
                </button>
                <button
                  type="button"
                  className="remove"
                  aria-label={`Remove ${habit.name}`}
                  onClick={() => {
                    if (!window.confirm(`Remove "${habit.name}" and its history?`)) return;
                    dispatch({ type: "remove", id: habit.id });
                    setAnnouncement(`Removed ${habit.name}`);
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">No habits yet. Add one to start your grid.</p>
        )}
        <form className="add" onSubmit={handleAdd}>
          <label htmlFor="new-habit" className="visually-hidden">
            New habit
          </label>
          <input
            id="new-habit"
            value={draft}
            maxLength={40}
            placeholder="New habit, e.g. Stretch"
            autoComplete="off"
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" disabled={!draft.trim()}>
            Add
          </button>
        </form>
      </section>

      {active && stats && (
        <section className="board" aria-labelledby="board-title">
          <div className="board-head">
            <h2 id="board-title">{active.name}</h2>
            <dl className="stats">
              <div>
                <dt>Current streak</dt>
                <dd>{plural(stats.current, "day")}</dd>
              </div>
              <div>
                <dt>Longest streak</dt>
                <dd>{plural(stats.longest, "day")}</dd>
              </div>
              <div>
                <dt>Active days</dt>
                <dd>{stats.activeDays}</dd>
              </div>
              <div>
                <dt>Check-ins</dt>
                <dd>{stats.total}</dd>
              </div>
            </dl>
          </div>

          <Heatmap
            label={`${active.name}, last ${WEEK_COUNT} weeks`}
            weeks={weeks}
            today={today}
            counts={active.counts}
            onSet={handleSet}
            onFocusDay={setFocusedDay}
          />

          <div className="board-foot">
            <p className="focused" aria-hidden="true">
              {describeDay(focusedDay, active.counts[focusedDay] ?? 0)}
            </p>
            <div className="legend" aria-hidden="true">
              Less
              {Array.from({ length: MAX_LEVEL + 1 }, (_, level) => (
                <span key={level} className="cell" data-level={level} />
              ))}
              More
            </div>
          </div>

          <p id="heatmap-help" className="help">
            Arrow keys move by day and week, <kbd>Home</kbd>/<kbd>End</kbd> jump along a row,{" "}
            <kbd>Ctrl</kbd>+<kbd>End</kbd> goes to today. <kbd>0</kbd>–<kbd>{MAX_LEVEL}</kbd> set a
            day directly, <kbd>Delete</kbd> clears it.
          </p>
        </section>
      )}

      <p className="visually-hidden" role="status">
        {announcement}
      </p>
    </main>
  );
}
