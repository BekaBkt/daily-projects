// 04 · `await confirm()` with a real, accessible <dialog>.
//
// window.confirm() was nice to call and impossible to style. This keeps the
// call site (one await, a boolean back) and renders a native modal dialog,
// which brings the focus trap, Escape and the inert background for free.
import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createConfirmStore, type ConfirmOptions, type ConfirmStore } from "./_confirm";

export function ConfirmHost({ store }: { store: ConfirmStore }) {
  const request = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const shownId = useRef<number | null>(null);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!request) {
      if (dialog.open) dialog.close(); // last request was aborted
      return;
    }
    if (shownId.current === request.id) return;
    shownId.current = request.id;
    // returnValue survives between showModal() calls; without this reset,
    // pressing Escape on the second dialog would repeat the first answer.
    dialog.returnValue = "";
    if (!dialog.open) dialog.showModal();
    // React's autoFocus calls focus() at mount, while the dialog is still
    // closed, so it's lost. Move focus after showModal instead. For a
    // destructive action the safe choice gets it.
    const initial = request.destructive ? "cancel" : "confirm";
    dialog.querySelector<HTMLButtonElement>(`button[value="${initial}"]`)?.focus();
  }, [request]);

  // Fires for both buttons (form method="dialog") and for Escape (returnValue "").
  const handleClose = () => {
    if (shownId.current !== null) {
      store.answer(shownId.current, dialogRef.current?.returnValue === "confirm");
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="confirm"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onClose={handleClose}
    >
      {request && (
        <form method="dialog">
          <h2 id={titleId} className="confirm__title">
            {request.title}
          </h2>
          <p id={messageId} className="confirm__message">
            {request.message}
          </p>
          <div className="confirm__actions">
            <button value="cancel" className="confirm__button">
              {request.cancelLabel}
            </button>
            <button
              value="confirm"
              className="confirm__button"
              data-variant={request.destructive ? "danger" : "primary"}
            >
              {request.confirmLabel}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

/** A caller: no dialog state, no callbacks, just an await. */
export function DeleteProjectButton({
  name,
  confirm,
  onDelete,
}: {
  name: string;
  confirm: (message: string, options?: ConfirmOptions) => Promise<boolean>;
  onDelete: () => void;
}) {
  // If the button unmounts while its question is open (route change, list
  // refresh), the request is withdrawn instead of resolving into a dead component.
  const unmounted = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    unmounted.current = controller;
    return () => controller.abort();
  }, []);

  async function handleClick() {
    const ok = await confirm(`“${name}” and all of its drafts will be deleted. This can't be undone.`, {
      title: "Delete project?",
      confirmLabel: "Delete",
      destructive: true,
      signal: unmounted.current?.signal,
    });
    if (ok) onDelete();
  }

  return (
    <button type="button" onClick={handleClick}>
      Delete {name}
    </button>
  );
}

export const css = `
.confirm {
  max-inline-size: min(28rem, calc(100vw - 2rem));
  padding: 1.25rem 1.5rem;
  border: 0;
  border-radius: 0.75rem;
  font: 1rem/1.5 system-ui, sans-serif;
  color: #1c1b1a;
  background: #fff;
  box-shadow: 0 0.5rem 2rem rgb(0 0 0 / 0.2);
}
.confirm[open] {
  animation: confirm-in 160ms ease-out;
}
.confirm::backdrop {
  background: rgb(20 18 16 / 0.45);
}
.confirm__title {
  margin: 0 0 0.5rem;
  font-size: 1.125rem;
}
.confirm__message {
  margin: 0 0 1.25rem;
  color: #4a4642;
}
.confirm__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
.confirm__button {
  min-block-size: 2.5rem;
  padding-inline: 1rem;
  border: 1px solid #c9c4bd;
  border-radius: 0.5rem;
  font: inherit;
  background: #fff;
  color: inherit;
  cursor: pointer;
}
.confirm__button[data-variant="primary"] {
  border-color: #2f5bd3;
  background: #2f5bd3;
  color: #fff;
}
.confirm__button[data-variant="danger"] {
  border-color: #b42318;
  background: #b42318;
  color: #fff;
}
.confirm__button:focus-visible {
  outline: 3px solid #2f5bd3;
  outline-offset: 2px;
}
@keyframes confirm-in {
  from { opacity: 0; transform: translateY(0.5rem) scale(0.98); }
}
@media (prefers-reduced-motion: reduce) {
  .confirm[open] { animation: none; }
}
`;

// --- Demo: runs with `npm run ex:4` -----------------------------------------
// Node has no <dialog>, so this drives the store the way ConfirmHost does and
// server-renders the markup for one request.

const store = createConfirmStore();

console.log("two callers, one dialog at a time:");
const first = store.confirm("Discard unsaved changes?");
const second = store.confirm("Delete “Website redesign”?", { destructive: true, confirmLabel: "Delete" });
console.log(`  queued ${store.size}, showing #${store.getSnapshot()?.id}`);
store.answer(1, false); // user pressed Escape
console.log(`  showing #${store.getSnapshot()?.id}`);
store.answer(2, true); // user clicked Delete
console.log(`  answers: ${await first}, ${await second}; queue ${store.size}`);
// → queued 2, showing #1, showing #2, answers: false, true; queue 0

console.log("caller unmounts while asking:");
const controller = new AbortController();
const withdrawn = store.confirm("Leave this page?", { signal: controller.signal });
controller.abort();
store.answer(3, true); // a late click on a dialog that already closed: ignored
console.log(`  answer: ${await withdrawn}, queue ${store.size}`);
// → answer: false, queue 0

console.log("server markup for one request:");
void store.confirm("Delete “Website redesign”?", { title: "Delete project?", destructive: true, confirmLabel: "Delete" });
console.log(`  ${renderToStaticMarkup(<ConfirmHost store={store} />)}`);
// → <dialog class="confirm" aria-labelledby="_R_0_" aria-describedby="_R_0H1_"><form method="dialog"><h2 id="_R_0_" …
// No `open` attribute: the effect calls showModal() on the client, which is
// what makes the dialog modal. Rendering `open` would show it non-modally.
