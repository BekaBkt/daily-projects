# 049 · Specificity Calculator

**Type:** mini-app · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-27

A tool for answering "why is this rule losing?". You paste selectors, one rule per line, and it scores each as (IDs, classes, types), ranks them the way the cascade would if they all matched the same element, and tells you which column decided each pair, or that it was a tie settled by source order. The scoring follows Selectors Level 4, so the modern pseudo-classes come out right: `:is()`, `:not()` and `:has()` take their most specific argument, `:where()` is always zero, and `:nth-child(2n of .x)` counts one pseudo-class plus its `of` selector. The selector parser is written by hand, no dependencies besides React.

## Features

- Comma-separated lists split into separate rows, each line parsed on its own so one typo doesn't blank the table
- Token highlighting by column: IDs, class-level (classes, attributes, pseudo-classes), type-level (types, pseudo-elements), and selector-taking pseudo-classes in their own colour
- Breakdown panel with every part's contribution, a note on the unusual ones, and for `:is()`/`:not()`/`:has()`/`:nth-child(of)` the argument list with the counted one marked
- Handles attribute selectors with quoted values and `i`/`s` flags, namespaces (`svg|circle`, `*|*`), escapes (`.\31 23`, `#a\:b`), relative `:has(> img)`, `:host()`, `::slotted()`, `::part()`, and legacy `:before`/`:after`
- Errors per line with the message, a caret under the position, `aria-invalid` on the textarea and a `role="status"` region; rejects things browsers reject, like pseudo-elements inside `:is()` or a class after `::before`
- Rank by specificity or keep source order; selectors are real buttons with `aria-pressed`, the table has a caption and row headers, visible focus rings, and transitions only without `prefers-reduced-motion`

## What I practiced

- **Recursive descent for a grammar that nests.** `:is()` takes a selector list, whose selectors can contain `:not()`, which takes another list. Writing `parseList → parseComplex → parseCompound → readPseudo` as methods on one cursor made recursion free: `readPseudo` just calls `parseList` with `closing: true` and keeps going after the `)`. Passing options down (`relative` for `:has`, `noPseudoElements` inside logical pseudos) kept the context rules out of the tokenizer.
- **Specificity is not a sum of tokens anymore.** For CSS 2 selectors you can count `#`, `.` and words. Level 4 makes some pseudo-classes depend on their arguments, so each part carries its own `(a, b, c)` and the complex selector is the sum of parts, where a logical part's value is the max of its arguments by lexicographic comparison. `:where(#nav) a.active` losing to `.nav li a` was the case that made it click for me.
- **Whitespace is a combinator.** The descendant combinator has no character, so after each compound I skip whitespace and remember whether there was any: if the next thing is `>`, `+` or `~` the whitespace was padding, if it's another compound it was a combinator, and if it's neither it's an error at that position.

## Run

```bash
npm install
npm run dev
```
