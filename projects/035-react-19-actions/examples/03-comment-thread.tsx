// 03 · A comment thread on useActionState + useOptimistic + useFormStatus.
//
// No onSubmit, no preventDefault, no isLoading/error useStates. The form's
// `action` is the dispatch from useActionState; the action from _comments.ts
// calls addOptimistic before it awaits, so the comment appears instantly and
// is replaced by the saved one (or disappears) when the request settles.
import { useActionState, useEffect, useId, useOptimistic, useRef, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { createFakeApi, createSubmitComment, initialThread, MAX_BODY, type Comment, type ThreadState } from "./_comments";

const api = createFakeApi({ latency: 900 });
const failingApi = createFakeApi({ latency: 900, fail: () => true });

const formatTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export function CommentThread({ initial }: { initial: Comment[] }) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);

  const [state, formAction, isPending] = useActionState(
    (prev: ThreadState, formData: FormData): Promise<ThreadState> =>
      // The "simulate failure" checkbox picks the API so the error path can be tried.
      createSubmitComment(formData.has("fail") ? failingApi : api, addOptimistic)(prev, formData),
    initialThread(initial),
  );
  // addOptimistic must be called inside an action or transition. It is: React
  // runs useActionState's action in one.
  const [comments, addOptimistic] = useOptimistic<Comment[], Comment>(state.comments, (current, pending) => [
    ...current,
    pending,
  ]);

  // After a rejected submit, put focus on the first field that needs fixing.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state.errors]);

  // Ctrl/Cmd+Enter posts from the textarea, like most comment boxes.
  const onBodyKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !isPending) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const status = isPending
    ? "Posting comment…"
    : (state.errors.form ?? (state.lastPostedId ? "Comment posted." : ""));
  const fieldError = (name: "author" | "body") => state.errors[name];

  return (
    <section className="thread" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Comments ({state.comments.length})</h2>

      <ol className="thread__list">
        {comments.map((c) => (
          <li key={c.id} className="comment" data-pending={c.pending || undefined} aria-busy={c.pending || undefined}>
            <p className="comment__meta">
              <strong>{c.author}</strong>{" "}
              {c.pending ? <span>Sending…</span> : <time dateTime={c.createdAt}>{formatTime.format(new Date(c.createdAt))}</time>}
            </p>
            <p className="comment__body">{c.body}</p>
          </li>
        ))}
      </ol>

      <form ref={formRef} action={formAction} className="thread__form" noValidate>
        <label htmlFor={`${id}-author`}>Name</label>
        <input
          id={`${id}-author`}
          name="author"
          autoComplete="name"
          defaultValue={state.values.author}
          aria-invalid={fieldError("author") ? true : undefined}
          aria-describedby={fieldError("author") ? `${id}-author-error` : undefined}
        />
        {fieldError("author") && <p id={`${id}-author-error`} className="field-error">{fieldError("author")}</p>}

        <label htmlFor={`${id}-body`}>Comment</label>
        <textarea
          id={`${id}-body`}
          name="body"
          rows={3}
          defaultValue={state.values.body}
          onKeyDown={onBodyKeyDown}
          aria-invalid={fieldError("body") ? true : undefined}
          aria-describedby={[`${id}-body-hint`, fieldError("body") && `${id}-body-error`].filter(Boolean).join(" ")}
        />
        <p id={`${id}-body-hint`} className="hint">
          Up to {MAX_BODY} characters. Ctrl+Enter or ⌘+Enter to post.
        </p>
        {fieldError("body") && <p id={`${id}-body-error`} className="field-error">{fieldError("body")}</p>}

        <label className="checkbox">
          <input type="checkbox" name="fail" /> Simulate a server error
        </label>

        <SubmitButton />
        <p role="status" className="thread__status">{status}</p>
      </form>
    </section>
  );
}

// useFormStatus reads the nearest parent <form>, so it has to live in a child
// component; called in CommentThread itself it would always say "not pending".
function SubmitButton() {
  const { pending } = useFormStatus();
  // aria-disabled instead of disabled: a disabled button drops keyboard focus
  // mid-submit, and focus lands on <body>. Clicks are ignored while pending.
  return (
    <button
      type="submit"
      aria-disabled={pending}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      {pending ? "Posting…" : "Post comment"}
    </button>
  );
}

// Visible focus on every control, a dimmed pulse on the pending comment that
// stays still under reduced motion.
export const css = `
.thread :is(input, textarea, button):focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.thread button[aria-disabled="true"] { opacity: 0.6; cursor: progress; }
.thread [aria-invalid="true"] { border-color: #b91c1c; }
.field-error { color: #b91c1c; }
.comment[data-pending] { opacity: 0.6; animation: pending-pulse 1.2s ease-in-out infinite alternate; }
@keyframes pending-pulse { to { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .comment[data-pending] { animation: none; } }
`;

// In Node there's no form to submit, but the server render shows the initial
// markup: hooks return their initial state, nothing is pending, and React
// swaps the function `action` for a javascript: URL that only throws if the
// form is submitted before hydration.
const html = renderToStaticMarkup(
  <CommentThread
    initial={[{ id: "c1", author: "Aru", body: "Shipping Friday?", createdAt: "2026-12-10T12:15:00Z" }]}
  />,
);
console.log(html.replaceAll("><", ">\n<"));
// → <section class="thread" aria-labelledby="_R_0_-title">
//   <h2 id="_R_0_-title">Comments (1)</h2>
//   <ol class="thread__list">
//   <li class="comment">
//   <p class="comment__meta">
//   <strong>Aru</strong> <time dateTime="2026-12-10T12:15:00Z">Dec 10, 2026, 3:15 PM</time>   (in UTC+3)
//   ...
//   <form class="thread__form" noValidate="" action="javascript:throw new Error(&#x27;React form unexpectedly submitted.&#x27;)">
//   ...
//   <button type="submit" aria-disabled="false">Post comment</button>
//   <p role="status" class="thread__status">
//   </p>
//   </form>
//   </section>
//   <script>addEventListener("submit", …)</script>
// That last script is React's: a submit before hydration is captured and
// replayed once the form hydrates, instead of being lost.
