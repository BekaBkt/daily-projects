import { useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import {
  addTags,
  describeRejection,
  focusAfterRemove,
  hasDelimiter,
  removeAt,
  splitCandidates,
  type AddOptions,
} from "./tags";

export interface TagInputProps extends AddOptions {
  label: string;
  value: string[];
  onChange: (tags: string[]) => void;
  description?: string;
  placeholder?: string;
  /** When set, a hidden input carries the tags (comma-joined) into form submissions. */
  name?: string;
  /** Commit the draft when the field loses focus. */
  addOnBlur?: boolean;
}

export function TagInput({
  label,
  value,
  onChange,
  description,
  placeholder,
  name,
  addOnBlur = true,
  max,
  caseSensitive,
  transform,
  validate,
}: TagInputProps) {
  const id = useId();
  const inputId = `${id}-input`;
  const descriptionId = `${id}-description`;
  const errorId = `${id}-error`;
  const countId = `${id}-count`;

  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const inputRef = useRef<HTMLInputElement>(null);
  const tagRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const atLimit = max !== undefined && value.length >= max;

  // A live region only speaks when its text changes, so repeated identical
  // messages ("already added" twice) get a zero-width space toggled on.
  const announce = (message: string) => {
    setAnnouncement((previous) => (previous === message ? `${message}\u200b` : message));
  };

  const focusTag = (index: number | "input") => {
    // Wait a frame so React has rendered the new list before we focus into it.
    requestAnimationFrame(() => {
      if (index === "input") inputRef.current?.focus();
      else tagRefs.current[index]?.focus();
    });
  };

  const commit = (raw: string): boolean => {
    const candidates = splitCandidates(raw);
    if (candidates.length === 0) return true;

    const result = addTags(value, candidates, { max, caseSensitive, transform, validate });
    if (result.added.length > 0) onChange(result.tags);

    const firstProblem = result.rejected.find((r) => r.reason !== "empty");
    setError(firstProblem ? describeRejection(firstProblem, max) : null);

    const parts: string[] = [];
    if (result.added.length === 1) parts.push(`Added ${result.added[0]}.`);
    else if (result.added.length > 1) parts.push(`Added ${result.added.length} items: ${result.added.join(", ")}.`);
    if (firstProblem) parts.push(describeRejection(firstProblem, max));
    if (parts.length > 0) announce(parts.join(" "));

    // Keep whatever couldn't be added in the field so it can be fixed,
    // except duplicates and limit overflow, which there's no point editing.
    const leftover = result.rejected.filter((r) => r.reason === "invalid").map((r) => r.value);
    setDraft(leftover.join(", "));
    return leftover.length === 0;
  };

  const remove = (index: number, direction: "backward" | "forward") => {
    const removed = value[index];
    onChange(removeAt(value, index));
    setError(null);
    announce(`Removed ${removed}.`);
    focusTag(focusAfterRemove(index, value.length, direction));
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const caretAtStart = input.selectionStart === 0 && input.selectionEnd === 0;

    switch (event.key) {
      case "Enter":
        // Only swallow Enter when there's something to add, so an empty
        // field still submits the surrounding form.
        if (draft.trim() !== "") {
          event.preventDefault();
          commit(draft);
        }
        break;
      case "Backspace":
        // Two-step delete: the first Backspace selects the last tag, the
        // second removes it. Deleting straight away is too easy to trigger.
        if (caretAtStart && value.length > 0) {
          event.preventDefault();
          focusTag(value.length - 1);
        }
        break;
      case "ArrowLeft":
        if (caretAtStart && value.length > 0) {
          event.preventDefault();
          focusTag(value.length - 1);
        }
        break;
      case "Escape":
        if (draft !== "" || error !== null) {
          event.preventDefault();
          setDraft("");
          setError(null);
        }
        break;
    }
  };

  const onTagKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        focusTag(Math.max(0, index - 1));
        break;
      case "ArrowRight":
        event.preventDefault();
        focusTag(index + 1 < value.length ? index + 1 : "input");
        break;
      case "Home":
        event.preventDefault();
        focusTag(0);
        break;
      case "End":
        event.preventDefault();
        focusTag("input");
        break;
      case "Backspace":
        event.preventDefault();
        remove(index, "backward");
        break;
      case "Delete":
        event.preventDefault();
        remove(index, "forward");
        break;
      case "Escape":
        event.preventDefault();
        focusTag("input");
        break;
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    if (!hasDelimiter(text)) return; // a single word pastes normally
    event.preventDefault();
    const input = event.currentTarget;
    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? draft.length;
    commit(draft.slice(0, start) + text + draft.slice(end));
  };

  const describedBy = [description ? descriptionId : null, max !== undefined ? countId : null, error ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="tag-field">
      <label className="tag-label" htmlFor={inputId}>
        {label}
      </label>
      {description && (
        <p className="tag-description" id={descriptionId}>
          {description}
        </p>
      )}

      {/* Clicking the padding around the tags should behave like clicking the field. */}
      <div
        className="tag-box"
        data-invalid={error ? "" : undefined}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            event.preventDefault();
            inputRef.current?.focus();
          }
        }}
      >
        {value.length > 0 && (
          <ul className="tag-list" aria-label={`${label}, ${value.length} selected`}>
            {value.map((tag, index) => (
              <li key={tag} className="tag">
                <span className="tag-text">{tag}</span>
                <button
                  ref={(node) => {
                    tagRefs.current[index] = node;
                  }}
                  type="button"
                  className="tag-remove"
                  tabIndex={-1}
                  aria-label={`Remove ${tag}`}
                  onClick={() => remove(index, "forward")}
                  onKeyDown={(event) => onTagKeyDown(event, index)}
                >
                  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}

        <input
          ref={inputRef}
          id={inputId}
          className="tag-input"
          value={draft}
          placeholder={atLimit ? undefined : placeholder}
          autoComplete="off"
          enterKeyHint="enter"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(event) => {
            const next = event.target.value;
            setError(null);
            if (hasDelimiter(next)) commit(next);
            else setDraft(next);
          }}
          onKeyDown={onInputKeyDown}
          onPaste={onPaste}
          onBlur={() => {
            if (addOnBlur && draft.trim() !== "") commit(draft);
          }}
        />
      </div>

      <div className="tag-meta">
        {error ? (
          <p className="tag-error" id={errorId}>
            {error}
          </p>
        ) : (
          <span />
        )}
        {max !== undefined && (
          <p className="tag-count" id={countId} data-full={atLimit ? "" : undefined}>
            {value.length} / {max}
          </p>
        )}
      </div>

      {name && <input type="hidden" name={name} value={value.join(",")} />}

      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </div>
  );
}
