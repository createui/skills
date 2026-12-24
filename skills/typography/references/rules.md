# Type scale and examples

Source: `apps/v4/lib/createui-typography.ts` in createui/ui, tag v2.0.0-beta.7, commit 339547e62.

| Family | Classes |
|---|---|
| display | `text-display-{xl,lg}` |
| heading | `text-heading-h1` to `text-heading-h6` |
| body | `text-body-{xl,lg,md,sm,xs,2xs}` |
| paragraph | `text-paragraph-{xl,lg,md,sm,xs}` |
| ui control | `text-ui-control-{xl,lg,md,sm}`; `xs` is deprecated, use `text-body-2xs` |
| ui overline | `text-ui-overline-{md,sm,xs}` |
| ui caption | `text-ui-caption-{md,xs}` are deprecated, use `text-body-sm` and `text-body-2xs` |
| numeric | `text-numeric-{xl,lg,md,sm,xs}` |
| code | `text-code-{lg,md,sm,xs}` |

Deprecated aliases are reported by the token-discipline skill, not by this one.

## Examples

```tsx
// raw-size
<h2 className="text-[32px] leading-[1.2]">Plans</h2>
// fixed
<h2 className="text-heading-h3 text-strongest">Plans</h2>

// tabular-nums
<td>{total.toFixed(2)}</td>
// fixed
<td className="tabular-nums">{total.toFixed(2)}</td>

// truncation
<p className="truncate">{project.name}</p>
// fixed (mouse users); add a focusable way too when the text matters
<p className="truncate" title={project.name}>{project.name}</p>
```
