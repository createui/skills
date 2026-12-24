# Data used by the script

- Primary button in Create UI: `Button` defaults are `variant="primary"` and `appearance="solid"` (createui/ui `apps/v4/registry/ui/button.tsx`, tag v2.0.0-beta.7, commit 339547e62).
- Text sizes: Create UI type tokens at the base breakpoint (`apps/v4/lib/createui-typography.ts`, same commit) and Tailwind `text-xs` to `text-9xl`. Two classes with the same px count once. Generic projects count Tailwind classes only.
- Font weights: `font-thin` to `font-black`. The weight carried by a type token is not counted.
- Gap steps: `gap-*`, `gap-x-*`, `gap-y-*`, `space-x-*`, `space-y-*` with a number, or (Create UI only) a `component-*`, `section-*` or `layout-*` token. Each is counted in px (a number is 4px per step, a token is its large screen value in `createui-tokens.json`), so two classes with the same px count once. Each token tier is counted on its own and the limit applies inside each; in Create UI, raw numbers count in the component tier. `gap-px` (a 1px divider) is not a step. Padding and margin are not counted.
- Limits (5 sizes, 3 weights, 4 gap steps per group): starting values, not measured.
