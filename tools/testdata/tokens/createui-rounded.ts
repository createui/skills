type Responsive = readonly [mobile: number, tablet: number, desktop: number]
type Value = number | Responsive
const r = (m: number, t: number, d: number) => [m, t, d] as const

export const TOKENS: Record<string, { value: Value }> = {
  "component-none": { value: 0 },
  "component-xl": { value: r(8, 8, 12) },
  "component-full": { value: r(9999, 9999, 9999) },
}
