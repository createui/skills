// Golden tests for the LLM-free token check: each fixture is copied to a temp dir, the script runs there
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
const script = path.join(skillDir, 'scripts', 'check-raw-values.mjs')
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const fixturesDir = path.join(here, 'fixtures')
const fixtures = fs.readdirSync(fixturesDir).sort()

const copyFixture = (name) => {
  const dir = mkTmp(`td-${name}-`)
  fs.cpSync(path.join(fixturesDir, name), dir, { recursive: true })
  return dir
}
const run = (root, extra = []) => spawnSync(process.execPath, ['--import', trap, script, '--root', root, '--run', 'r-golden', ...extra], { encoding: 'utf8' })
const readJsonl = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [])
const findings = (root) => readJsonl(path.join(root, '.design-review', 'findings.jsonl')).map((l) => JSON.parse(l))

test('there are the six required fixtures with expected output', () => {
  for (const f of ['createui-bad', 'createui-good', 'createui-exception', 'createui-deprecated', 'generic-raw', 'generic-with-tokens']) assert.ok(fixtures.includes(f), f)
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
    assert.deepEqual(got, readJsonl(path.join(fixturesDir, name, 'expected.jsonl')))
    for (const line of got) assert.deepEqual(validateFinding(JSON.parse(line)), [])
    const header = JSON.parse(readJsonl(path.join(root, '.design-review', 'runs.jsonl')).at(-1))
    assert.deepEqual(validateRun(header), [])
    for (const k of Object.keys(expectedRun)) assert.deepEqual(header[k], expectedRun[k], `run header ${k}`)
  })
}

test('generic without a token source warns, with one it errors; the token source is recorded in system.json', () => {
  const raw = copyFixture('generic-raw')
  assert.equal(run(raw).status, 0)
  assert.ok(findings(raw).every((f) => f.severity === 'warn'))
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(raw, '.design-review', 'system.json'), 'utf8')).token_source, { found: false, files: [] })
  const tok = copyFixture('generic-with-tokens')
  assert.equal(run(tok).status, 1)
  assert.ok(findings(tok).some((f) => f.severity === 'error'))
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tok, '.design-review', 'system.json'), 'utf8')).token_source, { found: true, files: ['src/styles.css'] })
})

test('multi-line className values are scanned and reported on their own line', () => {
  const root = copyFixture('createui-bad')
  run(root)
  const at = findings(root).filter((f) => f.line >= 7 && f.line <= 15).map((f) => `${f.line}:${f.evidence}`)
  assert.deepEqual(at, ['8:dark:bg-[#0A0A0A]', '9:gap-[13px]', '14:px-[7px]'])
})

test('tests, configs, stories and the ui folder are skipped and counted; nothing is written outside .design-review', () => {
  const root = copyFixture('createui-good')
  const before = fs.readdirSync(root).sort()
  assert.equal(run(root).status, 0)
  assert.deepEqual(fs.readdirSync(root).filter((f) => f !== '.design-review').sort(), before)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, '.design-review', 'system.json'), 'utf8')).scan.skipped, { not_authored: 3, ui_dir: 1 })
})

test('alpha steps: palette alpha classes are raw, the semantic on-base alpha tokens are not', () => {
  const root = copyFixture('createui-bad')
  run(root)
  const ev = findings(root).map((f) => f.evidence)
  assert.ok(ev.includes('bg-white-alpha-8'))
  assert.ok(!ev.some((e) => e.includes('on-base-alpha')))
})

test('--files limits the scan; a missing path exits 2; bad arguments exit 2', () => {
  const root = copyFixture('createui-bad')
  assert.equal(run(root, ['--files', 'app/page.tsx']).status, 1)
  assert.equal(run(copyFixture('createui-good'), ['--files', 'app/yok.tsx']).status, 2)
  assert.equal(run(copyFixture('createui-good'), ['--adapter', 'nope']).status, 2)
})

test('SKILL.md frontmatter has name, description, version', () => {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8'))?.[1] ?? ''
  assert.match(fm, /^name: token-discipline$/m)
  assert.match(fm, /^description: .+/m)
  assert.match(fm, /^version: \d+\.\d+\.\d+$/m)
})

test('the model-eval file points to existing fixtures and known scripts', () => {
  const evals = JSON.parse(fs.readFileSync(path.join(here, 'evals.json'), 'utf8'))
  assert.equal(evals.skill_name, 'token-discipline')
  assert.ok(evals.evals.length >= 6)
  for (const a of ['createui', 'generic']) assert.ok(evals.evals.filter((e) => e.adapter === a).length >= 2, `at least 2 evals for ${a}`)
  for (const e of evals.evals) {
    for (const f of e.files) assert.ok(fs.existsSync(path.join(here, f)), `missing ${f}`)
    for (const c of e.checks) assert.ok(fs.existsSync(path.join(skillDir, 'scripts', `${c.script}.mjs`)), `unknown script ${c.script}`)
  }
})
