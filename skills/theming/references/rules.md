# Theming rules: scope and limits

## Where the Create UI facts come from

createui/ui, branch v2-beta: `apps/v4/registry/theme-scope.ts` (dark variant), `apps/v4/lib/createui-color-scheme.ts` (color-scheme), `apps/v4/styles/globals.css` (token blocks), `apps/v4/content/docs/(root)/colors.mdx` "Theme scope", `templates/monorepo-next/apps/web/components/providers.tsx` (provider).

## How the script reads a project

- Files: `.css`, `.tsx`, `.jsx`, `.ts`, `.js`. Config, test and story files are skipped; in Create UI projects the component source folder is skipped for code rules, CSS is always read.
- Light block: `:root`, `html`, `.light`, `[data-theme="light"]`, and `@theme` variables (as definitions). Dark block: `.dark`, `[data-theme="dark"]`, `[data-mode="dark"]`, or one of these roots inside `@media (prefers-color-scheme: dark)`.
- A class theme is assumed when there is a dark block, a theme provider with `attribute="class"` (or `data-theme`, `data-mode`), or `classList.add("dark")`.

## Known limits

- `theme/missing-token` skips values that are `var()` of another semantic token and palette definitions. A `:root` color that is meant to be constant is still reported; mark it with `design-allow`.
- `theme/dark-variant` needs `@import "tailwindcss"` in a project CSS file. A variant defined in a CSS file of an installed package is not seen. Tailwind v3 (`@config`) is not checked.
- `theme/dark-override` knows the tokens in `createui-tokens.json`; your own token names are not reported.
- `theme/js-color-branch` only reads a direct comparison followed by a string.
- Class names built at run time are not seen.
