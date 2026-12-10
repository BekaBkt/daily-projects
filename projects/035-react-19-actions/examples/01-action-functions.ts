// 01 · An action is just `(prevState, formData) => Promise<nextState>`.
//
// Before React 19 a form submit was onSubmit + preventDefault + three
// useStates (data, error, loading) + a try/finally to flip loading back.
// useActionState collapses that into one async function whose return value
// *is* the next state. Because it's plain data in and out, it runs here in
// Node with a real FormData and no React at all.
import { createFakeApi, createSubmitComment, initialThread, type Comment, type ThreadState } from "./_comments";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

const optimistic: string[] = [];
const submit = createSubmitComment(createFakeApi({ latency: 20 }), (c) => optimistic.push(c.body));

// 1. Validation errors are state, not exceptions. Nothing was sent.
let state = await submit(initialThread([]), form({ author: "  ", body: "" }));
console.log(state.errors);
// → { author: 'Add a name so people know who wrote this.', body: 'Write something first.' }

// 2. A valid submit shows the optimistic copy first, then returns the saved one.
state = await submit(state, form({ author: "Aru", body: "Shipping on Friday?" }));
console.log(optimistic, state.comments.map((c) => `${c.id}:${c.body}`), state.values);
// → [ 'Shipping on Friday?' ] [ 'c1:Shipping on Friday?' ] { author: '', body: '' }

// 3. A failed request keeps the comments as they were and hands the text back
//    as `values`, so the form's reset restores it instead of wiping it.
const flaky = createSubmitComment(createFakeApi({ latency: 20, fail: () => true }), () => {});
const failed = await flaky(state, form({ author: "Dana", body: "Thursday works better" }));
console.log(failed.comments.length, failed.errors.form, failed.values.body);
// → 1 Couldn't post (503 Service Unavailable). Your comment is still in the box. Thursday works better

// 4. Why `prev` matters. Two submits fired back to back, the second one faster.
//    The pre-19 habit, `setComments([...comments, saved])` with `comments` from
//    the render closure, starts both requests from the same stale array:
const slowFirst = createFakeApi({ latency: (d) => (d.body === "first" ? 60 : 10) });
let comments: Comment[] = [];
const naive = async (body: string) => {
  const snapshot = comments; // what the closure saw when the user clicked
  const saved = await slowFirst.post({ author: "Aru", body });
  comments = [...snapshot, saved];
};
await Promise.all([naive("first"), naive("second")]);
console.log(comments.map((c) => c.body));
// → [ 'first' ]          ← "second" was saved on the server and lost on screen

// useActionState queues dispatches: each one waits for the previous action and
// receives its result as `prev`. This is the same rule in five lines:
function actionQueue<S, P>(action: (prev: S, payload: P) => Promise<S>, initial: S) {
  let tail: Promise<S> = Promise.resolve(initial);
  return (payload: P) => (tail = tail.then((prev) => action(prev, payload)));
}
const dispatch = actionQueue(createSubmitComment(slowFirst, () => {}), initialThread([]));
dispatch(form({ author: "Aru", body: "first" }));
const final: ThreadState = await dispatch(form({ author: "Aru", body: "second" }));
console.log(final.comments.map((c) => c.body));
// → [ 'first', 'second' ]
// The cost: queued submits run one after another. For a comment box that's
// what I want; for a search box that should cancel stale requests it isn't,
// and useTransition + AbortController (project 003) fits better.
