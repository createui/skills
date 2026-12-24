// Golden tests: run the real check script on each fixture and compare the findings byte for byte.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import '../scripts/rules.mjs'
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
const skillDir = path.join(here, '..')
const script = path.join(skillDir, 'scripts', 'check-spacing.mjs')
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const fixturesDir = path.join(here, 'fixtures')
const fixtures = fs.readdirSync(fixturesDir).sort()

const copyFixture = (name) => {
  const dir = mkTmp(`srd-${name}-`)
  fs.cpSync(path.join(fixturesDir, name), dir, { recursive: true })
  return dir
}
const run = (root, extra = []) => spawnSync(process.execPath, ['--import', trap, script, '--root', root, '--run', 'r-golden', ...extra], { encoding: 'utf8' })
const readJsonl = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [])
const findings = (root) => readJsonl(path.join(root, '.design-review', 'findings.jsonl')).map((l) => JSON.parse(l))
const page = (body) => {
  const root = copyFixture('createui-good')
  fs.writeFileSync(path.join(root, 'app', 'page.tsx'), `export default () => (\n${body}\n)\n`)
  run(root)
  return findings(root).map((f) => f.rule)
}

for (const name of fixtures) {
  test(`golden: ${name}`, () => {
    const root = copyFixture(name)
    const r = run(root)
    const expectedRun = JSON.parse(fs.readFileSync(path.join(fixturesDir, name, 'expected-run.json'), 'utf8'))
    assert.equal(r.status, expectedRun.exit, `exit code (stderr: ${r.stderr})`)
    const got = readJsonl(path.join(root, '.design-review', 'findings.jsonl'))
    assert.deepEqual(got, readJsonl(path.join(fixturesDir, name, 'expected.jsonl')))
    for (const line of got) assert.deepEqual(validateFinding(JSON.parse(line)), [])
    const header = JSON.parse(readJsonl(path.join(root, '.design-review', 'runs.jsonl')).at(-1))
    assert.deepEqual(validateRun(header), [])
    for (const k of Object.keys(expectedRun)) assert.deepEqual(header[k], expectedRun[k], `run header ${k}`)
  })
}

test('nested radius has no tolerance and uses token values', () => {
  const nest = (outer, inner) => page(`<div className="${outer}"><div className="${inner}" /></div>`)
  assert.deepEqual(nest('rounded-xl p-1', 'rounded-lg'), [])
  assert.deepEqual(nest('rounded-xl p-1', 'rounded-md'), ['radius/nested-mismatch'])
  assert.deepEqual(nest('rounded-[13px] p-1', 'rounded-lg').filter((r) => r.startsWith('radius')), ['radius/nested-mismatch'])
  assert.deepEqual(nest('rounded-component-xl p-component-xs', 'rounded-component-lg'), [])
  assert.deepEqual(nest('rounded-xl p-0.5', 'rounded-lg m-0.5'), [])
  assert.deepEqual(nest('rounded-xl md:p-1', 'rounded-lg'), ['radius/nested-unverified'])
  assert.deepEqual(nest('rounded-xl p-1', 'rounded-full'), [])
  assert.deepEqual(nest('rounded-xl p-4', 'rounded-lg'), [])
})

test('a closed sibling is not the parent of the next element', () => {
  assert.deepEqual(page('<main><div className="rounded-xl p-1"></div><div className="rounded-sm" /></main>'), [])
})

test('the density values and the 24px boundary', () => {
  for (const d of ['compact', 'default', 'comfortable']) assert.deepEqual(page(`<div data-density="${d}" />`), [])
  assert.deepEqual(page('<button className="size-6" />'), [])
  assert.deepEqual(page('<button className="size-5" />'), ['target/too-small'])
})

test('--files limits the scan; a missing path and bad arguments exit 2; emit records a manual finding', () => {
  const root = copyFixture('createui-bad-radius')
  assert.equal(run(root, ['--files', 'app/page.tsx']).status, 1)
  assert.equal(run(root, ['--files', 'app/missing.tsx']).status, 2)
  assert.equal(run(root, ['--adapter', 'nope']).status, 2)
  const emit = spawnSync(process.execPath, [path.join(skillDir, 'scripts', 'emit.mjs'), '--root', root, '--rule', 'radius/nested-mismatch', '--file', 'app/page.tsx', '--line', '3', '--evidence', 'checked by hand', '--severity', 'warn'], { encoding: 'utf8' })
  assert.equal(emit.status, 0, emit.stderr)
})

test('SKILL.md frontmatter has name, description, version', () => {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8'))?.[1] ?? ''
  assert.match(fm, /^name: spacing-radius-density$/m)
  assert.match(fm, /^description: .+/m)
  assert.match(fm, /^version: \d+\.\d+\.\d+$/m)
})

test('the model-eval file points to existing fixtures and scripts', () => {
  const evals = JSON.parse(fs.readFileSync(path.join(here, 'evals.json'), 'utf8'))
  assert.equal(evals.skill_name, 'spacing-radius-density')
  for (const e of evals.evals) {
    for (const f of e.files) assert.ok(fs.existsSync(path.join(here, f)), `missing ${f}`)
    for (const c of e.checks) assert.ok(fs.existsSync(path.join(skillDir, 'scripts', `${c.script}.mjs`)), `unknown script ${c.script}`)
  }
})

test('role radius is manual when the project uses another shape mode', () => {
  assert.deepEqual(page('<div data-shape="pill" className="rounded-surface-md p-1"><div className="rounded-surface-md" /></div>'), ['radius/nested-unverified'])
})

test('a data-shape on the root layout reaches other files', () => {
  const root = copyFixture('createui-role-radius')
  fs.writeFileSync(path.join(root, 'app', 'layout.tsx'), 'export default ({ children }) => <html data-shape="pill"><body>{children}</body></html>\n')
  run(root)
  // Lines 5 and 11 are role radii (manual); line 14 is rounded-5xl, which no mode changes.
  assert.deepEqual(findings(root).map((f) => [f.line, f.rule]), [[5, 'radius/nested-unverified'], [11, 'radius/nested-unverified'], [14, 'radius/nested-mismatch']])
})
