// Golden tests for the LLM-free script: each fixture is copied to a temp dir, run there, and compared byte for byte.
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
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const script = (n) => path.join(skillDir, 'scripts', n)
const fixturesDir = path.join(here, 'fixtures')

function copy(name) {
  const dir = mkTmp(`se-${name}-`)
  fs.cpSync(path.join(fixturesDir, name), dir, { recursive: true })
  return dir
}
const node = (file, args) => spawnSync(process.execPath, ['--import', trap, script(file), ...args], { encoding: 'utf8' })
const check = (root, extra = []) => node('check-states.mjs', ['--root', root, '--run', 'r-golden', ...extra])
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const rules = (root) => read(path.join(root, '.design-review', 'findings.jsonl')).split('\n').filter(Boolean).map((l) => JSON.parse(l).rule)

for (const name of fs.readdirSync(fixturesDir).sort()) {
  test(`golden: ${name}`, () => {
    const dir = copy(name)
    const r = check(dir)
    const want = JSON.parse(read(path.join(fixturesDir, name, 'expected-run.json')))
    assert.equal(r.status, want.exit, r.stderr)
    assert.equal(read(path.join(dir, '.design-review', 'findings.jsonl')), read(path.join(fixturesDir, name, 'expected.jsonl')))
    const header = JSON.parse(read(path.join(dir, '.design-review', 'runs.jsonl')).trim())
    for (const [k, v] of Object.entries(want)) assert.deepEqual(header[k], v, k)
  })
}

test('each broken fixture reports its own rules, the clean ones none', () => {
  const got = Object.fromEntries(fs.readdirSync(fixturesDir).map((n) => {
    const dir = copy(n)
    check(dir)
    return [n, [...new Set(rules(dir))].sort()]
  }))
  assert.deepEqual(got, {
    'button-spinner': ['state/button-spinner'],
    'chained-map': ['state/matrix-incomplete', 'state/missing-empty'],
    clean: [],
    'incomplete-matrix': ['state/matrix-incomplete'],
    'missing-states': ['state/matrix-incomplete', 'state/missing-empty', 'state/missing-error', 'state/missing-loading'],
    'server-segment': ['state/missing-error'],
    'spread-array': ['state/matrix-incomplete', 'state/missing-empty'],
    'unrelated-is-empty': ['state/matrix-incomplete', 'state/missing-empty'],
  })
})

test('empty rule reports exactly the arrays that can arrive empty', () => {
  const empties = (name) => {
    const dir = copy(name)
    check(dir)
    return read(path.join(dir, '.design-review', 'findings.jsonl')).split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((f) => f.rule === 'state/missing-empty').map((f) => f.evidence.split(' ')[0])
  }
  assert.deepEqual(empties('unrelated-is-empty'), ['tags.map'])
  assert.deepEqual(empties('spread-array'), ['copy.map'])
  assert.deepEqual(empties('chained-map'), ['tasks.filter.slice.map', 'Object.entries(totals).map', 'members.sort.map', 'Object.values(notes).filter.map'])
})

test('SKILL.md nests the InlineAlert parts as the component does', () => {
  const row = read(path.join(skillDir, 'SKILL.md')).split('\n').find((l) => l.startsWith('| error |'))
  assert.ok(row.includes('`InlineAlertIcon`, `InlineAlertContent` > (`InlineAlertHeading` > `InlineAlertTitle`, `InlineAlertDescription`), `InlineAlertActions`'), row)
})

test('removing each branch from the clean view turns its rule on', () => {
  for (const [line, rule] of [['if (isPending)', 'state/missing-loading'], ['if (isError)', 'state/missing-error'], ['if (data.length === 0)', 'state/missing-empty']]) {
    const dir = copy('clean')
    const file = path.join(dir, 'app', 'users.tsx')
    const text = read(file)
    fs.writeFileSync(file, text.split('\n').filter((l) => !l.includes(line)).join('\n'))
    assert.notEqual(read(file), text)
    assert.equal(check(dir).status, 1)
    assert.deepEqual(rules(dir), [rule])
  }
})

test('an na cell needs a reason', () => {
  const dir = copy('clean')
  const p = path.join(dir, '.design-review', 'state-matrix.json')
  const data = JSON.parse(read(p))
  data.files['app/users.tsx'].disabled = { status: 'na' }
  fs.writeFileSync(p, JSON.stringify(data))
  assert.equal(check(dir).status, 1)
  assert.deepEqual(rules(dir), ['state/matrix-incomplete'])
})

test('no view found is reported as 0 data views, unmatched --files as not checked, a broken matrix as a usage error', () => {
  const dir = copy('clean')
  fs.writeFileSync(path.join(dir, 'app', 'users.tsx'), 'export const A = () => <p>hi</p>\n')
  const r = check(dir)
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /0 data views/)
  assert.equal(check(dir, ['--files', 'package.json']).status, 3)
  fs.writeFileSync(path.join(dir, '.design-review', 'state-matrix.json'), '{')
  assert.equal(check(dir).status, 2)
})

test('large unclosed input stays linear', () => {
  const dir = copy('clean')
  fs.writeFileSync(path.join(dir, 'app', 'users.tsx'), '<Button>x\n'.repeat(20000) + '/* '.repeat(70000))
  const started = Date.now()
  assert.equal(check(dir).status, 0)
  assert.ok(Date.now() - started < 10000)
})

test('emit records a manual finding with a state rule id', () => {
  const dir = copy('clean')
  check(dir)
  const r = node('emit.mjs', ['--root', dir, '--rule', 'state/missing-error', '--file', 'app/users.tsx', '--line', '1', '--evidence', 'x', '--severity', 'error'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(rules(dir), ['state/missing-error'])
})
