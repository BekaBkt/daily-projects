# 030 · Accessible Tabs

**Type:** component · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-04

A compound tabs component (`<Tabs>`, `<TabList>`, `<Tab>`, `<TabPanel>`) that follows the WAI-ARIA tabs pattern instead of being a row of buttons that happen to toggle divs. The whole list is a single tab stop, arrow keys move between tabs, disabled tabs are skipped, and an indicator slides under the selected tab. The demo has a project settings card where you can switch between automatic and manual activation and flip the direction to RTL, plus a vertical, manual "release notes" list.

## Features

- Controlled (`value` + `onValueChange`) or uncontrolled (`defaultValue`), enforced by the prop types
- Roving `tabindex`: only one tab is in the tab order; when focus leaves the list the tab stop goes back to the selected tab, so `Tab`-ing back in always lands there
- `←` / `→` (or `↑` / `↓` when `orientation="vertical"`) move and wrap, `Home` / `End` jump to the first / last enabled tab, disabled tabs are skipped
- `activation="automatic"` selects on arrow keys; `activation="manual"` only moves focus and waits for `Enter` / `Space`, for panels that are expensive to render
- Arrow keys follow the reading direction: in RTL, `←` goes to the next tab
- Full ARIA wiring: `role="tablist"` with `aria-orientation` and a required label, `aria-selected`, `aria-controls` ↔ `aria-labelledby` ids from `useId`
- Panels always exist in the DOM (so `aria-controls` never dangles) but only render their content when selected, unless `keepMounted` is set
- Sliding indicator measured from the selected tab, kept in sync with a `ResizeObserver`; a scrolling list brings the newly selected tab into view
- Focus rings, light and dark themes, forced-colors styles; `prefers-reduced-motion` turns off the indicator slide and smooth scrolling

## What I practiced

- **Keyboard logic as a pure function.** `getTargetIndex(key, current, disabled, { orientation, direction })` in `roving.ts` knows nothing about React or the DOM. The component just collects the tab buttons, asks for an index and calls `.focus()`. Wrapping, skipping disabled tabs and the RTL flip are all a few lines of modular arithmetic that I could check in isolation.
- **Roving tabindex needs to know where focus is, not just what's selected.** My first version gave `tabIndex={0}` to the selected tab only, which breaks manual mode: after arrowing to another tab, `Shift+Tab` / `Tab` jumped back through the selected one. Tracking the focused tab in the list's context and resetting it in an `onBlur` that checks `relatedTarget` fixed it.
- **Measuring after every render is cheap if the state update bails out.** The indicator runs `measure` in a dependency-free `useLayoutEffect` and the setter returns the previous object when nothing moved, so React skips the re-render. That catches changes a `ResizeObserver` can't see, like flipping `dir`, and transitions only switch on after the first frame so nothing slides in from 0 on load.

## Run

```bash
npm install
npm run dev
```
