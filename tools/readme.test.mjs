// The README has one section per skill: a skill added to skills/ cannot be left out of it.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { repoRoot, skillNames } from './sync.mjs'

test('README "Skills in this release" headings match the skills/ folders', () => {
  const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8')
  const section = readme.split(/^## Skills in this release$/m)[1]?.split(/^## /m)[0]
  assert.ok(section, 'README has no "Skills in this release" section')
  const headings = [...section.matchAll(/^### (.+?)\s*$/gm)].map((m) => m[1])
  assert.deepEqual(headings, skillNames())
})
