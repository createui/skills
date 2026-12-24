// Registers this skill's rule ids in the shared registry (shared/lib/finding.mjs has no entry for them yet).
import { RULES } from './_lib/finding.mjs'

export const SKILL = 'spacing-radius-density'
export const RULE_IDS = ['spacing/arbitrary-value', 'radius/nested-mismatch', 'radius/nested-unverified', 'density/invalid-value', 'density/control-height', 'target/too-small']

const none = { createui: 'none', generic: 'none', none: 'none' }
const wcag = { createui: 'wcag:2.5.8', generic: 'wcag:2.5.8', none: 'wcag:2.5.8' }
for (const id of RULE_IDS) RULES[id] ??= { skill: SKILL, refs: id === 'target/too-small' ? wcag : none }
