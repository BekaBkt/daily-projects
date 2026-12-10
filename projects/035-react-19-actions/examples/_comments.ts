// Shared pieces for the examples: the comment types, FormData parsing, a fake
// API and the action function itself. Nothing in here imports React, which is
// the point: an action is a plain async function `(prevState, formData) =>
// nextState`, so it runs (and can be tested) without rendering anything.

export type Comment = {
  id: string;
  author: string;
  body: string;
  createdAt: string;
  /** Set on the optimistic copy shown while the request is in flight. */
  pending?: boolean;
};

export type Draft = { author: string; body: string };

export type FieldErrors = Partial<Record<keyof Draft | "form", string>>;

export type ThreadState = {
  comments: Comment[];
  errors: FieldErrors;
  /**
   * What the fields should show after this action. React resets an
   * uncontrolled <form> once its action finishes, back to each field's
   * defaultValue, so the form renders `defaultValue={values.body}`: empty
   * after a successful post, the user's text after a failed one.
   */
  values: Draft;
  lastPostedId: string | null;
};

export const MAX_BODY = 280;
export const EMPTY_DRAFT: Draft = { author: "", body: "" };

export const initialThread = (comments: Comment[]): ThreadState => ({
  comments,
  errors: {},
  values: EMPTY_DRAFT,
  lastPostedId: null,
});

type Parsed = { ok: true; draft: Draft } | { ok: false; errors: FieldErrors; values: Draft };

export function parseDraft(formData: FormData): Parsed {
  // FormData values are `string | File`; a text field can't be a File, but a
  // tampered request can, so check instead of casting.
  const read = (name: keyof Draft) => {
    const value = formData.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const values: Draft = { author: read("author"), body: read("body") };
  const errors: FieldErrors = {};

  if (!values.author) errors.author = "Add a name so people know who wrote this.";
  const length = [...values.body].length; // code points, so an emoji counts once
  if (length === 0) errors.body = "Write something first.";
  else if (length > MAX_BODY) errors.body = `Keep it to ${MAX_BODY} characters (it's ${length}).`;

  return Object.keys(errors).length > 0 ? { ok: false, errors, values } : { ok: true, draft: values };
}

export type CommentsApi = { post(draft: Draft): Promise<Comment> };

type FakeApiOptions = {
  latency?: number | ((draft: Draft) => number);
  fail?: (draft: Draft) => boolean;
  now?: () => Date;
};

let nextId = 1;

/** Stands in for `fetch("/api/comments", { method: "POST" })`. */
export function createFakeApi({ latency = 600, fail = () => false, now = () => new Date() }: FakeApiOptions = {}): CommentsApi {
  return {
    post(draft) {
      const ms = typeof latency === "function" ? latency(draft) : latency;
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          if (fail(draft)) reject(new Error("503 Service Unavailable"));
          else resolve({ id: `c${nextId++}`, ...draft, createdAt: now().toISOString() });
        }, ms);
      });
    },
  };
}

/**
 * Builds the action for useActionState. `showOptimistic` is useOptimistic's
 * setter in the component and a logger in the Node examples.
 *
 * Errors are returned as state, not thrown. A throw inside an action goes to
 * the nearest error boundary, which is right for bugs and wrong for "the
 * server said no" or "the name is empty".
 */
export function createSubmitComment(api: CommentsApi, showOptimistic: (comment: Comment) => void) {
  return async function submitComment(prev: ThreadState, formData: FormData): Promise<ThreadState> {
    const parsed = parseDraft(formData);
    if (!parsed.ok) {
      return { ...prev, errors: parsed.errors, values: parsed.values, lastPostedId: null };
    }

    showOptimistic({
      id: `temp-${crypto.randomUUID()}`,
      ...parsed.draft,
      createdAt: new Date().toISOString(),
      pending: true,
    });

    try {
      const saved = await api.post(parsed.draft);
      // `prev` is the state the previous queued action returned, not a value
      // captured at render time, so two quick submits can't overwrite each other.
      return { comments: [...prev.comments, saved], errors: {}, values: EMPTY_DRAFT, lastPostedId: saved.id };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return {
        ...prev,
        errors: { form: `Couldn't post (${reason}). Your comment is still in the box.` },
        values: parsed.draft,
        lastPostedId: null,
      };
    }
  };
}
