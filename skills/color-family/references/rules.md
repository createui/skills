# Color family rules

## color/unknown-token

A color utility (`bg-`, `text-`, `border-` and the other color prefixes) whose name looks like a color role but is not a Create UI semantic token, a palette step or a `--color-*` name from the project CSS. Such a class produces no style. Common sources are names from other libraries.

| Instead of | Use |
|---|---|
| `text-muted-foreground` | `text-subtle` |
| `bg-background`, `bg-card` | `bg-static` |
| `bg-danger-base`, `bg-destructive` | `bg-error-base` |
| `border-border` | `border-light` |

## color/surface-as-text

Bare steps and weak tints are made for surfaces and stay under 3:1 on the page. As a text color they are close to invisible. Use `text-strongest`, `text-body` or `text-subtle`.

## color/contrast

WCAG 2.2 success criterion 1.4.3. Normal text needs 4.5:1; large text and graphical objects (1.4.11) need 3:1. The script composites alpha over the `static` page color and measures light and dark. Disabled, placeholder and pseudo-element states and translucent `on-*` fills are skipped. Typical fix: on a tinted surface (`bg-*-weakest`, `bg-*-weak`) use `text-*-strong` or `text-*-strongest`.
