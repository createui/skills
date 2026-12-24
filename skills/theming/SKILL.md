---
name: theming
description: Use when adding, editing or reviewing light and dark theme support in React UI, such as theme toggles, theme providers, dark mode classes, data-theme attributes, CSS color tokens, dark: utilities, prefers-color-scheme and colors that do not change with the theme. Covers the Create UI .dark and .light scopes, its dark variant, color-scheme and tokens defined per theme. For Create UI projects (components.json with the @createui registry, or @create-ui/* packages) and other React projects. Includes a script that checks the measurable rules.
version: 0.2.0
---

# Theming

A script checks the measurable rules without a model; you judge the rest. A rule marked manual is never "passed" by the script.

## Workflow

Script paths assume the skill is installed in `.claude/skills/`. If your agent keeps skills in another folder, use that folder.

1. Run from the project root:
   `node .claude/skills/theming/scripts/check-theming.mjs --adapter auto`
   It appends findings to `.design-review/findings.jsonl` and a run header to `.design-review/runs.jsonl`, and prints one summary line. Add `--files <path...>` to report only on changed files (theme facts are still read from the whole project), `--format text` to print the findings.
2. Read the exit code: `0` no error finding (read the warnings), `1` at least one error, `2` bad arguments or an unsafe `.design-review`, `3` nothing was checked (report "not checked", never "passed").
3. Fix the findings, run again, then go through the manual rules below.

## Rules

| Rule | Check | Script finds | Severity |
|---|---|---|---|
| `theme/dark-variant` | automatic | Tailwind v4 with a dark class or data attribute, `dark:` in the code and no `@custom-variant dark`, so `dark:` follows the system setting instead of the class | error |
| `theme/missing-token` | automatic | A color variable with a fixed value (literal color or palette step) defined for only one of light and dark | error |
| `theme/dark-override` | automatic, Create UI | `dark:` on a semantic token that already changes with the theme (`dark:bg-weak`) | warn |
| `theme/scope-variant` | automatic, Create UI | A `light` class box in the code and the old `&:is(.dark *)` variant | warn |
| `theme/media-conflict` | automatic | `@media (prefers-color-scheme: dark)` styles next to a class or attribute theme | warn |
| `theme/color-scheme` | automatic | A class theme with no `color-scheme: dark`, so native controls and scrollbars stay light | warn |
| `theme/css-raw-color` | automatic | A literal color in a CSS declaration of a themed project | warn |
| `theme/hydration` | automatic | `next-themes` in the project and `<html>` without `suppressHydrationWarning` | warn |
| `theme/js-color-branch` | automatic | `theme === 'dark' ? <color> : <color>` in render code | warn |
| `theme/first-paint` | manual | The stored or system theme is applied before the first paint (no light flash) | - |
| `theme/both-themes` | manual | Every changed view was looked at in light and in dark, including images, logos, shadows and charts | - |

## How Create UI themes work

- Dark mode is the `dark` class on `<html>`. A `light` or `dark` class on any element pins the mode for that box; nesting is covered up to four scopes.
- The `init` output defines the `dark` variant so `dark:` follows the nearest scope. Projects set up earlier need the two edits in the Colors documentation, "Theme scope".
- Token blocks: put overridden colors in `:root, .light` and in `.dark`. Keep radius, spacing and type tokens in a plain `:root`.
- `color-scheme` is `light` on `:root, .light` and `dark` on `.dark`.
- "System" means reading `prefers-color-scheme` in the theme provider and setting the class. The Create UI Next.js monorepo template does this with `next-themes` (`attribute="class"`, `defaultTheme="system"`, `enableSystem`).
- Semantic tokens switch by themselves. Do not add `dark:` to them.

For a box that must keep one mode (a colored banner), use `className="light"` or `className="dark"` on the box, not `dark:` overrides.

## Manual rules

- `theme/first-paint`: a theme read only in `useEffect` paints light first. Use `next-themes` or a small inline script in `<head>`.
- `theme/both-themes`: open the view in both themes. Say which you looked at; if you could not, say "not checked".

Record a judgment with `node .claude/skills/theming/scripts/emit.mjs --rule theme/first-paint --file <path> --line <n> --evidence "<what>" --severity warn`.

A theme color that is meant to be the same in both modes (a brand color) takes a marker on the line above: `/* design-allow: theme/missing-token brand-asset: <why> */`.

## Covered by other skills

Do not report these here:

- Raw palette and hex colors in JSX, also under `dark:` (`dark:bg-zinc-900`): `token-discipline`, `token/raw-color`. Run it too.
- Unknown color names and contrast in light and dark: `color-family`, `color/unknown-token` and `color/contrast`.

Details: `references/rules.md`.
