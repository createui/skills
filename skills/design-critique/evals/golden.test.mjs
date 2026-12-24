// Golden tests for the LLM-free design-critique check: each fixture is copied to a temp dir, the script runs there
// (network trapped), findings must equal expected.jsonl byte for byte.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { validateFinding, validateRun } from '../scripts/_lib/finding.mjs'

// Only the folders this file created; removed even when a test fails.
const created = []
const mkTmp = (prefix) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  created.push(dir)
  return dir
}
after(() => created.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })))

const here = path.dirname(fileURLToPath(import.meta.url))
const skillDir = path.resolve(here, '..')
const script = path.join(skillDir, 'scripts', 'check-design-critique.mjs')
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const fixturesDir = path.join(here, 'fixtures')
const fixtures = fs.readdirSync(fixturesDir).sort()

const copyFixture = (name) => {
  const dir = mkTmp(`dc-${name}-`)
  fs.cpSync(path.join(fixturesDir, name), dir, { recursive: true })
  return dir
}
const run = (root, extra = []) => spawnSync(process.execPath, ['--import', trap, script, '--root', root, '--run', 'r-golden', ...extra], { encoding: 'utf8' })
const readJsonl = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [])
const findings = (root) => readJsonl(path.join(root, '.design-review', 'findings.jsonl')).map((l) => JSON.parse(l))


// Registers this skill's rule ids so the validators know them.
test('rule ids are registered', async () => {
  await import('../scripts/rules.mjs')
})

test('every fixture has expected output', () => {
  for (const f of ['createui-good', 'createui-bad-emphasis', 'createui-bad-scale', 'createui-token-gaps', 'createui-gap-tiers', 'createui-label-question', 'createui-views', 'generic-bad', 'none-empty']) assert.ok(fixtures.includes(f), f)
})

for (const name of fixtures) {
  test(`golden: ${name}`, async () => {
    await import('../scripts/rules.mjs')
    const root = copyFixture(name)
    const r = run(root)
    const want = JSON.parse(fs.readFileSync(path.join(fixturesDir, name, 'expected-run.json'), 'utf8'))
    assert.equal(r.status, want.exit, r.stderr)
    assert.deepEqual(readJsonl(path.join(root, '.design-review', 'findings.jsonl')), readJsonl(path.join(fixturesDir, name, 'expected.jsonl')))
    for (const f of findings(root)) assert.deepEqual(validateFinding(f), [])
    for (const h of readJsonl(path.join(root, '.design-review', 'runs.jsonl'))) assert.deepEqual(validateRun(JSON.parse(h)), [])
  })
}

test('the good project has no finding and the broken ones cover every rule', () => {
  const rules = new Set()
  for (const name of fixtures) {
    const root = copyFixture(name)
    run(root)
    const found = findings(root)
    if (name === 'createui-good') assert.equal(found.length, 0)
    for (const f of found) rules.add(f.rule)
  }
  for (const id of ['primary-competition', 'inverted-hierarchy', 'type-variety', 'gap-variety']) assert.ok(rules.has(`design-critique/${id}`), id)
})

test('a --files path outside the project is refused', () => {
  const root = copyFixture('createui-good')
  assert.equal(run(root, ['--files', '../x.tsx']).status, 2)
})

test('emit records a judgment with this skill rule id', () => {
  const root = copyFixture('createui-good')
  run(root)
  const emit = path.join(skillDir, 'scripts', 'emit.mjs')
  const r = spawnSync(process.execPath, ['--import', trap, emit, '--root', root, '--rule', 'design-critique/grouping', '--file', 'app/page.tsx', '--line', '5', '--evidence', 'x', '--severity', 'warn'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(findings(root).at(-1).source, 'model')
})
