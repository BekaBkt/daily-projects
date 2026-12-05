// 05 · A palette editor with undo/redo, built on _history.ts.
//
// The reducer owns a HistoryState. Every edit takes a draft (a structuredClone
// of the present), mutates it like ordinary objects, and commits it. No
// spread-nesting to update one swatch inside an array, no Immer.
//
// Editing a color fires `change` on every step of the picker drag. Committing
// each one would make Undo walk back through 40 shades, so edits carry a
// coalesce key: consecutive edits with the same key replace the present
// instead of adding a step.
import { useEffect, useId, useReducer, type CSSProperties } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { commit, createHistory, draftOf, redo, replace, undo, type HistoryState } from "./_history";

type Swatch = { id: string; name: string; hex: string };
type Palette = { swatches: Swatch[]; locked: Set<string> };

type Edit = { label: string; coalesceKey?: string; apply: (draft: Palette) => void };

type Action = { type: "edit"; edit: Edit } | { type: "undo" } | { type: "redo" } | { type: "endGesture" };

// Keep the step labels in lockstep with the snapshots: commit() drops the
// oldest snapshot past this limit, so the labels must drop theirs too.
const LIMIT = 50;

type EditorState = {
  history: HistoryState<Palette>;
  lastKey: string | null; // coalesce key of the most recent edit
  // What the status region announces. The label of each step is kept next
  // to its snapshot so Undo can say what it undid.
  labels: { past: string[]; future: string[] };
  announcement: string;
};

function reducer(state: EditorState, action: Action): EditorState {
  const { history, labels } = state;
  switch (action.type) {
    case "edit": {
      const { edit } = action;
      const draft = draftOf(history);
      edit.apply(draft);
      const merge = edit.coalesceKey !== undefined && edit.coalesceKey === state.lastKey;
      return {
        history: merge ? replace(history, draft) : commit(history, draft, LIMIT),
        lastKey: edit.coalesceKey ?? null,
        labels: { past: merge ? labels.past : [...labels.past, edit.label].slice(-LIMIT), future: [] },
        announcement: "",
      };
    }
    case "undo": {
      const label = labels.past.at(-1);
      if (label === undefined) return state;
      return {
        history: undo(history),
        lastKey: null,
        labels: { past: labels.past.slice(0, -1), future: [label, ...labels.future] },
        announcement: `Undid ${label}`,
      };
    }
    case "redo": {
      const [label, ...rest] = labels.future;
      if (label === undefined) return state;
      return {
        history: redo(history),
        lastKey: null,
        labels: { past: [...labels.past, label], future: rest },
        announcement: `Redid ${label}`,
      };
    }
    case "endGesture":
      // Blur ends a burst: the next edit to the same field is a new step.
      return state.lastKey === null ? state : { ...state, lastKey: null };
  }
}

function init(palette: Palette): EditorState {
  return { history: createHistory(palette), lastKey: null, labels: { past: [], future: [] }, announcement: "" };
}

// Ctrl+Z / Cmd+Z undo, Shift+Ctrl+Z / Cmd+Shift+Z / Ctrl+Y redo. Text fields
// keep their own native undo while focused, so the shortcut is skipped there.
function historyShortcut(event: KeyboardEvent): "undo" | "redo" | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const target = event.target as HTMLElement | null;
  if (target?.matches?.("input[type=text], textarea")) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && !event.metaKey) return "redo";
  return null;
}

export function PaletteEditor({ initial }: { initial: Palette }) {
  const [state, dispatch] = useReducer(reducer, initial, init);
  const id = useId();
  const { present } = state.history;
  const canUndo = state.labels.past.length > 0;
  const canRedo = state.labels.future.length > 0;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const command = historyShortcut(event);
      if (command === null) return;
      event.preventDefault();
      dispatch({ type: command });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const edit = (change: Edit) => dispatch({ type: "edit", edit: change });

  return (
    <section className="palette" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Palette</h2>

      <div role="toolbar" aria-label="History" className="palette__toolbar">
        <button type="button" onClick={() => dispatch({ type: "undo" })} disabled={!canUndo} aria-keyshortcuts="Control+Z Meta+Z">
          Undo{canUndo && <span className="visually-hidden">: {state.labels.past.at(-1)}</span>}
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: "redo" })}
          disabled={!canRedo}
          aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
        >
          Redo{canRedo && <span className="visually-hidden">: {state.labels.future[0]}</span>}
        </button>
      </div>

      <ul className="palette__swatches">
        {present.swatches.map((swatch, index) => {
          const locked = present.locked.has(swatch.id);
          return (
            <li key={swatch.id} className="palette__swatch" style={{ "--swatch": swatch.hex } as CSSProperties}>
              <label>
                <span className="visually-hidden">Name of swatch {index + 1}</span>
                <input
                  type="text"
                  value={swatch.name}
                  readOnly={locked}
                  onChange={(event) => {
                    const name = event.target.value;
                    edit({
                      label: `rename to ${name || "untitled"}`,
                      coalesceKey: `name:${swatch.id}`,
                      apply: (draft) => {
                        draft.swatches[index]!.name = name;
                      },
                    });
                  }}
                  onBlur={() => dispatch({ type: "endGesture" })}
                />
              </label>
              <label>
                <span className="visually-hidden">Color of {swatch.name}</span>
                <input
                  type="color"
                  value={swatch.hex}
                  disabled={locked}
                  onChange={(event) => {
                    const hex = event.target.value;
                    edit({
                      label: `${swatch.name} color`,
                      coalesceKey: `hex:${swatch.id}`,
                      apply: (draft) => {
                        draft.swatches[index]!.hex = hex;
                      },
                    });
                  }}
                  onBlur={() => dispatch({ type: "endGesture" })}
                />
              </label>
              <button
                type="button"
                aria-pressed={locked}
                onClick={() =>
                  edit({
                    label: `${locked ? "unlock" : "lock"} ${swatch.name}`,
                    apply: (draft) => {
                      if (locked) draft.locked.delete(swatch.id);
                      else draft.locked.add(swatch.id);
                    },
                  })
                }
              >
                Lock<span className="visually-hidden"> {swatch.name}</span>
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() =>
                  edit({
                    label: `remove ${swatch.name}`,
                    apply: (draft) => {
                      draft.swatches.splice(index, 1);
                    },
                  })
                }
              >
                Remove<span className="visually-hidden"> {swatch.name}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={() => {
          // Generate the id in the handler: reducers may run twice in
          // StrictMode and must not create new random values.
          const swatch = { id: crypto.randomUUID(), name: "New", hex: "#888888" };
          edit({
            label: "add swatch",
            apply: (draft) => {
              draft.swatches.push(swatch);
            },
          });
        }}
      >
        Add swatch
      </button>

      <p role="status" className="visually-hidden">
        {state.announcement}
      </p>
    </section>
  );
}

// Focus rings on every control; the swatch color eases between values,
// except under reduced motion.
export const css = `
.palette :is(input, button):focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.palette__swatch { border-inline-start: 1.5rem solid var(--swatch); transition: border-color 200ms ease-out; }
.palette button[aria-pressed="true"] { font-weight: 600; }
@media (prefers-reduced-motion: reduce) { .palette__swatch { transition: none; } }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

// The reducer is plain data in, plain data out, so the whole flow runs in
// Node without a DOM. Three color "drag" events coalesce into one step.
let state = init({
  swatches: [
    { id: "ink", name: "Ink", hex: "#1f2937" },
    { id: "accent", name: "Accent", hex: "#4f46e5" },
  ],
  locked: new Set(["ink"]),
});
const recolor = (hex: string): Action => ({
  type: "edit",
  edit: { label: "Accent color", coalesceKey: "hex:accent", apply: (d) => void (d.swatches[1]!.hex = hex) },
});
for (const hex of ["#5b4fe6", "#6d5ae8", "#7c3aed"]) state = reducer(state, recolor(hex));
state = reducer(state, { type: "endGesture" });
state = reducer(state, { type: "edit", edit: { label: "remove Accent", apply: (d) => void d.swatches.splice(1, 1) } });
console.log(state.history.past.length, state.labels.past);
// → 2 [ 'Accent color', 'remove Accent' ]
state = reducer(state, { type: "undo" });
console.log(state.announcement, state.history.present.swatches[1]?.hex);
// → Undid remove Accent #7c3aed
state = reducer(state, { type: "undo" });
console.log(state.announcement, state.history.present.swatches[1]?.hex, state.history.present.locked.has("ink"));
// → Undid Accent color #4f46e5 true

// Server render: Ink is locked (pressed Lock, read-only name, disabled color
// and Remove), Undo and Redo are disabled because there is no history yet.
const html = renderToStaticMarkup(<PaletteEditor initial={state.history.present as Palette} />);
console.log(html.replaceAll("><", ">\n<"));
