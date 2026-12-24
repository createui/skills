# Adapter: generic

For projects that do not use Create UI. Same headings and order as `createui.md`.

## 1. Detection
Any other project that looks like a front-end app: `package.json` with a `react` dependency, or a `DESIGN.md`. With neither signal the adapter is `none`: the script writes a `skipped` run header and exits 3, so reports say "not checked" and never "passed".

## 2. Token source
Order of use: `DESIGN.md` token section, Tailwind v4 `@theme`, `:root` CSS variables, `tailwind.config.*` read as static text (never executed). `token-discipline` only checks that a source exists (`system.json` `token_source{found,files}`) and never executes it; it does not parse token values, so `system.json.tokens` stays `{}`.

## 3. Component list
Names of files and folders in the first existing directory of `components/ui`, `src/components/ui`, `components`, `src/components`. No tier, no catalog, no API knowledge.

## 4. Rule source
One rule, `component/hand-rolled`, with `ref: none`, severity `warn`. A raw element is reported only when the project already has its own component for that pattern (for example `components/ui/tabs.tsx` exists and the code writes `role="tablist"` by hand). No own component means no finding: the skill never tells a project to adopt a library.

`token-discipline` adds `token/raw-color` and `token/raw-size` (`ref: none`): `warn` while no token source exists, `error` once one does. `token/deprecated-alias` is not checked.

`component/not-installed` and `component/unknown-prop-value` are not checked (no alias resolution, no API source). Model judgment may still record them with `source: "model"` through `scripts/emit.mjs`.

## 5. DESIGN.md compatibility
Primary source when present. If it is missing, suggest a design-system extraction step before judging component choices by eye.

## 6. Network-requiring part (model side only)
None.

## 7. Limits
No tier, no Figma link, no exact component API. Findings are suggestions to reuse existing project components, not API errors.
