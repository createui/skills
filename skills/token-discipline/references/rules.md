# token-discipline rules

Rule ids are stable once published. A removed rule becomes `deprecated`; its id is never reused.

## token/raw-color

| Signal | Severity | Suggestion |
|---|---|---|
| `bg-[#123456]`, `text-[rgb(...)]`, also `hsl oklch oklab lab lch hwb`, with variants (`dark:`, `md:`) | error | `bg-<token>` only when the hex equals the light value of exactly one semantic token (and the project CSS does not remap that token's `primary`/`neutral` theme alias); not for `dark:` variants or `/opacity` |
| Palette step `bg-blue-500`, `text-neutral-100`, `bg-white-alpha-8` | error | none |
| `bg-white`, `text-black` | warn | none |
| Quoted color function (`"rgb(1 2 3)"`) | error | none |
| Quoted hex (`"#FF8C8A"`) | error | none; counted only when the value after a color-like key (`color`, `fill`, `stroke`, `background`, `border`, `outline`, `shadow`, `gradient`, `tint`, `accent`, `caret`, also `'background-color'`), when the whole literal is a 6 or 8 digit hex (`'#ff0000'`), or as a `var(--x, #fff)` fallback (a real color, reported on purpose). Not counted: text like `"Order #1234"`, a bare 3/4 digit literal without a color key (`'#feed'`, ambiguous with an anchor), `href`, `id`, `to`, `htmlFor`, `querySelector`, `querySelectorAll`, `getElementById`, `closest`, `matches`, `url(#...)` |

Alpha steps (decision, SKV01-B2): `<family>-alpha-N` (`white-alpha-8`, `gray-alpha-16`, `primary-alpha-8`, `neutral-alpha-8`) are palette steps (hex with alpha in the product's `globals.css` palette blocks, or theme aliases of them), so they are `error` like `bg-neutral-100`. The semantic alpha tokens are `on-base-alpha-*` and `on-strong-alpha-*`; those are never reported.

## token/raw-size

`p|px|py|pt|pr|pb|pl|ps|pe|m*|gap|gap-x|gap-y|space-x|space-y` with `[Npx]`, `rounded(-side)-[Npx]`, `text-[Npx]`, and `'13px'` strings, judged by the key right before the value, on any line: `padding*`, `margin*`, `gap`, `rowGap`, `columnGap`, `fontSize`, `lineHeight`, `border*Radius`, and their kebab-case forms (`'padding-left'`, `'font-size'`, `'border-top-left-radius'`) (`0px` is fine). A value picked by a conditional (`padding: ok ? '13px' : '8px'`) is not scanned. `width`, `height`, `size` and any other key are not scanned, nor are `w-` and `h-` classes.

Suggestions: even px on the 4px grid becomes the Tailwind step (`p-[16px]` -> `p-4`, `-mt-[8px]` -> `-mt-2`), `0px` -> `-0`, `rounded-[0px]` -> `rounded-none`, `rounded-[9999px]` -> the full radius token. Off-scale (`13px`) and font sizes: no suggestion.

## token/deprecated-alias (createui only, warn)

Old color aliases as utilities and `var(--color-old)`, and `text-ui-*` type aliases. `expected` is the replacement; when the CLI says the look changes it says so (`look changes: ...`). `on-primary` has no direct replacement: the advice text is given.

## Scan scope

Comments are not scanned (decision, SKV01-B3): `//` and `/* */` ranges, including `{/* ... */}`, are blanked before matching and positions do not move. A `//` or `/*` inside a string, a template literal, a multi-line JSX attribute or a regex literal is not a comment. A `/` starts a regex literal when the last non-space character before it is not a word character, `)` or `]` (keywords such as `return` count as operators), it is not `</` or `/>`, and a closing `/` follows on the same line; otherwise it is a division. Known limit: JSX text such as `<p>Use // here</p>` reads `//` as a comment and the rest of that line is not scanned (a URL like `https://x` is fine). Exception markers are read separately.

`.tsx .jsx .ts .js`; skipped: config, test, spec, stories files, the createui ui folder, generated and minified files. Multi-line template literals and JSX strings are read as one value (up to 40 lines; an unclosed template falls back to line by line).

## Generic adapter

Token source = `DESIGN.md`, a CSS file with `@theme`, or a CSS file whose `:root` block defines `--custom-properties` (`system.json` `token_source`). None found: raw-color and raw-size are `warn` (exit 0). Found: `error`. No suggestions are given (no token list to compare to).
