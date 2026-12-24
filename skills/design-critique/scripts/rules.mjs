// Rule ids and size data of this skill. The ids are registered at run time on top of the shared registry.
// Size source: references/createui-tokens.json (font_size), base breakpoint.
// Button default source: createui/ui apps/v4/registry/ui/button.tsx (variant "primary", appearance "solid").
import fs from 'node:fs'
import { RULES } from './_lib/finding.mjs'
import { TAILWIND_TEXT_SIZES } from './_lib/tailwind-defaults.mjs'

export const SKILL = 'design-critique'

export const SCRIPT_RULES = ['design-critique/primary-competition', 'design-critique/inverted-hierarchy', 'design-critique/type-variety', 'design-critique/gap-variety']
export const MANUAL_RULES = ['design-critique/focal-point', 'design-critique/emphasis', 'design-critique/grouping', 'design-critique/alignment']
for (const id of [...SCRIPT_RULES, ...MANUAL_RULES]) RULES[id] ??= { skill: SKILL, refs: { createui: 'none', generic: 'none', none: 'none' } }

// Starting values, not measured: the largest count one file may use before the script reports it.
export const LIMITS = { sizes: 5, weights: 3, gaps: 4 }

const tokens = JSON.parse(fs.readFileSync(new URL('../references/createui-tokens.json', import.meta.url), 'utf8'))
export const CREATEUI_SIZES = new Map(Object.entries(tokens.font_size).map(([name, px]) => [name, px[0]]))
export const TAILWIND_SIZES = new Map(Object.entries(TAILWIND_TEXT_SIZES))
