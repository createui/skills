// Every rule id a skill can emit must be in the shared registry, or governance-report
// rejects that skill's run as a schema error.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { RULES } from '../shared/lib/finding.mjs'
import { repoRoot, skillNames } from './sync.mjs'

// v0.3 ids with their ref. A skill that is not in this branch is still checked here.
const V03 = {
  'design-system-extract': [
    ['extract/repeated-raw-value', 'none'],
    ['extract/token-bypass', 'none'],
    ['extract/conflicting-token', 'none'],
  ],
  'design-critique': [
    ['design-critique/primary-competition', 'none'],
    ['design-critique/inverted-hierarchy', 'none'],
    ['design-critique/type-variety', 'none'],
    ['design-critique/gap-variety', 'none'],
    ['design-critique/focal-point', 'none'],
    ['design-critique/emphasis', 'none'],
    ['design-critique/grouping', 'none'],
    ['design-critique/alignment', 'none'],
  ],
  'figma-parity': [
    ['parity/spacing', 'none'],
    ['parity/radius', 'none'],
    ['parity/color', 'none'],
    ['parity/unbound-value', 'none'],
    ['parity/variant', 'none'],
    ['parity/code-connect', 'none'],
    ['parity/export', 'none'],
  ],
  'ui-sounds': [
    ['sounds/autoplay', 'wcag:1.4.2'],
    ['sounds/hover', 'none'],
    ['sounds/frequent', 'none'],
    ['sounds/loop', 'none'],
    ['sounds/user-setting', 'none'],
    ['sounds/volume', 'none'],
    ['sounds/visual-equivalent', 'wcag:1.3.3'],
  ],
}

test('v0.3 rule ids are registered with their skill and ref', () => {
  for (const [skill, ids] of Object.entries(V03)) {
    for (const [id, ref] of ids) assert.deepEqual(RULES[id], { skill, refs: { createui: ref, generic: ref, none: ref } }, id)
  }
})

// Reads the source text, so ids registered at run time in a skill copy cannot mask a gap.
test('every rule id written in a skill rules.mjs is registered', () => {
  for (const skill of skillNames()) {
    const file = path.join(repoRoot, 'skills', skill, 'scripts/rules.mjs')
    if (!fs.existsSync(file)) continue
    for (const [, id] of fs.readFileSync(file, 'utf8').matchAll(/'([a-z0-9-]+\/[a-z0-9-]+)'/g)) {
      assert.ok(Object.hasOwn(RULES, id), `${skill}: ${id} is not in shared/lib/finding.mjs RULES`)
    }
  }
})
