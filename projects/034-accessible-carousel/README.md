# 034 · Accessible Carousel

**Type:** component · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-09

A carousel that follows the WAI-ARIA carousel pattern and lets the browser do the sliding. The track is a plain `overflow-x` container with CSS scroll snap, so touch swipes, trackpads and momentum all work natively; React only measures where the track can stop, keeps the picker dots in sync and drives the buttons. Autoplay is treated as something the user can always get out of: it has a visible stop button, it stops for good as soon as you interact, and it never starts on its own for people who prefer reduced motion. The demo has a looping, autoplaying set of trip cards and a manual "release highlights" carousel that shows two cards at a time on wide screens.

## Features

- `<Carousel label autoplay interval loop>` wraps each child in a slide with `role="group"`, `aria-roledescription="slide"` and an "N of M" label; the root is a labelled `aria-roledescription="carousel"` section
- Works with one slide in view or several: the picker has one dot per reachable snap position, not per slide, so a "page" at the end of the track is never a dead dot
- Previous / Next buttons (wrapping or stopping at the ends with `aria-disabled`), picker dots with `aria-current`, and `←` `→` `Home` `End` anywhere in the controls
- Slides that are only partly in view are `inert`, so `Tab` stays on what you can see instead of scrolling the track sideways
- Autoplay pauses on hover, when the tab is hidden and when the carousel is scrolled off-screen; any focus or swipe inside it (other than on the play/pause button) stops it until the user presses play again
- A polite live region says "Slide 3 of 5" / "Slides 3–4 of 4" after a manual change and stays silent while rotating
- A progress bar shows the time left on the current slide and restarts in step with the timer
- `prefers-reduced-motion`: autoplay starts paused, programmatic scrolls jump instead of gliding and transitions are off; focus rings, light/dark themes and forced-colors styles throughout

## What I practiced

- **Letting scroll snap own the position.** Instead of a `translateX` driven by state, the DOM scroll position is the source of truth and React derives the current step from it. The pure helpers in `carousel-math.ts` turn slide offsets into the list of positions the track can actually stop at (clamping to `maxScroll` and dropping duplicates), which is what made the multi-card layout work without special cases.
- **Programmatic smooth scrolls need a "target" flag.** Going from slide 1 to 5 scrolls past 2, 3 and 4, and syncing on every scroll event made the dots flicker and the live region chatter. While a target is set the scroll listener only waits for the scroll to go quiet (a small `scrollend` stand-in) and then measures once. I also had to skip setting the target when the track is already in place, otherwise no scroll event ever arrives to clear it.
- **Autoplay as derived state.** `playing` is the user's choice and `rotating` is `playing && !hovered && pageVisible && onScreen`. A `setTimeout` keyed on the current index (rather than `setInterval`) gives every slide the full interval, and the progress bar remounts on the same conditions so it can't drift from the timer.

## Run

```bash
npm install
npm run dev
```
