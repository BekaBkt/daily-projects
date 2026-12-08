import { Fragment } from "react";
import { type Platform, type Shortcut, chordLabels, describeShortcut } from "./shortcut";

interface KeysProps {
  shortcut: Shortcut;
  platform: Platform;
}

/** Key caps for sight, a spoken description for screen readers. */
export function Keys({ shortcut, platform }: KeysProps) {
  return (
    <span className="keys">
      <span aria-hidden="true" className="keys-visual">
        {shortcut.map((chord, i) => (
          <Fragment key={i}>
            {i > 0 && <span className="keys-then">then</span>}
            <span className="chord">
              {chordLabels(chord, platform).map((label, j) => (
                <kbd key={j}>{label}</kbd>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
      <span className="visually-hidden">{describeShortcut(shortcut, platform)}</span>
    </span>
  );
}
