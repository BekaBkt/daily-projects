# 041 · Semver Range Checker

**Type:** mini-app · **Stack:** React 19, TypeScript, Vite · **Date:** 2026-12-16

A tool for reading npm version ranges the way npm does. You type a range like `^0.2.3`, `~1.2`, `1.2 - 2` or `<1.0.0 || >=2.0.0 <2.1`, and it shows what each token desugars to (`^0.2.3` → `>=0.2.3 <0.3.0-0`), a plain-English reading of every `||` set, and a list of published versions marked as match or no match. Every rejected version says why: which comparator it failed, or that it's a prerelease the range never opted into. It also shows which version `npm install` would pick. The range and version logic is written from scratch against the SemVer 2.0 spec and node-semver's desugaring rules, with no dependency.

## Features

- Caret, tilde (`~` and `~>`), x-ranges (`1.x`, `1.2.*`, bare `1`), hyphen ranges with partial bounds, primitive comparators, `||` and `>= 1.2.3` with a space
- Per-token breakdown chips and a readable sentence per comparator set, hiding the `-0` trick behind wording like "below 2.0.0, no 2.0.0 prereleases"
- Prerelease rules, plus an `--include-prerelease` toggle that changes both matching and how lower bounds are built
- Full SemVer 2.0 precedence: numeric vs alphanumeric identifiers, `1.0.0-alpha < 1.0.0-alpha.1`, build metadata ignored
- Specific parse errors (`"1.x.3" has a number after a wildcard.`) in a `role="status"` region, with `aria-invalid` on the input
- Results as a real table with row headers, preset ranges as `aria-pressed` buttons, visible focus rings, light/dark themes, no transitions under `prefers-reduced-motion`

## What I practiced

- **Desugaring every range into five primitive operators.** Once `^`, `~`, x-ranges and hyphens all become `<`, `<=`, `>`, `>=`, `=` on full versions, matching is one loop. The fiddly part is caret: the first non-zero part is the one that's locked, so `^0.0.3` only allows `0.0.3`, and `^0.0.x` means `<0.1.0-0`.
- **The prerelease gate.** Passing all comparators isn't enough for `1.3.0-beta.1`. Some comparator in the same set has to carry a prerelease on the same `major.minor.patch`. The `-0` on upper bounds (`<2.0.0-0`) is what keeps `2.0.0-rc.1` out of `^1.2.3`, because `0` is the lowest possible prerelease identifier.
- **Testing against the reference.** I ran my `satisfies` against node-semver on 33 ranges × 700 versions, with and without `includePrerelease` (about 46,000 checks). It caught two things I'd missed: `1.x.3` is invalid rather than `1.x`, and with `includePrerelease` a full hyphen lower bound becomes `>=1.2.3-0`.

## Run

```bash
npm install
npm run dev
```
