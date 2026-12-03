import { Fragment, useEffect, useRef, type ReactNode } from "react";
import type { Match } from "./regex";

interface Props {
  text: string;
  matches: Match[];
  active: number;
}

export function Highlight({ text, matches, active }: Props) {
  const activeRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // Respects the container's `scroll-behavior`, which is only smooth when
    // the user hasn't asked for reduced motion.
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, matches]);

  const parts: ReactNode[] = [];
  let cursor = 0;

  matches.forEach((m, i) => {
    if (m.start > cursor) {
      parts.push(<Fragment key={`t${i}`}>{text.slice(cursor, m.start)}</Fragment>);
    }
    const isActive = i === active;
    parts.push(
      <mark
        key={`m${i}`}
        ref={isActive ? activeRef : undefined}
        className={[
          i % 2 ? "odd" : "even",
          m.text === "" ? "empty" : "",
          isActive ? "active" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {m.text}
      </mark>,
    );
    cursor = Math.max(cursor, m.end);
  });

  parts.push(<Fragment key="tail">{text.slice(cursor)}</Fragment>);

  return (
    <pre className="highlight" tabIndex={0} aria-label="Test text with matches highlighted">
      {parts}
      {/* keeps a trailing newline visible */}
      {"\n"}
    </pre>
  );
}
