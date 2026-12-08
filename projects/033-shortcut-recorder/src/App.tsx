import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findConflicts } from "./conflicts";
import { KeyInspector } from "./KeyInspector";
import { ACTIONS, type ActionId, useKeymap } from "./keymap";
import { Keys } from "./Keys";
import { type Binding, createSequenceMatcher } from "./matcher";
import { SEQUENCE_WAIT_MS, ShortcutRow } from "./ShortcutRow";
import {
  type Platform,
  type Shortcut,
  chordFromEvent,
  describeShortcut,
  detectPlatform,
  hasCommandModifier,
  parseShortcut,
  serializeShortcut,
} from "./shortcut";

function safeParse(text: string | null, platform: Platform): Shortcut | null {
  if (!text) return null;
  try {
    return parseShortcut(text, platform);
  } catch {
    return null;
  }
}

/** Fields where single keys are text, not commands. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "range", "submit", "reset", "color"].includes(target.type);
  }
  return false;
}

const labelOf = (id: ActionId) => ACTIONS.find((a) => a.id === id)?.label ?? id;

interface LogEntry {
  n: number;
  id: ActionId;
  shortcut: Shortcut;
}

export function App() {
  const [platform, setPlatform] = useState<Platform>(detectPlatform);
  const { keymap, setBinding, reset } = useKeymap();
  const [recordingId, setRecordingId] = useState<ActionId | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [pending, setPending] = useState<Shortcut | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const scratchRef = useRef<HTMLInputElement>(null);
  const recordingRef = useRef(recordingId);

  useEffect(() => {
    recordingRef.current = recordingId;
  }, [recordingId]);

  // A live region only speaks when its text changes, so nudge repeats.
  const announce = useCallback((message: string) => {
    setAnnouncement((previous) => (previous === message ? `${message}\u00a0` : message));
  }, []);

  const bindings = useMemo(
    () =>
      ACTIONS.map((action) => ({
        id: action.id,
        label: action.label,
        shortcut: safeParse(keymap[action.id], platform),
      })),
    [keymap, platform],
  );
  const conflicts = useMemo(() => findConflicts(bindings, platform), [bindings, platform]);

  const matcher = useMemo(
    () =>
      createSequenceMatcher(
        bindings.flatMap((b): Binding<ActionId>[] =>
          b.shortcut ? [{ id: b.id, shortcut: b.shortcut }] : [],
        ),
        SEQUENCE_WAIT_MS,
      ),
    [bindings],
  );

  const run = useCallback(
    (id: ActionId) => {
      const shortcut = bindings.find((b) => b.id === id)?.shortcut ?? [];
      setLog((entries) => [{ n: (entries[0]?.n ?? 0) + 1, id, shortcut }, ...entries].slice(0, 6));
      announce(`Ran ${labelOf(id)}.`);
      if (id === "search") scratchRef.current?.focus();
    },
    [bindings, announce],
  );

  useEffect(() => {
    let pendingTimer: number | undefined;

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || recordingRef.current) return;
      const chord = chordFromEvent(event);
      if (!chord) return;
      // In a text field only modifier shortcuts count; "g" there is just a letter.
      if (isTypingTarget(event.target) && !hasCommandModifier(chord)) return;

      const result = matcher.feed(chord, event.timeStamp);
      window.clearTimeout(pendingTimer);
      if (result.type === "none") {
        setPending(null);
        return;
      }
      event.preventDefault();
      if (result.type === "pending") {
        setPending(result.sequence);
        pendingTimer = window.setTimeout(() => setPending(null), SEQUENCE_WAIT_MS);
        return;
      }
      setPending(null);
      run(result.id);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(pendingTimer);
    };
  }, [matcher, run]);

  function record(id: ActionId, shortcut: Shortcut) {
    const serialized = serializeShortcut(shortcut, platform);
    setBinding(id, serialized);
    setRecordingId(null);

    const next = bindings.map((b) => (b.id === id ? { ...b, shortcut } : b));
    const problems = findConflicts(next, platform).get(id)?.filter((c) => c.severity !== "info");
    const suffix = problems?.length
      ? ` ${problems.length} ${problems.length === 1 ? "issue" : "issues"} found.`
      : "";
    announce(`${labelOf(id)} set to ${describeShortcut(shortcut, platform)}.${suffix}`);
  }

  return (
    <main className="page">
      <header className="intro">
        <h1>Shortcut Recorder</h1>
        <p>
          Record keyboard shortcuts, see how the browser reports each key, and catch conflicts with
          the browser, the OS, and each other before users do. Shortcuts are saved with{" "}
          <code>Mod</code>, which means <kbd>⌘</kbd> on a Mac and <kbd>Ctrl</kbd> everywhere else.
        </p>
      </header>

      <section className="panel" aria-labelledby="keymap-title">
        <div className="panel-head">
          <h2 id="keymap-title">Keymap</h2>
          <fieldset className="platform">
            <legend className="visually-hidden">Keyboard</legend>
            {(["mac", "pc"] as const).map((p) => (
              <label key={p}>
                <input
                  type="radio"
                  name="platform"
                  value={p}
                  checked={platform === p}
                  onChange={() => setPlatform(p)}
                />
                {p === "mac" ? "Mac" : "Windows / Linux"}
              </label>
            ))}
          </fieldset>
          <button type="button" className="ghost-button" onClick={reset}>
            Reset to defaults
          </button>
        </div>

        <ul className="rows">
          {bindings.map((binding) => (
            <ShortcutRow
              key={binding.id}
              label={binding.label}
              shortcut={binding.shortcut}
              conflicts={conflicts.get(binding.id) ?? []}
              platform={platform}
              recording={recordingId === binding.id}
              onStartRecording={() => {
                setRecordingId(binding.id);
                announce(`Recording a shortcut for ${binding.label}.`);
              }}
              onCancelRecording={() => {
                setRecordingId(null);
                announce("Recording cancelled.");
              }}
              onRecord={(shortcut) => record(binding.id, shortcut)}
              onClear={() => {
                setBinding(binding.id, null);
                announce(`${binding.label} cleared.`);
              }}
            />
          ))}
        </ul>
      </section>

      <div className="columns">
        <section className="panel" aria-labelledby="try-title">
          <h2 id="try-title">Try it</h2>
          <p className="muted">
            Press any shortcut from the keymap. Single keys are ignored while typing in the field
            below, modifier shortcuts still work there.
          </p>
          <label className="scratch">
            Scratch field
            <input ref={scratchRef} type="text" placeholder="Type here, IME included" />
          </label>
          <p className="pending" data-active={pending ? true : undefined}>
            {pending ? (
              <>
                <Keys shortcut={pending} platform={platform} /> waiting for the next key…
              </>
            ) : (
              "Idle"
            )}
          </p>
          <ol className="log" aria-label="Recent actions">
            {log.map((entry) => (
              <li key={entry.n}>
                <span>{labelOf(entry.id)}</span>
                <Keys shortcut={entry.shortcut} platform={platform} />
              </li>
            ))}
          </ol>
        </section>

        <section className="panel" aria-labelledby="inspector-title">
          <h2 id="inspector-title">Key inspector</h2>
          <KeyInspector platform={platform} />
        </section>
      </div>

      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </main>
  );
}
