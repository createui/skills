// Rule ids of this skill, registered at run time on top of the shared registry.
// Theme mechanism source: createui/ui (branch v2-beta) apps/v4/registry/theme-scope.ts, lib/createui-color-scheme.ts,
// styles/globals.css and content/docs/(root)/colors.mdx "Theme scope".
import { RULES } from './_lib/finding.mjs'

export const SKILL = 'theming'
export const SCRIPT_RULES = ['theme/dark-variant', 'theme/scope-variant', 'theme/missing-token', 'theme/dark-override', 'theme/media-conflict', 'theme/color-scheme', 'theme/css-raw-color', 'theme/hydration', 'theme/js-color-branch']
export const MANUAL_RULES = ['theme/first-paint', 'theme/both-themes']
export const CREATEUI_ONLY = ['theme/scope-variant', 'theme/dark-override']
for (const id of [...SCRIPT_RULES, ...MANUAL_RULES]) RULES[id] ??= { skill: SKILL, refs: { createui: 'none', generic: 'none', none: 'none' } }

// Same value as DARK_VARIANT_RULE in createui/ui apps/v4/registry/theme-scope.ts.
export const DARK_VARIANT = '@custom-variant dark (&:is(.dark, .dark *):not(:where(.dark .light, .dark .light *):not(:where(.dark .light .dark, .dark .light .dark *):not(:where(.dark .light .dark .light, .dark .light .dark .light *)))));'
