# 053 · Habit Heatmap

**Type:** mini-app · **Stack:** React 19, TypeScript, Vite · **Date:** 2027-01-01

A habit tracker built around the contribution-graph layout: 53 columns of weeks, seven rows of weekdays, and a square per day whose shade is how many times you checked in (0 to 4). You keep several habits, switch between them, and each one gets its own hue, current and longest streak, active-day count and total. The grid is a real ARIA grid, so the whole year is reachable from the keyboard with one tab stop, and everything is saved to `localStorage`. On a first visit it opens with a seeded demo habit so there is something to look at.

## Features

- 53-week grid ending on today, Monday-first, month labels where a month starts, future days of the current week shown but disabled
- Click or <kbd>Enter</kbd>/<kbd>Space</kbd> adds a check-in (wrapping after 4), <kbd>Shift</kbd> takes one back, <kbd>0</kbd>–<kbd>4</kbd> set a level directly, <kbd>Delete</kbd> clears the day
- Roving tabindex with arrow keys (up/down by day, left/right by week), <kbd>Home</kbd>/<kbd>End</kbd> along a row, <kbd>Ctrl</kbd>+<kbd>Home</kbd>/<kbd>End</kbd> to the first day and today
- Every cell has a full label ("Thursday, December 24, 2026: 3 check-ins") and changes are announced through a `role="status"` region
- Levels are `oklch()` colours from one `--hue` variable per habit, with lightness steps flipped for dark mode; forced-colors fallback, visible focus rings, and no scale transitions under `prefers-reduced-motion`
- Current streak, longest streak, active days and check-ins for the visible year

## What I practiced

- **Date keys, not timestamps.** Days are stored as local `YYYY-MM-DD` strings and all arithmetic goes through `new Date(y, m, d + n)`. Adding `86_400_000` ms breaks twice a year at DST, and ISO strings compare lexicographically, so "is this in the future" is just `key > todayKey`.
- **Grid navigation that matches the picture.** The cells are laid out by weekday rows but the data is a list of days, so "down" is +1 day only if I'm not already on Sunday, and "right" is +7 days. `End` on a weekday that hasn't happened yet this week falls back one week. Focus moves through a ref map and an effect guarded by a `moveFocus` flag, so re-renders from clicking never steal focus.
- **A streak that forgives today.** The current streak starts counting from today if it has a check-in and from yesterday if it doesn't, because the day isn't missed until it's over. The longest streak is one pass over the sorted keys, checking whether each follows the previous by exactly one calendar day.

## Run

```bash
npm install
npm run dev
```
