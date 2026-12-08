import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { Conflict } from "./conflicts";
import { Keys } from "./Keys";
import { type Chord, type Platform, type Shortcut, chordFromEvent } from "./shortcut";

/** How long the recorder waits for the second chord of a sequence. */
export const SEQUENCE_WAIT_MS = 1000;
const MAX_CHORDS = 2;

interface ShortcutRowProps {
  label: string;
  shortcut: Shortcut | null;
  conflicts: readonly Conflict[];
  platform: Platform;
  recording: boolean;
  onStartRecording: () => void;
  onCancelRecording: () => void;
  onRecord: (shortcut: Shortcut) => void;
  onClear: () => void;
}

export function ShortcutRow({
  label,
  shortcut,
  conflicts,
  platform,
  recording,
  onStartRecording,
  onCancelRecording,
  onRecord,
  onClear,
}: ShortcutRowProps) {
  const labelId = useId();
  const hintId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [captured, setCaptured] = useState<Chord[]>([]);
  const capturedRef = useRef<Chord[]>([]);
  const timerRef = useRef<number | undefined>(undefined);
  // A Space or Enter we consumed on keydown must not "click" the button on keyup.
  const swallowKeyUp = useRef(false);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (!recording) {
      window.clearTimeout(timerRef.current);
      capturedRef.current = [];
      setCaptured([]);
    }
  }, [recording]);

  function finish(chords: Chord[]) {
    window.clearTimeout(timerRef.current);
    capturedRef.current = [];
    setCaptured([]);
    onRecord(chords);
  }

  function start() {
    if (recording) return;
    buttonRef.current?.focus(); // Safari doesn't focus buttons on click
    onStartRecording();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!recording) return;
    const plain = !event.ctrlKey && !event.altKey && !event.metaKey;
    // Never trap focus: plain Tab leaves the recorder, and blur cancels it.
    if (event.key === "Tab" && plain) return;

    event.preventDefault();
    event.stopPropagation();
    swallowKeyUp.current = true;
    if (event.repeat) return;

    if (event.key === "Escape" && plain && !event.shiftKey) {
      onCancelRecording();
      return;
    }

    const chord = chordFromEvent(event.nativeEvent);
    if (!chord) return;

    const next = [...capturedRef.current, chord];
    if (next.length >= MAX_CHORDS) {
      finish(next);
      return;
    }
    capturedRef.current = next;
    setCaptured(next);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => finish(capturedRef.current), SEQUENCE_WAIT_MS);
  }

  function handleKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
    if (swallowKeyUp.current) {
      event.preventDefault();
      swallowKeyUp.current = false;
    }
  }

  const shown = recording ? captured : shortcut;
  const worst = conflicts[0]?.severity;

  return (
    <li className="row" data-severity={worst} data-recording={recording || undefined}>
      <span className="row-label" id={labelId}>
        {label}
      </span>

      <span className="row-keys">
        {shown && shown.length > 0 ? (
          <Keys shortcut={shown} platform={platform} />
        ) : (
          <span className="row-empty">{recording ? "Press a shortcut…" : "Not set"}</span>
        )}
      </span>

      <span className="row-actions">
        <button
          ref={buttonRef}
          type="button"
          className="record-button"
          aria-describedby={recording ? hintId : undefined}
          aria-labelledby={`${labelId}-btn ${labelId}`}
          id={`${labelId}-btn`}
          onClick={start}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onBlur={() => recording && onCancelRecording()}
        >
          {recording ? "Recording…" : "Change"}
        </button>
        <button
          type="button"
          className="ghost-button"
          disabled={!shortcut || recording}
          aria-labelledby={`${labelId}-clear ${labelId}`}
          id={`${labelId}-clear`}
          onClick={onClear}
        >
          Clear
        </button>
      </span>

      {recording && (
        <p className="row-hint" id={hintId}>
          Press a key combination. For a sequence like <kbd>G</kbd> then <kbd>I</kbd>, press the
          second key within a second. <kbd>Esc</kbd> cancels.
        </p>
      )}

      {!recording && conflicts.length > 0 && (
        <ul className="conflicts">
          {conflicts.map((conflict, i) => (
            <li key={i} className="conflict" data-severity={conflict.severity}>
              <span className="conflict-badge">{severityLabel[conflict.severity]}</span>{" "}
              {conflict.message}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const severityLabel = { error: "Conflict", warning: "Heads up", info: "Note" } as const;
