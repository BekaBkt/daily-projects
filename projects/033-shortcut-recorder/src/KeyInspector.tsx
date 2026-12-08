import { useEffect, useState } from "react";
import { Keys } from "./Keys";
import { type Platform, chordFromEvent } from "./shortcut";

interface Snapshot {
  key: string;
  code: string;
  location: number;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  repeat: boolean;
  isComposing: boolean;
  chord: ReturnType<typeof chordFromEvent>;
}

const LOCATIONS = ["standard", "left", "right", "numpad"];

/** Shows exactly what the last keydown reported and what the normalizer made of it. */
export function KeyInspector({ platform }: { platform: Platform }) {
  const [last, setLast] = useState<Snapshot | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      setLast({
        key: event.key,
        code: event.code,
        location: event.location,
        ctrl: event.ctrlKey,
        alt: event.altKey,
        shift: event.shiftKey,
        meta: event.metaKey,
        repeat: event.repeat,
        isComposing: event.isComposing,
        chord: chordFromEvent(event),
      });
    }
    // Capture phase, so it still sees keys the recorder stops from bubbling.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  if (!last) {
    return <p className="muted">Press any key to see what the browser reports.</p>;
  }

  const modifiers =
    [last.ctrl && "ctrl", last.alt && "alt", last.shift && "shift", last.meta && "meta"]
      .filter(Boolean)
      .join(" + ") || "none";

  return (
    <dl className="inspector">
      <dt>key</dt>
      <dd>
        <code>{JSON.stringify(last.key)}</code>
      </dd>
      <dt>code</dt>
      <dd>
        <code>{last.code || "(empty)"}</code>
      </dd>
      <dt>location</dt>
      <dd>{LOCATIONS[last.location] ?? last.location}</dd>
      <dt>modifiers</dt>
      <dd>{modifiers}</dd>
      <dt>repeat</dt>
      <dd>{String(last.repeat)}</dd>
      <dt>isComposing</dt>
      <dd>{String(last.isComposing)}</dd>
      <dt>chord</dt>
      <dd>
        {last.chord ? (
          <Keys shortcut={[last.chord]} platform={platform} />
        ) : (
          <span className="muted">ignored (modifier or IME)</span>
        )}
      </dd>
    </dl>
  );
}
