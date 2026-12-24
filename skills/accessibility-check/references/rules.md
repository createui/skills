# Accessibility rules

## a11y/img-alt (1.1.1)
Give informative images a short description and decorative images `alt=""`.

## a11y/control-name (4.1.2)
An icon-only button or link needs a name: `aria-label="Delete invoice"` or `sr-only` text. In Create UI, `iconOnly` does not add a name by itself. An icon child does not count.

## a11y/field-label (1.3.1, 4.1.2)
Use `Field` with `FieldLabel`, a `<label htmlFor>` with a matching `id`, or `aria-label`. A placeholder disappears on typing and is not a label. The script accepts a field inside `Field`, `FormItem`, `FormControl`, `Label` or `<label>`; check that a label text is really there.

## a11y/click-non-interactive (2.1.1)
Prefer `<button>` or `Button`. If a container must be clickable, add `role`, `tabIndex={0}` and a key handler for Enter and Space, or put a real button or link inside it.

## a11y/positive-tabindex (2.4.3)
A positive value jumps the natural order. Use `0` or `-1`.

## a11y/outline-removed (2.4.7)
`outline-none` needs a replacement in the same class string, such as `focus-visible:outline-2` or, outside Create UI, `focus-visible:ring-2`. A replacement placed elsewhere (a parent, a CSS file) is a justified exception.

## a11y/focus-ring (Create UI projects only)
Create UI focus is an `outline`, never a `ring`. Use `outline-2 outline-transparent focus-visible:outline-primary-base` (`outline-strong` or `outline-strongest` for a neutral element). In other projects a ring is a valid focus style and the rule does not run.
