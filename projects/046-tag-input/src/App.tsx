import { useState, type FormEvent } from "react";
import { TagInput } from "./TagInput";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const toTopic = (value: string) =>
  value
    .trim()
    .replace(/^#+/, "")
    .toLocaleLowerCase()
    .replace(/\s+/g, "-");

export function App() {
  const [topics, setTopics] = useState(["react", "accessibility"]);
  const [reviewers, setReviewers] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState<[string, string][] | null>(null);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSubmitted([...data.entries()].map(([key, value]) => [key, String(value)]));
  };

  return (
    <main className="page">
      <header className="intro">
        <h1>Tag Input</h1>
        <p>
          Type and press <kbd>Enter</kbd> or <kbd>,</kbd> to add. Paste a comma or newline separated list to add
          several at once. <kbd>Backspace</kbd> in an empty field selects the last tag, a second press removes it.{" "}
          <kbd>←</kbd> <kbd>→</kbd> move between tags, <kbd>Delete</kbd> removes, <kbd>Esc</kbd> goes back to typing.
        </p>
      </header>

      <form className="card" onSubmit={onSubmit}>
        <h2>New article</h2>

        <div className="field">
          <label htmlFor="title">Title</label>
          <input id="title" name="title" className="text-input" defaultValue="Building a tag input" />
        </div>

        <TagInput
          label="Topics"
          name="topics"
          description="Up to 5. Lowercased, spaces become dashes, a leading # is dropped."
          placeholder="Add a topic"
          value={topics}
          onChange={setTopics}
          max={5}
          transform={toTopic}
          validate={(value) => (value.length > 24 ? "Topics can be at most 24 characters." : null)}
        />

        <TagInput
          label="Reviewers"
          name="reviewers"
          description="Email addresses. Paste a list from a spreadsheet or an email thread."
          placeholder="name@example.com"
          value={reviewers}
          onChange={setReviewers}
          transform={(value) => value.replace(/^.*<(.+)>$/, "$1")}
          validate={(value) => (EMAIL.test(value) ? null : `“${value}” doesn't look like an email address.`)}
        />

        <div className="actions">
          <button type="submit" className="primary">
            Publish
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setTopics([]);
              setReviewers([]);
              setSubmitted(null);
            }}
          >
            Clear tags
          </button>
        </div>
      </form>

      {submitted && (
        <section className="card" aria-labelledby="payload-heading">
          <h2 id="payload-heading">Submitted form data</h2>
          <dl className="payload">
            {submitted.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value === "" ? <em>empty</em> : value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </main>
  );
}
