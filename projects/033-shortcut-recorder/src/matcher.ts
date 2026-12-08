import { type Chord, type Shortcut, chordEquals, isStrictPrefix, shortcutEquals } from "./shortcut";

export interface Binding<Id extends string = string> {
  id: Id;
  shortcut: Shortcut;
}

export type MatchResult<Id extends string = string> =
  | { type: "match"; id: Id }
  | { type: "pending"; sequence: Shortcut }
  | { type: "none" };

/**
 * Feeds chords one at a time and reports when a binding completes.
 *
 * Sequences like "G I" need memory between key presses: after "G" the matcher
 * answers `pending` and waits up to `timeoutMs` for the next chord. If the next
 * chord doesn't continue any sequence, it gets a second chance on its own, so
 * "G" followed by Mod+K still opens whatever Mod+K is bound to.
 *
 * When one binding is a prefix of another ("G" and "G I") the exact match wins
 * right away. The conflict checker flags that combination, since the longer one
 * could never fire.
 */
export function createSequenceMatcher<Id extends string>(
  bindings: readonly Binding<Id>[],
  timeoutMs = 1000,
) {
  let buffer: Chord[] = [];
  let lastAt = -Infinity;

  function resolve(sequence: Chord[]): MatchResult<Id> {
    let continues = false;
    for (const binding of bindings) {
      if (shortcutEquals(binding.shortcut, sequence)) return { type: "match", id: binding.id };
      if (isStrictPrefix(sequence, binding.shortcut)) continues = true;
    }
    return continues ? { type: "pending", sequence } : { type: "none" };
  }

  return {
    feed(chord: Chord, now: number): MatchResult<Id> {
      if (now - lastAt > timeoutMs) buffer = [];
      lastAt = now;

      const attempts = buffer.length > 0 ? [[...buffer, chord], [chord]] : [[chord]];
      for (const sequence of attempts) {
        const result = resolve(sequence);
        if (result.type === "none") continue;
        buffer = result.type === "pending" ? sequence : [];
        return result;
      }
      buffer = [];
      return { type: "none" };
    },
    reset() {
      buffer = [];
      lastAt = -Infinity;
    },
  };
}

/** Exported for the conflict checker: does any chord of `shortcut` equal `chord`? */
export function containsChord(shortcut: Shortcut, chord: Chord): boolean {
  return shortcut.some((c) => chordEquals(c, chord));
}
