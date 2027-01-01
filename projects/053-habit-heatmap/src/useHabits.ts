import { useEffect, useReducer } from "react";
import { addDays, toKey, type Counts, type DayKey } from "./dates";

export const MAX_LEVEL = 4;
const STORAGE_KEY = "habit-heatmap:v1";

export interface Habit {
  id: string;
  name: string;
  hue: number;
  counts: Counts;
}

export interface HabitsState {
  habits: Habit[];
  activeId: string | null;
}

export type HabitsAction =
  | { type: "add"; name: string }
  | { type: "remove"; id: string }
  | { type: "select"; id: string }
  | { type: "set"; day: DayKey; count: number };

const HUES = [152, 262, 28, 200, 330, 85];

function makeId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

function clampLevel(count: number): number {
  return Math.min(MAX_LEVEL, Math.max(0, Math.round(count)));
}

export function habitsReducer(state: HabitsState, action: HabitsAction): HabitsState {
  switch (action.type) {
    case "add": {
      const name = action.name.trim();
      if (!name) return state;
      const habit: Habit = {
        id: makeId(),
        name,
        hue: HUES[state.habits.length % HUES.length],
        counts: {},
      };
      return { habits: [...state.habits, habit], activeId: habit.id };
    }
    case "remove": {
      const index = state.habits.findIndex((h) => h.id === action.id);
      if (index === -1) return state;
      const habits = state.habits.filter((h) => h.id !== action.id);
      const activeId =
        state.activeId === action.id
          ? (habits[Math.min(index, habits.length - 1)]?.id ?? null)
          : state.activeId;
      return { habits, activeId };
    }
    case "select":
      return state.habits.some((h) => h.id === action.id)
        ? { ...state, activeId: action.id }
        : state;
    case "set": {
      const count = clampLevel(action.count);
      return {
        ...state,
        habits: state.habits.map((h) => {
          if (h.id !== state.activeId) return h;
          const counts = { ...h.counts };
          // Keep the stored object sparse: a zero is the same as no entry.
          if (count === 0) delete counts[action.day];
          else counts[action.day] = count;
          return { ...h, counts };
        }),
      };
    }
  }
}

/** Small seeded PRNG so the demo data looks the same on every first load. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function demoState(today: Date): HabitsState {
  const random = mulberry32(53);
  const counts: Counts = {};
  for (let i = 1; i <= 280; i++) {
    const roll = random();
    // Weekends are skipped more often, which makes the rows read differently.
    const weekend = [0, 6].includes(addDays(today, -i).getDay());
    // The last few days are always filled so the demo opens on a live streak.
    if (i > 4 && roll < (weekend ? 0.55 : 0.3)) continue;
    counts[toKey(addDays(today, -i))] = 1 + Math.floor(random() * MAX_LEVEL);
  }
  const habit: Habit = { id: makeId(), name: "Read 20 pages", hue: HUES[0], counts };
  return { habits: [habit], activeId: habit.id };
}

function isHabit(value: unknown): value is Habit {
  if (typeof value !== "object" || value === null) return false;
  const h = value as Record<string, unknown>;
  return (
    typeof h.id === "string" &&
    typeof h.name === "string" &&
    typeof h.hue === "number" &&
    typeof h.counts === "object" &&
    h.counts !== null
  );
}

function load(today: Date): HabitsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return demoState(today);
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return demoState(today);
    const { habits, activeId } = parsed as Record<string, unknown>;
    if (!Array.isArray(habits) || !habits.every(isHabit)) return demoState(today);
    const active = habits.find((h) => h.id === activeId) ?? habits[0];
    return { habits, activeId: active?.id ?? null };
  } catch {
    return demoState(today);
  }
}

export function useHabits(today: Date) {
  const [state, dispatch] = useReducer(habitsReducer, today, load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage can be full or blocked (private mode, sandboxed iframe);
      // the app keeps working in memory.
    }
  }, [state]);

  const active = state.habits.find((h) => h.id === state.activeId) ?? null;
  return { state, active, dispatch };
}
