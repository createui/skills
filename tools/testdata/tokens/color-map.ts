export type ColorRename = {
  to: string
  figma: string
  merge?: { light: string; dark: string }
}

export const COLOR_RENAMES: Readonly<Record<string, ColorRename>> = {
  "stable-weak": { to: "neutral-weak", figma: "*/neutral" },
  placeholder: {
    to: "subtle",
    figma: "text/subtle",
    merge: {
      light: "var(--color-neutral-500)",
      dark: "var(--color-neutral-400)",
    },
  },
}

export const ON_PRIMARY = {
  name: "on-primary",
  value: "var(--color-primary-on, var(--color-white))",
  advice: "on-primary is deprecated: change the fill to bg-primary-solid and the text to text-white together",
} as const

export const COLOR_UTILITY_PREFIXES = ["bg", "text-shadow", "text", "border"] as const
