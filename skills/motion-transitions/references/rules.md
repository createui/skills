# Motion values and examples

## Create UI motion tokens

Source: `apps/v4/styles/globals.css` in createui/ui, branch v2-beta. Check that the project's stylesheet declares them before using them; a project on another version may not.

| Token | Value | With reduced motion |
|---|---|---|
| `--duration-instant` | 100ms | 0ms |
| `--duration-fast` | 150ms | 150ms |
| `--duration-base` | 200ms | 150ms |
| `--duration-slow` | 300ms | 150ms |
| `--duration-slower` | 450ms | 150ms |
| `--duration-ambient` | 1600ms (loops) | 0ms |

Easing: `--ease-standard`, `--ease-enter`, `--ease-exit`, `--ease-emphasized`.
Use a duration token in a class as `duration-(--duration-base)`.

The duration tokens shorten time for reduced motion. They do not remove movement by themselves, so keep `motion-reduce:` on moving elements. The script measures `duration-(--duration-*)` and `var(--duration-*)` with the values above.

Distance and scale tokens, from the same stylesheet (lines 707-725):

| Token | Value | With reduced motion |
|---|---|---|
| `--motion-scale-from` | 0.96 | 1 |
| `--motion-offset` | 8px | 0px |
| `--motion-press-scale` | 0.97 | 1 |

Use these for enter and press movement: the start scale, the slide distance and the pressed scale. With reduced motion they reset by themselves, and the script treats these as reduced-motion safe.

`--duration-slower` is above the 300ms limit of `motion/duration-range`; record an exception where a large surface needs it.

Components also use `tw-animate-css` (`animate-in`, `animate-out`) and the `accordion-down` / `accordion-up` keyframes.

## Examples

```tsx
// transition-all
<a className="transition-all duration-200">
// fixed
<a className="transition-[color,opacity] duration-200">

// layout-property
<aside className="transition-[width] duration-200">
// fixed
<aside className="transition-transform duration-200 motion-reduce:transition-none">

// ease-in-enter and exit-slower
<div className="animate-in fade-in ease-in duration-200 data-[state=closed]:duration-300">
// fixed
<div className="animate-in fade-in ease-out duration-200 data-[state=closed]:duration-150 motion-reduce:animate-none">
```
