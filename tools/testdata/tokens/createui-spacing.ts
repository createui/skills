type Responsive = readonly [mobile: number, tablet: number, desktop: number]
type Value = number | Responsive
const r = (m: number, t: number, d: number) => [m, t, d] as const

export const TOKENS: Record<string, { value: Value }> = {
  "component-md": { value: r(2, 3, 3) },
  "component-xs": { value: r(1, 1, 1) },
  "layout-none": { value: 0 },
}
