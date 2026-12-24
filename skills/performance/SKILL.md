---
name: performance
description: Finds loading and rendering cost problems in React/JSX UI source and tells how to measure the rest. Use when writing or reviewing images, video, iframes, web fonts, CSS or motion animations, icon imports and "use client" boundaries, or when a page shifts while loading (CLS), paints late or ships too much JavaScript. For Create UI projects (components.json with the @createui registry, or @create-ui/* packages) and other React projects.
version: 0.3.0
---

# UI performance

A script finds the problems visible in source code, without a model, a network or a browser. It does not measure anything: no CLS, LCP or bundle size comes from it. Measure those as described below. A rule marked manual is never "passed" by the script.

## Workflow

Script paths assume the skill is installed in `.claude/skills/`. If your agent keeps skills in another folder, use that folder.

1. Run from the project root:
   `node .claude/skills/performance/scripts/check-performance.mjs --adapter auto`
   It appends findings to `.design-review/findings.jsonl` and a run header to `.design-review/runs.jsonl`, and prints one summary line. Add `--files <path...>` to limit it to changed files, `--format text` to print the findings.
2. Read the exit code: `0` no error finding (read the warnings), `1` at least one error, `2` bad arguments or an unsafe `.design-review`, `3` nothing was checked (report "not checked", never "passed").
3. Fix the findings, run again, then go through the manual rules.

## Rules

| Rule | Check | Script finds | Severity |
|---|---|---|---|
| `performance/media-dimensions` | automatic | `<img>`, `<video>`, `<iframe>` with no `width` and `height`, no unprefixed height, `size-*` or `aspect-*` class, not absolute or fixed (`auto` and `%` sizes do not count) | error |
| `performance/font-preload` | automatic | `<link rel="preload" as="font">` without `crossOrigin` | error |
| `performance/font-display` | automatic | `@font-face` without `font-display`; a Google Fonts URL without `display=` | warn |
| `performance/layout-animation` | automatic | CSS `transition`, `@keyframes`, `transition-[width]` classes or `motion.*` props that animate width, height (also min and max), grid template rows or columns, position, margin or padding; `transition: all` | warn; `all` is info |
| `performance/icon-import` | automatic | `import * as X` or `export *` from an icon package, lucide-react's `icons` object | error for a lookup by name or `icons`, else warn |
| `performance/client-boundary` | automatic, Next.js | `"use client"` in a file with no hook, handler, browser API, spread, function or named value passed to a component, or unknown third-party import | warn |
| `performance/layout-shift` | manual, measure | CLS in a running page | error above 0.1 |
| `performance/largest-paint` | manual, measure | The largest element is discovered late, lazy loaded or blocked | warn |
| `performance/bundle-weight` | manual, measure | A route ships a dependency it does not need | warn |

## Fixing

- Media: give the intrinsic `width` and `height` and let CSS scale it (`w-full h-auto`), or reserve the box with `aspect-video` or `aspect-[4/3]`. Do not invent dimensions: read them from the file or the data.
- `next/image` checks its own `width`, `height` or `fill`, so the script skips it.
- Animation: move with `translate`, resize with `scale`, fade with `opacity`. A disclosure that must animate its height is a real case: keep it and record an exception. In Create UI projects take timing from the motion tokens (`--duration-*`, `--ease-*`), not raw values.
- Fonts: `next/font` sets `font-display` for you. Preload only the files used above the fold.
- Icons: named imports only. In Create UI projects import from `@create-ui/assets/icons`; do not add a second icon package.

## Measuring (manual rules)

Measure a production build served locally or a preview deployment, never a dev server, and state the viewport and throttling with each number.

- Layout shift: run Lighthouse (Chrome DevTools, Lighthouse panel, mobile) or record in the Performance panel. CLS at or below 0.1 is "good" (web.dev/articles/cls). A load-only run misses shifts after clicks or late data, so also scroll and interact while recording.
- Largest paint: in the same trace, find the LCP element. It should be in the HTML, not `loading="lazy"`, and `fetchPriority="high"` (or `priority` / `preload` on `next/image`, by version) if it is an image. 2.5 s or less is "good" (web.dev/articles/lcp).
- Bundle weight: read the build output or a bundle analyzer and compare the route before and after your change.

If you could not measure, write "not measured". Record a measured or judged result with:

`node .claude/skills/performance/scripts/emit.mjs --rule performance/layout-shift --file app/page.tsx --line 1 --evidence "CLS 0.24, 390px, mobile throttling" --severity error`

## Exceptions

A justified case gets a marker on the same line or the line above: `design-allow: performance/layout-animation third-party: <why>`. Codes: `third-party`, `brand-asset`, `data-viz`, `generated`, `legacy-migration`. In CSS or JSX wrap it in a comment.

## Limits

The script reads text. It does not follow imports, so a size set in a stylesheet or by a wrapper component is reported as missing, and a class name built from variables is not judged. Installed Create UI components in the ui folder are skipped. Function props to client components keep the directive: a file that passes a function, or a name, object or array that may hold one, to a component is not reported. This also silences data calls and member reads, such as `title={t('x')}`.
