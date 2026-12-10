# 035 · React 19 Actions: useActionState and useOptimistic

**Type:** TIL · **Stack:** TypeScript, React 19, Node 22 (`tsx`) · **Date:** 2026-12-10

Every form I wrote before React 19 had the same skeleton: `onSubmit`, `preventDefault`, a `useState` each for data, error and loading, and a `try/finally` to flip loading back. React 19's Actions replace that with one async function, `(prevState, formData) => nextState`, passed to `useActionState`, plus `useOptimistic` for instant feedback and `useFormStatus` for the submit button. These examples run the action logic in Node with a real `FormData`, show why `prevState` beats the state captured in a closure, model how `useOptimistic` rebases pending values instead of rolling back, and end with an accessible comment thread built on all three hooks.

## Key points

- **`_comments.ts`**: the action has no React imports. It parses `FormData` (checking for `string`, since a field can arrive as a `File`), returns validation and server errors as state instead of throwing (a throw goes to the error boundary), and calls `showOptimistic` before it awaits. It also returns the submitted `values`. React resets an uncontrolled form once its action finishes, back to each field's `defaultValue`, so `defaultValue={state.values.body}` clears the box after a successful post and keeps the text after a failed one.
- **`01-action-functions.ts`**: validation, success and failure run as plain function calls. Two back-to-back submits with the slow one first: the pre-19 `setComments([...comments, saved])` from a render closure loses one of them; `useActionState` queues dispatches and passes each one the previous result, modeled as a five-line promise queue. The trade-off is that queued submits run one at a time, which suits a comment box but not a search box.
- **`02-optimistic-rebase.ts`** + **`_optimistic.ts`**: snapshot-and-restore wipes a teammate's comment that arrived mid-request. `useOptimistic` keeps the pending value and reapplies it on whatever the real state is now, so failure is just "the action ended and nothing was added". The update function runs on every rebase, so it must be pure and the optimistic item gets its id before `addOptimistic`.
- **`03-comment-thread.tsx`**: `<form action={formAction}>` with no submit handler. The pending comment is dimmed with `aria-busy` and "Sending…", and its pulse stops under `prefers-reduced-motion`. Errors use `aria-invalid` + `aria-describedby`, and focus moves to the first invalid field. A `role="status"` region announces posting, posted and failed. Ctrl/Cmd+Enter submits via `requestSubmit()`. The button uses `aria-disabled` instead of `disabled` so it keeps keyboard focus while pending, and a checkbox triggers a simulated server error. `useFormStatus` lives in a child `SubmitButton` because it reads the *parent* form.

## What I practiced

- **Treating the action as a reducer with I/O.** Once the submit handler became `(prev, formData) => next`, it stopped needing React to test. Errors and the values to restore are part of the returned state, so the component only renders what the action decided.
- **Reading state from the queue, not the closure.** The lost-update bug in example 01 was in real code of mine. `prev` in `useActionState` is the result of the previous action, so rapid submits compose. A render-time `comments` variable is just a snapshot.
- **Optimistic UI as derived state.** I used to write rollback code. With `useOptimistic` the optimistic list is `base` + pending values, recomputed every render, so a failure removes the item and a server push in the middle of a request still shows up.

## Run

```bash
npm install
npm run examples   # runs 01–03 with tsx; each file prints what it demonstrates
npm run typecheck  # strict tsc
```

Expected output is written under each `console.log` as `// →` comments (Node 22, React 19.3). Example 03 server-renders the thread, so the hooks show their initial state. To try it interactively, drop `CommentThread` and its `css` string into any React 19 app (e.g. a Vite project like [001](../001-haunted-focus-timer)).
