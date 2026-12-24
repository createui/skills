// Rule ids of this skill, registered at run time on top of the shared registry.
import { RULES } from './_lib/finding.mjs'

export const SKILL = 'performance'

// Checked by the script.
export const PERF_RULES = ['performance/media-dimensions', 'performance/font-display', 'performance/font-preload', 'performance/layout-animation', 'performance/icon-import', 'performance/client-boundary']
// Judged or measured by the agent; the script never passes them.
export const MANUAL_RULES = ['performance/layout-shift', 'performance/largest-paint', 'performance/bundle-weight']

for (const id of [...PERF_RULES, ...MANUAL_RULES]) RULES[id] ??= { skill: SKILL, refs: { createui: 'none', generic: 'none', none: 'none' } }
