# 042 · Date Picker

**Type:** component · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-17

A date field that follows the WAI-ARIA date picker dialog pattern: a plain text input you can type a date into, and a calendar button that opens a modal grid you can drive entirely from the keyboard. Everything locale-specific comes from `Intl` instead of hard-coded tables, so switching the locale changes the first day of the week, the weekday and month names, the input order (`MM/DD/YYYY` vs `DD.MM.YYYY` vs `YYYY/MM/DD`) and even the arrow direction in right-to-left languages. The demo has a hotel booking range (check-out is constrained by check-in) and a delivery date where weekends are unavailable.

## Features

- Type a date in the locale's order or as ISO (`2026-12-17`), with any separator and two-digit years; invalid, out-of-range and unavailable dates get an inline error linked with `aria-describedby`
- `Alt` + `↓` in the field or the calendar button opens the dialog with focus on the selected day (or today, clamped to the allowed range)
- Arrow keys move by day and week, `Home` / `End` jump to the start and end of the week, `PageUp` / `PageDown` change month and `Shift` + `PageUp` / `PageDown` change year
- Jan 31 → next month lands on Feb 28/29 instead of overflowing into March
- `Enter` / `Space` or a click selects and closes; `Esc` or Cancel closes and returns focus to the button; `Tab` is trapped inside the dialog
- `min`, `max` and an `isDateUnavailable` predicate; unavailable days stay focusable with `aria-disabled` so you can still move through them
- Roving `tabindex` on the grid cells, `aria-selected`, `aria-current="date"` for today, full date `aria-label`s and an `aria-live` month heading
- Week start from `Intl.Locale#getWeekInfo()` with a fallback for engines that don't have it; RTL detection via `getTextInfo()`
- Light and dark themes, focus styles, forced-colors support; `prefers-reduced-motion` turns off the open animation

## What I practiced

- I kept all the calendar math in `calendar.ts` as pure functions on local-midnight `Date`s, and moved days only through the `Date(y, m, d + n)` constructor. That avoids the classic DST bug where adding `86_400_000` ms lands on 23:00 of the same day.
- I derived the input format from `Intl.DateTimeFormat#formatToParts` on a known date: the order of the `year` / `month` / `day` parts tells me how to read `03/04/2026`, and the same parts give me the `DD.MM.YYYY` hint. No per-locale format strings.
- I learned that moving DOM focus has to happen after React commits the new roving `tabindex`, so the grid sets a ref flag on keyboard moves and a layout effect focuses the `[tabindex="0"]` cell. Clicking the prev/next month buttons doesn't set the flag, so focus stays on the button.

## Run

```bash
npm install
npm run dev
```
