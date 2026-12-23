# 046 · Tag Input

**Type:** component · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-23

A controlled `<TagInput>` for topics, labels, email recipients and anything else that is "a list of short strings". It looks like one text field, but the tags inside are real list items with their own remove buttons, the keyboard works the way you'd expect from a mail client's "To" field, and screen reader users hear what was added, rejected or removed. Normalising, validating and de-duplicating live in a small pure module, so the same rules apply whether a value was typed, pasted as a list or committed on blur. The demo is an article form with a "Topics" field (max 5, auto-slugified) and a "Reviewers" field that accepts emails, including `Name <email>` pasted from a mail thread, and shows the submitted `FormData`.

## Features

- `Enter`, `,` or `;` adds the draft; an empty field lets `Enter` submit the form as usual
- Pasting `a, b, c` or a newline-separated column adds every item in one go; a single word pastes normally
- Two-step delete: `Backspace` (or `←`) at the start of the field selects the last tag, the next `Backspace` removes it
- On a tag: `←` / `→` move, `Home` jumps to the first tag, `End` / `Esc` back to the input, `Backspace` removes and moves left, `Delete` removes and stays in place
- Only the text input is in the tab order, so the field is one `Tab` stop no matter how many tags it holds
- `max`, `caseSensitive`, `transform` and `validate` props; duplicates and overflow are dropped, invalid values stay in the field so they can be fixed
- Error text and an `n / max` counter wired up with `aria-describedby` and `aria-invalid`; a polite live region announces changes
- `name` renders a hidden input, so the tags travel with a normal form submit
- Light and dark themes, a clear "selected" style on the focused tag, forced-colors support, and the pop-in animation is turned off with `prefers-reduced-motion`

## What I practiced

- I pushed every "can this value be added?" decision into `addTags`, which takes the current list and a batch of candidates and returns `{ tags, added, rejected }` with a reason for each rejection. Typing, pasting and blur all go through it, and the component just turns the result into state, an error message and an announcement.
- I wrote focus management as a tiny pure function, `focusAfterRemove(index, length, direction)`, after realising Backspace and Delete should land in different places. Focusing in `requestAnimationFrame` after `onChange` lets React render the shorter list before I move focus into it.
- I learned that a live region ignores a message identical to the one it already shows, so "already added" twice in a row was silent. Appending a zero-width space when the text repeats makes it speak again without any timers.

## Run

```bash
npm install
npm run dev
```
