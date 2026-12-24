// Golden tests for the LLM-free motion-transitions check: each fixture is copied to a temp dir, the script runs there
// (network trapped), findings must equal expected.jsonl byte for byte.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { validateFinding, validateRun } from '../scripts/_lib/finding.mjs'
import { MOTION_RULES } from '../scripts/rules.mjs'
import { scanMotion } from '../scripts/scan.mjs'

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
const script = path.join(skillDir, 'scripts', 'check-motion.mjs')
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const fixturesDir = path.join(here, 'fixtures')
const fixtures = fs.readdirSync(fixturesDir).sort()

const copyFixture = (name) => {
  const dir = mkTmp(`mt-${name}-`)
  fs.cpSync(path.join(fixturesDir, name), dir, { recursive: true })
  return dir
}
const run = (root, extra = []) => spawnSync(process.execPath, ['--import', trap, script, '--root', root, '--run', 'r-golden', ...extra], { encoding: 'utf8' })
const readJsonl = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [])
const findings = (root) => readJsonl(path.join(root, '.design-review', 'findings.jsonl')).map((l) => JSON.parse(l))


test('every fixture has expected output', () => {
  for (const f of ['createui-good', 'createui-bad-motion', 'generic-bad-css', 'generic-bad-motion-lib', 'none-empty', 'createui-mixed-elements']) assert.ok(fixtures.includes(f), f)
})

for (const name of fixtures) {
  test(`golden: ${name}`, () => {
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
  for (const id of MOTION_RULES) assert.ok(rules.has(id), id)
})

test('a --files path outside the project is refused', () => {
  const root = copyFixture('createui-good')
  assert.equal(run(root, ['--files', '../x.tsx']).status, 2)
})

test('emit records a judgment with this skill rule id', () => {
  const root = copyFixture('createui-good')
  run(root)
  const emit = path.join(skillDir, 'scripts', 'emit.mjs')
  const r = spawnSync(process.execPath, ['--import', trap, emit, '--root', root, '--rule', 'motion/infinite', '--file', 'app/page.tsx', '--line', '5', '--evidence', 'x', '--severity', 'warn'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(findings(root).at(-1).source, 'model')
})

test('a global reduced motion rule covers the project, a scoped one does not', () => {
  const root = copyFixture('createui-good')
  fs.writeFileSync(path.join(root, 'app', 'b.tsx'), 'export const B = () => <div className="transition-transform duration-200" />\n')
  run(root)
  assert.equal(findings(root).length, 0)
  const css = path.join(root, 'app', 'globals.css')
  fs.writeFileSync(css, fs.readFileSync(css, 'utf8').replace('*, *::before, *::after {', '.panel {'))
  run(root)
  assert.deepEqual(findings(root).map((f) => f.rule), ['motion/reduced-motion'])
})

const scan = (source, css = false) => scanMotion(source, { css, durationTokens: true }).map((h) => h.rule)

test('reduced motion is judged per element for class strings', () => {
  const two = '<a className="animate-in" />\n<b className="animate-in motion-reduce:animate-none" />\n<c className="transition-transform" />'
  assert.deepEqual(scan(two), ['motion/reduced-motion', 'motion/reduced-motion'])
  assert.deepEqual(scan('<a className={cn("transition-transform", "motion-reduce:transition-none")} />'), [])
  assert.deepEqual(scan('const v = cva("motion-reduce:transition-none", { variants: { a: { b: "transition-transform" } } })'), [])
  assert.deepEqual(scan('const reduce = useReducedMotion()\nconst A = () => <a className={reduce ? "" : "animate-in"} />'), [])
  assert.deepEqual(scan('const reduce = useReducedMotion()\nconst A = () => <a className="animate-in" />'), ['motion/reduced-motion'])
  assert.deepEqual(scan('<b className="motion-reduce:animate-none" />\n<motion.div animate={{ x: 8 }} />'), ['motion/reduced-motion'])
})

test('duration tokens are measured when the project declares them', () => {
  for (const source of ['<a className="duration-(--duration-slower)" />', '<a className="duration-[var(--duration-ambient)]" />', "<a style={{ transitionDuration: 'var(--duration-slower)' }} />"]) assert.deepEqual(scan(source), ['motion/duration-range'], source)
  assert.deepEqual(scan('.a { transition: opacity var(--duration-slower) ease-out; }', true), ['motion/duration-range'])
  assert.deepEqual(scan('<a className="duration-(--duration-slow)" />'), [])
  assert.deepEqual(scanMotion('<a className="duration-(--duration-slower)" />', { css: false }), [])
})

test('the reference lists the reduced motion tokens', () => {
  const rules = fs.readFileSync(path.join(skillDir, 'references', 'rules.md'), 'utf8')
  for (const row of ['| `--motion-scale-from` | 0.96 | 1 |', '| `--motion-offset` | 8px | 0px |', '| `--motion-press-scale` | 0.97 | 1 |']) assert.ok(rules.includes(row), row)
})
