# Rule details

## radius/nested-mismatch

```
<div className="rounded-xl p-1"><div className="rounded-lg" /></div>   ok: 8 + 4 = 12
<div className="rounded-xl p-2"><div className="rounded-lg" /></div>   wrong: 8 + 8 = 16, use rounded-sm (4px)
```

Only a direct parent and child in the same file are compared. Skipped: `rounded-full` on either side, a child without a radius, a parent without radius or padding, and a gap at least as large as the outer radius. In Create UI also skipped: a `rounded-inner` child and a gap above 12px. Border width is not added to the gap.

Values are desktop values: `rounded-none` 0, `xs` 2, `sm` 4, `rounded` 4, `md` 6, `lg` 8, `xl` 12, `2xl` 16, `3xl` 24, `4xl` 32; in Create UI `5xl` 48, the role classes (`rounded-control-{12..64}` 2, 4, 4, 6, 8, 12, 16, 16; `rounded-item` 8; `rounded-surface-sm|md|lg` 12, 16, 24; `rounded-section` 32, and the indicator, checkbox, track, slider, inset and prompt input roles), `rounded-component-*` and spacing tokens come from the Create UI token snapshot. A generic project that redefines `--radius*` gets `radius/nested-unverified` for named radii.

## Density

Source: the Create UI density guide (`/docs/density`). Modals, menus and popovers take the density of the element that opens them.

## target/too-small

WCAG 2.2 success criterion 2.5.8 (minimum target size 24x24px). Spacing around a small target can satisfy the criterion; record that as an exception with a note.
