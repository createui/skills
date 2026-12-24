// Rule ids of this skill. The ids are registered at run time on top of the shared registry.
import { RULES } from './_lib/finding.mjs'

export const SKILL = 'ux-writing'

export const WRITING_RULES = ['writing/link-text', 'writing/vague-button', 'writing/vague-confirm', 'writing/error-next-step', 'writing/empty-state', 'writing/exclamation', 'writing/all-caps', 'writing/filler']
const REFS = { 'writing/link-text': 'wcag:2.4.4', 'writing/vague-button': 'wcag:2.4.6', 'writing/error-next-step': 'wcag:3.3.3' }
for (const id of WRITING_RULES) {
  const ref = REFS[id] ?? 'none'
  RULES[id] ??= { skill: SKILL, refs: { createui: ref, generic: ref, none: 'none' } }
}
