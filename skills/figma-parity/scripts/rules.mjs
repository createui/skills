// Rule ids of this skill, registered at run time on top of the shared registry.
import { RULES } from './_lib/finding.mjs'

export const SKILL = 'figma-parity'

export const PARITY_RULES = ['parity/spacing', 'parity/radius', 'parity/color', 'parity/unbound-value', 'parity/variant', 'parity/code-connect', 'parity/export']
for (const id of PARITY_RULES) RULES[id] ??= { skill: SKILL, refs: { createui: 'none', generic: 'none', none: 'none' } }
