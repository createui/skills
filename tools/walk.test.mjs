// --files containment and large input behaviour of the accessibility check.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { detect, resolveAliasDir } from '../shared/lib/adapter.mjs'
import { walkFiles } from '../shared/lib/walk.mjs'
import { findTags } from '../shared/lib/jsx.mjs'
import { repoRoot, skillNames } from './sync.mjs'

// Only the folders this file created; removed even when a test fails.
const created = []
const tmp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-'))
  created.push(dir)
  return dir
}
after(() => created.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })))
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

// proj/link -> ../out
function linkedProject() {
  const base = tmp()
  const root = path.join(base, 'proj')
  write(path.join(base, 'out', 'secret.tsx'), '<img src="x" />')
  write(path.join(root, 'app', 'page.tsx'), '<div />')
  fs.symlinkSync(path.join('..', 'out'), path.join(root, 'link'))
  return root
}

test('walkFiles ignores a path that leaves root through a linked parent directory', () => {
  const root = linkedProject()
  assert.deepEqual(walkFiles(root, { only: ['link/secret.tsx'] }).files, [])
  assert.deepEqual(walkFiles(root, { only: ['link'] }).files, [])
  assert.deepEqual(walkFiles(root, { only: ['app/page.tsx'] }).files, ['app/page.tsx'])
})

test('the component folder never resolves outside the project', () => {
  const root = linkedProject()
  assert.equal(resolveAliasDir(root, '@/../out'), null)
  assert.equal(resolveAliasDir(root, '@/link'), null)
  assert.equal(resolveAliasDir(root, '@/app'), path.join(root, 'app'))
  write(path.join(root, 'package.json'), '{"dependencies":{"react":"19"}}')
  fs.symlinkSync(path.join('..', 'out'), path.join(root, 'components'))
  assert.equal(detect(root).ui_dir, null)
})

const CHECKS = skillNames().flatMap((s) => fs.readdirSync(path.join(repoRoot, 'skills', s, 'scripts')).filter((f) => f.startsWith('check-')).map((f) => path.join(repoRoot, 'skills', s, 'scripts', f)))

for (const script of CHECKS) {
  test(`${path.basename(script)} refuses --files through a link that leaves the project`, () => {
    const root = linkedProject()
    const r = spawnSync(process.execPath, [script, '--root', root, '--files', 'link/secret.tsx'], { encoding: 'utf8' })
    assert.equal(r.status, 2)
    assert.match(r.stderr, /outside the project/)
    assert.equal(fs.existsSync(path.join(root, '.design-review', 'findings.jsonl')), false)
  })
}

const fixtures = path.join(repoRoot, 'skills/color-family/evals/fixtures')
const CREATEUI_FIXTURE = fs.readdirSync(fixtures).sort().find((n) => fs.existsSync(path.join(fixtures, n, 'components.json')))

// A clean Create UI project with every skill, evals included, copied into it.
function projectWithSkills() {
  const root = tmp()
  write(path.join(root, 'package.json'), '{"dependencies":{"react":"19.0.0","@create-ui/assets":"1.0.0"}}')
  write(path.join(root, 'components.json'), '{"registries":{"@createui":"https://createui.co/r/{name}.json"}}')
  write(path.join(root, 'app', 'globals.css'), '@theme { --color-brand: #123456; }\n')
  write(path.join(root, 'app', 'page.tsx'), 'export default function Page() {\n  return <main className="bg-static text-body">Hello</main>\n}\n')
  // figma-parity exits 3 (skipped) without a saved export, so give it a small one that matches the page.
  write(path.join(root, 'figma-parity', 'page.json'), '{"code":["app/page.tsx"],"variables":"figma-parity/page.variables.json"}')
  write(path.join(root, 'figma-parity', 'page.variables.json'), '{"bg/base":"#ffffff"}')
  for (const home of ['.claude/skills', '.agents/skills', 'skills']) fs.cpSync(path.join(repoRoot, 'skills'), path.join(root, home), { recursive: true })
  return root
}

const rows = (root, name) => {
  const file = path.join(root, '.design-review', name)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
}
const run = (script, ...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

for (const script of CHECKS) {
  test(`${path.basename(script)} reports nothing from skills copied into the project`, () => {
    const root = projectWithSkills()
    const r = run(script, '--root', root)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual(rows(root, 'findings.jsonl'), [])
    const [last] = rows(root, 'runs.jsonl').slice(-1)
    assert.notEqual(last.result, 'skipped')
    // theming and performance also read the one CSS file of the project.
    assert.equal(last.files_scanned, /check-(theming|performance)\.mjs$/.test(script) ? 2 : 1)
  })
}

test('report.mjs has no findings after every check ran over a project with copied skills', () => {
  const root = projectWithSkills()
  for (const script of CHECKS) run(script, '--root', root)
  const r = run(path.join(repoRoot, 'skills/governance-report/scripts/report.mjs'), '--root', root, '--format', 'json')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.deepEqual(JSON.parse(r.stdout).findings, [])
})

test('walkFiles leaves .claude and skill evals out unless they are the target', () => {
  const root = tmp()
  for (const f of ['.claude/a.tsx', 'skills/x/SKILL.md', 'skills/x/evals/fixtures/b.tsx', 'skills/x/ui.tsx', 'src/evals/c.tsx']) write(path.join(root, f), '<div />')
  const files = (only) => walkFiles(root, { only }).files
  assert.deepEqual(files(), ['skills/x/ui.tsx', 'src/evals/c.tsx'])
  assert.deepEqual(files(['.']), ['skills/x/ui.tsx', 'src/evals/c.tsx'])
  assert.deepEqual(files(['.claude']), ['.claude/a.tsx'])
  assert.deepEqual(files(['.claude/a.tsx']), ['.claude/a.tsx'])
  assert.deepEqual(files(['skills/x/evals']), ['skills/x/evals/fixtures/b.tsx'])
  assert.deepEqual(files(['skills/x/evals/fixtures/']), ['skills/x/evals/fixtures/b.tsx'])
  // A project that itself sits inside .claude (a worktree) is still scanned.
  assert.deepEqual(walkFiles(path.join(root, '.claude')).files, ['a.tsx'])
})

// Time limits are loose on purpose: linear work takes well under a second, quadratic work took many.
const LARGE = {
  'sibling elements': '<Button>x</Button>\n'.repeat(20000),
  'icon buttons in wrappers': '<Field><Button><RiX /></Button></Field>\n'.repeat(8000),
  'unclosed block comments': '/* '.repeat(70000),
}

for (const [label, text] of Object.entries(LARGE)) {
  for (const script of CHECKS.filter((p) => /check-(?:a11y|color-family)\.mjs$/.test(p))) test(`${path.basename(script)} stays linear on ${label}`, () => {
    // A Create UI project, so no check skips before reading the file.
    const root = tmp()
    fs.cpSync(path.join(repoRoot, 'skills/color-family/evals/fixtures', CREATEUI_FIXTURE), root, { recursive: true })
    write(path.join(root, 'app', 'big.tsx'), text)
    const r = spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8', timeout: 10000, maxBuffer: 64 * 1024 * 1024 })
    assert.equal(r.signal, null)
    assert.ok(r.status === 0 || r.status === 1, r.stderr)
  })
}

test('comment masking still works around the last block comment', () => {
  const names = (s) => findTags(s).map((t) => t.name)
  assert.deepEqual(names('/* <A /> */ <B /> // <C />\n<D accept="image/*" /> <E />\n// <F />'), ['B', 'D', 'E'])
})
