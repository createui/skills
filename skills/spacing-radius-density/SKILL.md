---
name: spacing-radius-density
description: Checks and guides spacing, corner radius and density in React UI. Use when writing or reviewing cards, forms, toolbars, dialogs, tables or any nested boxes, when picking padding, gap or rounded classes, when setting data-density, or when making a layout tighter or looser. For Create UI projects (components.json with the @createui registry, or @create-ui/* packages) and other React projects with a spacing scale. Includes a script for nested radius, arbitrary spacing values, density values and small controls.
version: 0.2.0
---

# Spacing, radius and density

## Rules

1. **Spacing comes from the scale.** No arbitrary values (`p-[13px]`, `rounded-[7px]`). In Create UI prefer the semantic spacing tokens (`p-component-md`, `gap-section-sm`, `py-layout-md`) for layout.
2. **Nested corners:** inner radius + gap = outer radius, no tolerance. The gap is the parent padding plus the child margin.
   - **Create UI:** use role classes, not Tailwind default radii: `rounded-control-{12,16,20,24,32,40,48,64}` (the number is the control height), `rounded-item` (menu and list rows), `rounded-surface-{sm,md,lg}` (tooltips and alerts, menus and cards, modals and drawers), `rounded-section`. For a nested corner give the parent `--shape-outer` and `--shape-inset` and the child `rounded-inner`: `<div className="rounded-(--shape-outer) p-(--shape-inset) [--shape-inset:4px] [--shape-outer:var(--radius-control-40)]"><div className="rounded-inner" /></div>`. Components derive the inner corner only when the padding is 12px or less; with more room the inner shape keeps its own role class.
   - **Other projects:** outer `rounded-xl` (12px) with `p-1` (4px) takes `rounded-lg` (8px) inside. When the gap is as large as the outer radius or larger, the corners are independent.
3. **Density** (Create UI): `data-density` takes `compact`, `default` or `comfortable`, on `<html>` or any box; the nearest one wins. It changes `layout-*`, `section-*`, `component-md|lg|xl` and `surface-*-inset`. It does not change control heights, padding inside controls, values of 8px or less, type sizes or radii.
4. **Control size is separate from density.** On a compact screen pick a smaller `size` yourself (`size="sm"` is 32px, the default `md` is 40px). Do not override heights with `h-*` on a control.
5. **Tight must stay tappable.** A clickable target is at least 24x24px (WCAG 2.5.8), in compact screens too.

## Workflow

Script paths assume the skill is installed in `.claude/skills/`.

1. From the project root: `node .claude/skills/spacing-radius-density/scripts/check-spacing.mjs` (add `--files <path...>` for changed files). Findings go to `.design-review/findings.jsonl`.
2. Exit `0` no error, `1` at least one error, `2` bad arguments, `3` nothing checked (report "not checked", never "passed").
3. Fix each finding and run again. `radius/nested-unverified` means the script could not decide: check that place by hand and say what you found.

## Rule ids

| Rule | Severity | Meaning |
|---|---|---|
| `spacing/arbitrary-value` | error | Bracket value on padding, margin, gap or radius |
| `radius/nested-mismatch` | error when the child is the only element, else warn | inner + gap is not the outer radius |
| `radius/nested-unverified` | info (manual) | Dynamic classes, uneven padding, side radius, breakpoint variants or unknown values |
| `density/invalid-value` | error | `data-density` literal outside the three values |
| `density/control-height` | warn | Create UI: `h-*` on `Button`, `Input`, `SelectTrigger` |
| `target/too-small` | warn | Button or link with `h-*` or `size-*` under 24px |

Details: `references/rules.md`.

## Manual checks (never report these as passed by the script)

- Spacing rhythm: space inside a group is smaller than space between groups.
- The semantic token matches the job (layout between page blocks, component inside a component).
- Radius at smaller breakpoints and under `data-shape` modes; the script compares desktop values of the default `rounded` mode. Role radii are reported as manual on an element that has, or sits under (same file), a `data-shape` other than `rounded`, and everywhere when `<html>` or `<body>` sets one. A component `shape` prop does not count.
- Control size on compact screens, and touch comfort on mobile.

Record a manual finding with `scripts/emit.mjs` (`--rule radius/nested-mismatch --file app/x.tsx --line 3 --evidence "..." --severity warn`).

## Exceptions

`design-allow: <rule> <third-party|brand-asset|data-viz|generated|legacy-migration>: <note>` on the same line or the line above.

## Limits

Reads text only: no project code is run, no network, writes only under `.design-review/`. Nesting is read from one file; a parent and child in different components are not seen. A clean run is not proof that the spacing is right.
