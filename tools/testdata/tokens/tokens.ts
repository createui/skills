import {
  COLOR_RENAMES,
  ON_PRIMARY,
} from "../../../packages/createui/src/migrations/color-map"

export interface SemanticToken {
  light: string
  dark: string
}

const zinc: Record<string, string> = {
  "100": "#F4F4F5",
  "400": "#A1A1AA",
  "500": "#71717A",
  "900": "#18181B",
  "alpha-8": "#71717A14",
}
const indigo: Record<string, string> = {
  "500": "#6366F1",
  "600": "#4F46E5",
}
const red: Record<string, string> = {
  "500": "#EF4444",
  "600": "#DC2626",
}
const black: Record<string, string> = { "alpha-8": "#00000014" }
const white: Record<string, string> = { "alpha-8": "#FFFFFF14" }

export const primitiveScales: Record<string, Record<string, string>> = {
  zinc,
  indigo,
  red,
  black,
  white,
}

export const semanticTokens: Record<string, SemanticToken> = {
  static: { light: "var(--color-white)", dark: "var(--color-black)" },
  "neutral-weak": { light: "var(--color-neutral-100)", dark: "var(--color-neutral-900)" },
  subtle: { light: "var(--color-neutral-500)", dark: "var(--color-neutral-400)" },
  "primary-solid": { light: "var(--color-primary-600)", dark: "var(--color-primary-500)" },
  danger: { light: "var(--color-red-600)", dark: "var(--color-red-500)" },
  "danger-copy": { light: "var(--color-red-600)", dark: "var(--color-red-500)" },
}

export const deprecatedColorAliases: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(COLOR_RENAMES).map(([old, rename]) => [
      old,
      `var(--color-${rename.to})`,
    ])
  ),
  [ON_PRIMARY.name]: ON_PRIMARY.value,
}
