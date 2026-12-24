// Layer 1 of ADR Karar 4: golden tests for the LLM-free script. Each fixture is copied to a temp dir,
// the script runs there, and findings must equal expected.jsonl byte for byte (run id fixed with --run).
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
const script = path.join(skillDir, 'scripts', 'check-components.mjs')
const emit = path.join(skillDir, 'scripts', 'emit.mjs')
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const fixturesDir = path.join(here, 'fixtures')
const fixtures = fs.readdirSync(fixturesDir).sort()

function copyFixture(name) {
  const dir = mkTmp(`cu-${name}-`)
  fs.cpSync(path.join(fixturesDir, name), dir, { recursive: true })
  return dir
}

function run(root, extra = []) {
  return spawnSync(process.execPath, ['--import', trap, script, '--root', root, '--run', 'r-golden', ...extra], { encoding: 'utf8' })
}

const readJsonl = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [])

function listTree(root) {
  const out = []
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else out.push(path.relative(root, p) + ':' + fs.readFileSync(p, 'utf8').length)
    }
  }
  walk(root)
  return out
}

test('there are at least 5 fixtures with expected output', () => {
  assert.ok(fixtures.length >= 5)
  for (const f of fixtures) {
    assert.ok(fs.existsSync(path.join(fixturesDir, f, 'expected.jsonl')), `${f}: expected.jsonl missing`)
    assert.ok(fs.existsSync(path.join(fixturesDir, f, 'expected-run.json')), `${f}: expected-run.json missing`)
  }
})

for (const name of fixtures) {
  test(`golden: ${name}`, () => {
    const root = copyFixture(name)
    const r = run(root)
    const expectedRun = JSON.parse(fs.readFileSync(path.join(fixturesDir, name, 'expected-run.json'), 'utf8'))
    assert.equal(r.status, expectedRun.exit, `exit code (stderr: ${r.stderr})`)
    const got = readJsonl(path.join(root, '.design-review', 'findings.jsonl'))
    const want = readJsonl(path.join(fixturesDir, name, 'expected.jsonl'))
    assert.deepEqual(got, want)
    for (const line of got) assert.deepEqual(validateFinding(JSON.parse(line)), [])
    const header = JSON.parse(readJsonl(path.join(root, '.design-review', 'runs.jsonl')).at(-1))
    assert.deepEqual(validateRun(header), [])
    for (const k of Object.keys(expectedRun)) assert.deepEqual(header[k], expectedRun[k], `run header ${k}`)
  })
}

test('same input gives the same output', () => {
  const a = copyFixture('createui-hand-rolled-bad')
  const b = copyFixture('createui-hand-rolled-bad')
  run(a)
  run(b)
  assert.equal(fs.readFileSync(path.join(a, '.design-review', 'findings.jsonl'), 'utf8'), fs.readFileSync(path.join(b, '.design-review', 'findings.jsonl'), 'utf8'))
})

test('writes only under .design-review and leaves project files untouched', () => {
  const root = copyFixture('createui-exception')
  const before = listTree(root)
  run(root)
  const after = listTree(root).filter((p) => !p.startsWith('.design-review'))
  assert.deepEqual(after, before)
  assert.deepEqual(fs.readdirSync(path.join(root, '.design-review')).sort(), ['findings.jsonl', 'runs.jsonl', 'system.json'])
})

test('--files limits the scan', () => {
  const root = copyFixture('createui-hand-rolled-bad')
  const r = run(root, ['--files', 'app/page.tsx'])
  assert.equal(r.status, 1)
  assert.ok(readJsonl(path.join(root, '.design-review', 'findings.jsonl')).length > 0)
  const only = copyFixture('createui-hand-rolled-bad')
  const r2 = run(only, ['--files', 'components'])
  assert.equal(r2.status, 3, 'the ui folder holds no usages: nothing was checked, not a pass')
  assert.equal(readJsonl(path.join(only, '.design-review', 'findings.jsonl')).length, 0)
})

test('--files with a missing or outside path is an error, never a pass', () => {
  for (const bad of ['app/yok.tsx', '../elsewhere.tsx', '/etc/hosts']) {
    const root = copyFixture('createui-good')
    const r = run(root, ['--files', bad])
    assert.equal(r.status, 2, `${bad}: ${r.stdout}`)
    assert.match(r.stderr, /not found or outside the project/)
    assert.equal(fs.existsSync(path.join(root, '.design-review')), false, 'nothing is recorded as a run')
    assert.doesNotMatch(r.stdout, /0 error/)
  }
  const root = copyFixture('createui-good')
  assert.equal(run(root, ['--files', 'app/page.tsx', 'app/yok.tsx']).status, 2, 'one good path does not hide a bad one')
})

test('a .design-review symlink is refused and nothing is written outside the project', () => {
  const root = copyFixture('createui-good')
  const outside = mkTmp('cu-outside-')
  fs.symlinkSync(outside, path.join(root, '.design-review'))
  const r = run(root)
  assert.equal(r.status, 2)
  assert.match(r.stderr, /symbolic link/)
  assert.deepEqual(fs.readdirSync(outside), [])
  const emitRun = spawnSync(process.execPath, [emit, '--root', root, '--rule', 'component/hand-rolled', '--file', 'a.tsx', '--evidence', 'x', '--severity', 'warn', '--run', 'r-x'], { encoding: 'utf8' })
  assert.equal(emitRun.status, 2)
  assert.deepEqual(fs.readdirSync(outside), [])
})

test('a symlinked findings file inside .design-review is refused too', () => {
  const root = copyFixture('createui-hand-rolled-bad')
  const outside = mkTmp('cu-outside-')
  fs.mkdirSync(path.join(root, '.design-review'))
  fs.symlinkSync(path.join(outside, 'target.jsonl'), path.join(root, '.design-review', 'findings.jsonl'))
  assert.equal(run(root).status, 2)
  assert.deepEqual(fs.readdirSync(outside), [])
})

test('Pro values are accepted, deprecated values name the exact replacement', () => {
  const root = copyFixture('createui-pro-values')
  run(root)
  const f = readJsonl(path.join(root, '.design-review', 'findings.jsonl')).map((l) => JSON.parse(l))
  assert.deepEqual(f.map((x) => x.evidence), ['Pagination layout="sideways"'])
  assert.match(f[0].expected, /full \(pro\)/)
  const dep = copyFixture('createui-deprecated')
  run(dep)
  const d = readJsonl(path.join(dep, '.design-review', 'findings.jsonl')).map((l) => JSON.parse(l))
  const by = (ev) => d.find((x) => x.evidence === ev)
  assert.equal(by('Button size="xl"').rule, 'component/deprecated-prop-value')
  assert.match(by('Button size="xl"').expected, /^size: lg /)
  assert.match(by('Button variant="inverse-light"').expected, /^variant: on-color, appearance: soft/)
  assert.match(by('StepperItem variant="neutral-light"').expected, /^variant: neutral-solid /)
  assert.match(by('StepperItem variant="neutral-light"').expected, /stronger than the quiet neutral-light look/)
  assert.equal(by('Button size="xxl"').rule, 'component/unknown-prop-value')
})

test('bad arguments exit 2', () => {
  const root = copyFixture('createui-good')
  assert.equal(run(root, ['--adapter', 'nope']).status, 2)
  assert.equal(run(root, ['--bogus']).status, 2)
})

test('forced generic adapter on a Create UI project checks only the generic rule', () => {
  const root = copyFixture('createui-not-installed')
  const r = run(root, ['--adapter', 'generic'])
  assert.equal(r.status, 0)
  const header = JSON.parse(readJsonl(path.join(root, '.design-review', 'runs.jsonl')).at(-1))
  assert.deepEqual(header.rules_checked, ['component/hand-rolled'])
})

test('emit.mjs records a valid model finding and rejects bad ones', () => {
  const root = copyFixture('createui-good')
  run(root)
  const ok = spawnSync(process.execPath, [emit, '--root', root, '--rule', 'component/hand-rolled', '--file', 'app/nav.tsx', '--line', '12', '--evidence', '<div> tab bar', '--expected', 'TabMenu', '--severity', 'warn'], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  const last = JSON.parse(readJsonl(path.join(root, '.design-review', 'findings.jsonl')).at(-1))
  assert.equal(last.source, 'model')
  assert.equal(last.run, 'r-golden')
  assert.equal(last.ref, 'cui:never-hand-roll')
  assert.deepEqual(validateFinding(last), [])
  const bad = spawnSync(process.execPath, [emit, '--root', root, '--rule', 'component/made-up', '--file', 'a.tsx', '--evidence', 'x', '--severity', 'warn'], { encoding: 'utf8' })
  assert.equal(bad.status, 2)
  const badField = spawnSync(process.execPath, [emit, '--root', root, '--rule', 'component/hand-rolled', '--file', '/abs/a.tsx', '--evidence', 'x', '--severity', 'loud'], { encoding: 'utf8' })
  assert.equal(badField.status, 2)
})

test('SKILL.md frontmatter has name, description, version', () => {
  const md = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8')
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(md)?.[1] ?? ''
  assert.match(fm, /^name: component-usage$/m)
  assert.match(fm, /^description: .+/m)
  assert.match(fm, /^version: \d+\.\d+\.\d+$/m)
})

test('the model-eval file points to existing fixtures and known scripts', () => {
  const evals = JSON.parse(fs.readFileSync(path.join(here, 'evals.json'), 'utf8'))
  assert.equal(evals.skill_name, 'component-usage')
  assert.ok(evals.evals.length >= 6)
  const adapters = evals.evals.map((e) => e.adapter)
  for (const a of ['createui', 'generic']) assert.ok(adapters.filter((x) => x === a).length >= 2, `at least 2 evals for ${a}`)
  for (const e of evals.evals) {
    for (const f of e.files) assert.ok(fs.existsSync(path.join(here, f)), `missing ${f}`)
    for (const c of e.checks) assert.ok(fs.existsSync(path.join(skillDir, 'scripts', `${c.script}.mjs`)), `unknown script ${c.script}`)
  }
})
