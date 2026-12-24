// Registers this skill's rule ids next to the shared ones. Import before any finding is validated.
import { RULES } from './_lib/finding.mjs'

export const STATE_RULES = ['state/missing-empty', 'state/missing-loading', 'state/missing-error', 'state/button-spinner', 'state/matrix-incomplete']
for (const id of STATE_RULES) RULES[id] = { skill: 'states-and-edge-cases', refs: { createui: 'cui:states', generic: 'none', none: 'none' } }

export const STATES = ['empty', 'loading', 'error', 'disabled', 'long-text', 'large-data', 'partial-data']
