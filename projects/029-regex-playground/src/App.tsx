import { useId, useState, type KeyboardEvent } from "react";
import { Highlight } from "./Highlight";
import { MatchList } from "./MatchList";
import { effectiveFlags, USER_FLAGS, type UserFlag } from "./regex";
import { SAMPLES } from "./samples";
import { useMatcher, type MatcherState } from "./useMatcher";

const TIMEOUT_MS = 500;

function statusText(state: MatcherState): string {
  switch (state.kind) {
    case "idle":
      return "Type a pattern to start.";
    case "error":
      return state.message;
    case "timeout":
      return `Stopped after ${state.ms} ms. The pattern is probably backtracking catastrophically (look for nested quantifiers like (a+)+).`;
    case "done": {
      const n = state.matches.length;
      const count = `${n}${state.truncated ? "+" : ""} ${n === 1 ? "match" : "matches"}`;
      return `${count} in ${state.elapsed.toFixed(1)} ms`;
    }
  }
}

export function App() {
  const [pattern, setPattern] = useState(SAMPLES[0].pattern);
  const [flags, setFlags] = useState(SAMPLES[0].flags);
  const [text, setText] = useState(SAMPLES[0].text);
  const [active, setActive] = useState(0);
  const patternId = useId();
  const textId = useId();
  const helpId = useId();

  const state = useMatcher(pattern, flags, text, { timeout: TIMEOUT_MS });
  const matches = state.kind === "done" ? state.matches : [];
  const current = Math.min(active, Math.max(matches.length - 1, 0));

  function toggleFlag(flag: UserFlag) {
    setFlags((prev) => {
      if (prev.includes(flag)) return prev.replace(flag, "");
      // u and v can't be combined; picking one drops the other.
      const other = flag === "u" ? "v" : flag === "v" ? "u" : "";
      return (other ? prev.replace(other, "") : prev) + flag;
    });
  }

  function step(delta: number) {
    if (matches.length === 0) return;
    setActive((current + delta + matches.length) % matches.length);
  }

  function onPatternKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    step(event.shiftKey ? -1 : 1);
  }

  function loadSample(index: number) {
    const sample = SAMPLES[index];
    setPattern(sample.pattern);
    setFlags(sample.flags);
    setText(sample.text);
    setActive(0);
  }

  return (
    <main className="app">
      <header>
        <h1>Regex Playground</h1>
        <p>
          Live matches, capture groups with their names and offsets, and a
          worker that pulls the plug on runaway patterns after {TIMEOUT_MS} ms.
        </p>
      </header>

      <div className="samples" role="group" aria-label="Samples">
        {SAMPLES.map((s, i) => (
          <button key={s.label} type="button" onClick={() => loadSample(i)}>
            {s.label}
          </button>
        ))}
      </div>

      <section className="panel" aria-label="Pattern">
        <label htmlFor={patternId}>Pattern</label>
        <div className={`pattern-row ${state.kind === "error" ? "invalid" : ""}`}>
          <span aria-hidden="true">/</span>
          <input
            id={patternId}
            value={pattern}
            onChange={(e) => {
              setPattern(e.target.value);
              setActive(0);
            }}
            onKeyDown={onPatternKeyDown}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={state.kind === "error"}
            aria-describedby={helpId}
          />
          <span aria-hidden="true">/{effectiveFlags(flags)}</span>
        </div>
        <p id={helpId} className="hint">
          Enter / Shift+Enter jump to the next / previous match. The g and d
          flags are always on.
        </p>

        <div className="flags" role="group" aria-label="Flags">
          {USER_FLAGS.map(({ flag, label }) => (
            <button
              key={flag}
              type="button"
              aria-pressed={flags.includes(flag)}
              title={label}
              onClick={() => toggleFlag(flag)}
            >
              <code>{flag}</code>
              <span className="visually-hidden">{label}</span>
            </button>
          ))}
        </div>

        <p
          className={`status status-${state.kind}`}
          role="status"
          aria-live="polite"
        >
          {statusText(state)}
        </p>
      </section>

      <div className="layout">
        <section className="panel">
          <label htmlFor={textId}>Test text</label>
          <textarea
            id={textId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            spellCheck={false}
          />
          <h2>Preview</h2>
          <Highlight text={text} matches={matches} active={current} />
        </section>

        <section className="panel" aria-labelledby="matches-title">
          <div className="matches-head">
            <h2 id="matches-title">Matches</h2>
            <div className="stepper">
              <button
                type="button"
                onClick={() => step(-1)}
                disabled={matches.length < 2}
                aria-label="Previous match"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                disabled={matches.length < 2}
                aria-label="Next match"
              >
                ↓
              </button>
            </div>
          </div>
          {state.kind === "done" ? (
            <MatchList matches={matches} active={current} onSelect={setActive} />
          ) : (
            <p className="empty-note">Nothing to show yet.</p>
          )}
        </section>
      </div>
    </main>
  );
}
