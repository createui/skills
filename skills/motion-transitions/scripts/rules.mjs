// Rule ids of this skill, registered at run time on top of the shared registry.
// Token names source: createui/ui apps/v4/styles/globals.css (branch v2-beta).
import { RULES } from './_lib/finding.mjs'

export const SKILL = 'motion-transitions'

export const MOTION_RULES = ['motion/transition-all', 'motion/layout-property', 'motion/reduced-motion', 'motion/duration-range', 'motion/exit-slower', 'motion/ease-in-enter', 'motion/infinite']
const REFS = { 'motion/reduced-motion': 'wcag:2.3.3', 'motion/infinite': 'wcag:2.2.2' }
for (const id of MOTION_RULES) {
  const ref = REFS[id] ?? 'none'
  RULES[id] ??= { skill: SKILL, refs: { createui: ref, generic: ref, none: 'none' } }
}
