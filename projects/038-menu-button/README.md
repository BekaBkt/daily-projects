# 038 · Menu Button

**Type:** component · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-13

A compound menu button (`<Menu>`, `<MenuItem>`, `<MenuCheckboxItem>`, `<MenuRadioGroup>`, `<MenuRadioItem>`, `<MenuGroup>`, `<MenuSeparator>`) that follows the WAI-ARIA menu button pattern instead of being a `<div>` that appears on click. The menu opens in the top layer with the Popover API, so it never gets clipped by an `overflow: hidden` card, and it flips above the trigger when there's no room below. The demo is a small file browser: a "View" menu with checkbox options and a sort-by radio group, and a "⋯" actions menu on every row that can open, duplicate, star or delete the file.

## Features

- `Enter`, `Space` or `↓` opens the menu and focuses the first item, `↑` opens it on the last item
- `↑` / `↓` wrap, `Home` / `End` (and `PageUp` / `PageDown`) jump to the ends, focus follows the pointer on hover
- Typeahead: type the first letters of an item; pressing the same letter again cycles through matches
- `Esc` closes and returns focus to the button; `Tab` closes and moves on to the next element on the page; a press outside closes without stealing focus
- Checkbox and radio items: `Space` and clicks toggle and keep the menu open, `Enter` toggles and closes
- Disabled items stay focusable (`aria-disabled`) so the action is still discoverable, but do nothing
- Labelled groups via `role="group"` + `aria-labelledby`, `aria-haspopup`, `aria-expanded` and `aria-controls` on the trigger
- Rendered with `popover="manual"` when supported, positioned with `position: fixed` and kept in place on scroll and resize; falls back to a fixed layer without the Popover API
- Light and dark themes, focus styles, forced-colors support; `prefers-reduced-motion` turns off the open animation

## What I practiced

- I kept keyboard behaviour and placement in pure functions. `moveIndex` and `typeahead` in `navigation.ts` and `computePosition` in `position.ts` take plain numbers and strings, so the "same letter cycles, longer query stays on the current match" rule and the "flip only if there's more room above" rule are a few lines I can reason about without a browser.
- I learned that `Tab` out of a menu is easiest when I don't fight the browser. Instead of computing the next focusable element myself, the keydown handler focuses the trigger synchronously and lets the default `Tab` action continue from there, so `Tab` and `Shift+Tab` both land next to the button.
- I passed an activation "intent" (pointer, Enter or Space) through context so every item type uses a single `onClick`. The menu sets the intent before calling `.click()` on the focused item, and checkbox and radio items read it to decide whether to close.

## Run

```bash
npm install
npm run dev
```
