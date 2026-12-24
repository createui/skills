// Golden tests for the LLM-free performance check: each fixture is copied to a temp dir, the script runs there
// (network trapped), findings must equal expected.jsonl byte for byte.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { validateFinding, validateRun } from '../scripts/_lib/finding.mjs'
import { scanSource } from '../scripts/scan.mjs'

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
const script = path.join(skillDir, 'scripts', 'check-performance.mjs')
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const fixturesDir = path.join(here, 'fixtures')
const fixtures = fs.readdirSync(fixturesDir).sort()

const copyFixture = (name) => {
  const dir = mkTmp(`pf-${name}-`)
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
  for (const f of ['createui-good', 'createui-bad-media', 'createui-bad-motion', 'generic-bad-imports', 'none-empty']) assert.ok(fixtures.includes(f), f)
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
  for (const id of ['media-dimensions', 'font-display', 'font-preload', 'layout-animation', 'icon-import', 'client-boundary']) assert.ok(rules.has(`performance/${id}`), id)
})

test('a --files path outside the project is refused', () => {
  const root = copyFixture('createui-good')
  assert.equal(run(root, ['--files', '../x.tsx']).status, 2)
})

test('emit records a judgment with this skill rule id', () => {
  const root = copyFixture('createui-good')
  run(root)
  const emit = path.join(skillDir, 'scripts', 'emit.mjs')
  const r = spawnSync(process.execPath, ['--import', trap, emit, '--root', root, '--rule', 'performance/layout-shift', '--file', 'app/page.tsx', '--line', '5', '--evidence', 'x', '--severity', 'warn'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(findings(root).at(-1).source, 'model')
})

test('"use client" is not judged outside Next.js', () => {
  const root = copyFixture('generic-bad-imports')
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ dependencies: { react: '19.0.0' } }))
  run(root)
  assert.ok(!findings(root).some((f) => f.rule === 'performance/client-boundary'))
})

test('installed components in the ui folder are not reported', () => {
  const root = copyFixture('createui-good')
  fs.mkdirSync(path.join(root, 'components', 'ui'), { recursive: true })
  fs.writeFileSync(path.join(root, 'components', 'ui', 'x.tsx'), 'export const X = () => <img src="/x.png" alt="" />\n')
  assert.equal(run(root).status, 0)
  assert.deepEqual(findings(root), [])
})

// One signal per source: each guard of the "use client" check has to silence it on its own.
const clientRules = (body) =>
  scanSource(`"use client"\nimport { T } from "@/t"\nexport const A = () => ${body}\n`, { file: 'app/a.tsx', adapter: 'createui', next: true }).map((f) => f.rule)

test('a function value alone keeps "use client"', () => {
  assert.deepEqual(clientRules('<T render={() => <p />} />'), [])
})

test('a named value given to a component alone keeps "use client"', () => {
  assert.deepEqual(clientRules('<T columns={columns} />'), [])
})

test('a word that starts with "use" is not a hook', () => {
  assert.deepEqual(clientRules('<p>Our users</p>'), ['performance/client-boundary'])
})

test('h-0 reserves no space and grid tracks count as layout animation', () => {
  const rules = (source) => scanSource(source, { file: 'a.tsx', adapter: 'createui', next: false }).map((f) => f.rule)
  assert.deepEqual(rules('<img src="/a.png" alt="" className="h-0" />'), ['performance/media-dimensions'])
  assert.deepEqual(rules('<div className="transition-[grid-template-rows]" />'), ['performance/layout-animation'])
  assert.deepEqual(rules('<motion.div animate={{ gridTemplateRows: "1fr" }} />'), ['performance/layout-animation'])
})
