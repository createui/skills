type Responsive = readonly [mobile: number, tablet: number, desktop: number]
type Value = number | Responsive
type LineHeight = number | string | Responsive
const r = (m: number, t: number, d: number) => [m, t, d] as const

interface TokenDefinition {
  fontSize: Value
  lineHeight: LineHeight
  letterSpacing: Value
  alias?: string
  deprecated?: string
}

export const TOKENS: Record<string, TokenDefinition> = {
  "body-sm": { fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  "body-2xs": { fontSize: 11, lineHeight: 16, letterSpacing: 0 },
  "heading-h3": { fontSize: r(32, 34, 36), lineHeight: "130%", letterSpacing: 0 },
  "ui-control-xs": {
    fontSize: 11,
    lineHeight: 12,
    letterSpacing: -0.1,
    deprecated: "Use text-body-2xs (Figma Body/2xs 11/16). Removed in 3.0.",
  },
  "ui-caption-xs": {
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0,
    alias: "body-2xs",
    deprecated: "Use text-body-2xs. Removed in 3.0.",
  },
}
