// Golden tests for the LLM-free report script: report.json must equal expected-report.json for each fixture.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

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
const script = path.join(skillDir, 'scripts', 'report.mjs')
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const fixturesDir = path.join(here, 'fixtures')
const fixtures = fs.readdirSync(fixturesDir).sort()

function copyFixture(name) {
  const dir = mkTmp(`gr-${name}-`)
  fs.cpSync(path.join(fixturesDir, name), dir, { recursive: true })
  return dir
}
const run = (root, extra = []) => spawnSync(process.execPath, ['--import', trap, script, '--root', root, ...extra], { encoding: 'utf8' })
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')

test('there are at least 5 fixtures', () => {
  assert.ok(fixtures.length >= 5)
})

for (const name of fixtures) {
  test(`golden: ${name}`, () => {
    const root = copyFixture(name)
    const r = run(root)
    assert.equal(r.status, JSON.parse(read(path.join(fixturesDir, name, 'expected.json'))).exit, r.stderr)
    assert.equal(read(path.join(root, '.design-review', 'report.json')), read(path.join(fixturesDir, name, 'expected-report.json')))
  })
}

test('states, duplicates, later runs and model judgments', () => {
  const report = (n) => {
    const root = copyFixture(n)
    run(root)
    return { rep: JSON.parse(read(path.join(root, '.design-review', 'report.json'))), md: read(path.join(root, '.design-review', 'report.md')) }
  }
  const state = (rep, rule) => rep.rules.find((r) => r.rule === rule)
  const mixed = report('mixed')
  assert.deepEqual(mixed.rep.totals, { error: 1, warn: 2, info: 0, exception: 1 })
  assert.equal(state(mixed.rep, 'color/contrast').model_findings, 1)
  assert.equal(state(mixed.rep, 'a11y/img-alt').state, 'exception')
  assert.equal(state(mixed.rep, 'token/raw-color')?.state ?? 'not checked', 'not checked')
  assert.match(mixed.md, /bg-weak \\\| child/)
  const later = report('fixed-in-later-run')
  assert.equal(later.rep.findings.length, 0)
  assert.equal(later.rep.older_model_findings, 1)
  assert.match(later.md, /earlier runs/)
  assert.equal(state(report('skipped-run').rep, 'color/contrast').state, 'not checked')
})

test('same input gives the same output, and only report files are added', () => {
  const root = copyFixture('mixed')
  const dir = path.join(root, '.design-review')
  const before = read(path.join(dir, 'findings.jsonl'))
  run(root)
  const first = read(path.join(dir, 'report.md'))
  run(root)
  assert.equal(read(path.join(dir, 'report.md')), first)
  assert.equal(read(path.join(dir, 'findings.jsonl')), before)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['findings.jsonl', 'report.json', 'report.md', 'runs.jsonl'])
})

test('a symlinked report file is refused and bad arguments exit 2', () => {
  const root = copyFixture('mixed')
  const outside = mkTmp('gr-outside-')
  fs.symlinkSync(path.join(outside, 't'), path.join(root, '.design-review', 'report.md'))
  assert.equal(run(root).status, 2)
  assert.deepEqual(fs.readdirSync(outside), [])
  assert.equal(run(root, ['--bogus']).status, 2)
})

test('SKILL.md frontmatter and the eval file', () => {
  const md = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8')
  assert.match(md, /^---\nname: governance-report\ndescription: .+\nversion: \d+\.\d+\.\d+\n---\n/)
  const evals = JSON.parse(read(path.join(here, 'evals.json')))
  assert.equal(evals.skill_name, 'governance-report')
  for (const e of evals.evals) for (const f of e.files) assert.ok(fs.existsSync(path.join(here, f)), `missing ${f}`)
})
