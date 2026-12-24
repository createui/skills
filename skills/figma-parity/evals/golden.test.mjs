// Golden tests for the LLM-free figma-parity check: each fixture is copied to a temp dir, the script runs there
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
const script = path.join(skillDir, 'scripts', 'check-figma-parity.mjs')
const trap = path.resolve(skillDir, '..', '..', 'tools', 'fetch-trap.mjs')
const fixturesDir = path.join(here, 'fixtures')
const fixtures = fs.readdirSync(fixturesDir).sort()

const copyFixture = (name) => {
  const dir = mkTmp(`fp-${name}-`)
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
  for (const f of ['createui-good', 'createui-bad-values', 'createui-bad-variants', 'generic-bad', 'none-empty']) assert.ok(fixtures.includes(f), f)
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
  for (const id of ['spacing', 'radius', 'color', 'unbound-value', 'variant', 'code-connect']) assert.ok(rules.has(`parity/${id}`), id)
})

const edit = (root, file, change) => fs.writeFileSync(path.join(root, file), change(fs.readFileSync(path.join(root, file), 'utf8')))
const manifest = (root, change) => edit(root, 'figma-parity/badge.json', (t) => JSON.stringify(change(JSON.parse(t))))

test('--files narrows to the manifests that list the file', () => {
  const root = copyFixture('createui-bad-values')
  assert.equal(run(root, ['--files', 'components/ui/badge.tsx']).status, 1)
  assert.equal(run(copyFixture('createui-bad-values'), ['--files', 'components/ui/other.tsx']).status, 3)
})

test('input errors exit 2 with a message', () => {
  const cases = [
    (m) => ({ ...m, code: ['../outside.tsx'] }),
    (m) => ({ ...m, code: ['components/ui/missing.tsx'] }),
    (m) => ({ ...m, variables: 'figma-parity/badge.context.txt' }),
    (m) => ({ component: m.component, code: m.code }),
  ]
  for (const change of cases) {
    const root = copyFixture('createui-good')
    manifest(root, change)
    const r = run(root)
    assert.equal(r.status, 2, r.stdout)
    assert.match(r.stderr, /^figma-parity: /)
  }
  assert.equal(run(copyFixture('createui-good'), ['--adapter', 'x']).status, 2)
})

test('a symlinked export is refused', () => {
  const root = copyFixture('createui-good')
  const file = path.join(root, 'figma-parity', 'badge.context.txt')
  fs.renameSync(file, `${file}.real`)
  fs.symlinkSync(`${file}.real`, file)
  assert.equal(run(root).status, 2)
})

test('a project without an export folder is skipped, not passed', () => {
  const root = copyFixture('createui-good')
  assert.equal(run(root, ['--exports', 'nowhere']).status, 3)
})

test('the design context alone is compared', () => {
  const root = copyFixture('createui-bad-values')
  manifest(root, ({ variables, ...m }) => m)
  assert.equal(run(root).status, 1)
  for (const id of ['parity/spacing', 'parity/color']) assert.ok(findings(root).some((f) => f.rule === id && f.severity === 'error'), id)
})

test('variables alone report nothing as missing from Figma', () => {
  const root = copyFixture('createui-good')
  manifest(root, ({ context, metadata, ...m }) => m)
  assert.equal(run(root).status, 0)
  assert.equal(findings(root).length, 0)
})

test('dark mode compares with the dark value of a token', () => {
  const root = copyFixture('createui-good')
  manifest(root, ({ context, metadata, ...m }) => ({ ...m, mode: 'dark' }))
  edit(root, 'figma-parity/badge.variables.json', () => JSON.stringify({ 'bg/primary-solid': '#4151C2' }))
  assert.equal(run(root).status, 0, JSON.stringify(findings(root)))
})

test('project CSS decides a token value', () => {
  const root = copyFixture('createui-good')
  fs.writeFileSync(path.join(root, 'globals.css'), '@import "tailwindcss";\n@custom-variant dark (&:is(.dark *));\n:root { --color-primary-solid: #008800; --radius-indicator-20: 10px; }\n')
  manifest(root, ({ context, metadata, ...m }) => m)
  edit(root, 'figma-parity/badge.variables.json', () => JSON.stringify({ 'bg/primary-solid': '#008800', 'radius/indicator-20': '10' }))
  assert.equal(run(root).status, 0, JSON.stringify(findings(root)))
})

test('a Code Connect project without a file for the component is warned', () => {
  const root = copyFixture('createui-good')
  edit(root, 'components/ui/badge.figma.tsx', (t) => t.replaceAll('Badge', 'Chip').replace('./badge', './chip'))
  assert.equal(run(root).status, 0)
  assert.ok(findings(root).some((f) => f.rule === 'parity/code-connect' && f.severity === 'warn'))
})

test('a justified marker turns the finding into an exception', () => {
  const root = copyFixture('createui-bad-values')
  edit(root, 'components/ui/badge.tsx', (t) => t.replace(/^(.*bg-\[#27272d\].*)$/m, '    // design-allow: parity/unbound-value brand-asset: fixed brand fill\n$1'))
  run(root)
  assert.ok(findings(root).some((f) => f.rule === 'parity/unbound-value' && f.status === 'exception'), JSON.stringify(findings(root)))
})

test('a --files path outside the project is refused', () => {
  const root = copyFixture('createui-good')
  assert.equal(run(root, ['--files', '../x.tsx']).status, 2)
})

test('emit records a judgment with this skill rule id', () => {
  const root = copyFixture('createui-good')
  run(root)
  const emit = path.join(skillDir, 'scripts', 'emit.mjs')
  const r = spawnSync(process.execPath, ['--import', trap, emit, '--root', root, '--rule', 'parity/variant', '--file', 'components/ui/badge.tsx', '--line', '5', '--evidence', 'x', '--severity', 'warn'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(findings(root).at(-1).source, 'model')
})

const SNIPPET = '<CodeConnectSnippet data-name="Status Badge" data-snippet-language="React">\n  <StatusBadge />\n</CodeConnectSnippet>\n'
const put = (root, file, text) => fs.writeFileSync(path.join(root, file), text)
const onlyContext = (root, text) => {
  manifest(root, ({ variables, metadata, ...m }) => m)
  put(root, 'figma-parity/badge.context.txt', text)
}

test('a snippet-only design context is not compared, not passed', () => {
  const root = copyFixture('createui-good')
  onlyContext(root, SNIPPET)
  const r = run(root)
  assert.equal(r.status, 3, r.stdout)
  assert.match(r.stdout, /disableCodeConnect/)
})

test('an export with no value and no variant property exits 3', () => {
  const root = copyFixture('createui-good')
  manifest(root, ({ context, metadata, ...m }) => m)
  put(root, 'figma-parity/badge.variables.json', '{ "radius/none": "0", "Body/sm": "Font(x)" }')
  assert.equal(run(root).status, 3)
})

test('one unread export among read ones is warned and not counted as compared', () => {
  const root = copyFixture('createui-good')
  put(root, 'figma-parity/empty.json', JSON.stringify({ component: 'Empty', code: ['components/ui/badge.tsx'], context: 'figma-parity/empty.context.txt' }))
  put(root, 'figma-parity/empty.context.txt', SNIPPET)
  const r = run(root)
  assert.equal(r.status, 0, r.stdout)
  assert.match(r.stdout, /1 export compared, 1 not compared/)
  assert.ok(findings(root).some((f) => f.rule === 'parity/export' && f.severity === 'warn' && f.evidence.startsWith('Empty')))
})

test('a snippet context beside variables warns and claims nothing is missing from Figma', () => {
  const root = copyFixture('createui-good')
  put(root, 'figma-parity/badge.context.txt', SNIPPET)
  assert.equal(run(root).status, 0)
  assert.deepEqual(findings(root).map((f) => [f.rule, f.severity]), [['parity/export', 'warn']])
})

test('another component Code Connect file that imports this one is not applied to it', () => {
  const root = copyFixture('createui-good')
  put(root, 'components/ui/card.figma.tsx', 'import figma from "@figma/code-connect"\nimport { Card } from "./card"\nimport { Badge } from "./badge"\n\nfigma.connect(Card, "https://www.figma.com/design/KEY/kit?node-id=9-9", {\n  props: { variant: figma.enum("Variant", { Elevated: "elevated" }) },\n  example: (props) => <Card {...props}><Badge /></Card>,\n})\n')
  assert.equal(run(root).status, 0, JSON.stringify(findings(root)))
  assert.deepEqual(findings(root), [])
})

test('in a shared Code Connect file only the calls of this component are read, and several calls add up', () => {
  const root = copyFixture('createui-good')
  put(root, 'components/ui/badge.figma.tsx', 'import figma from "@figma/code-connect"\nimport { Card } from "./card"\nimport { Badge } from "./badge"\n\nfigma.connect(Badge, "u", { props: { variant: figma.enum("Variant", { Primary: "primary" }) } })\nfigma.connect(Card, "u", { props: { variant: figma.enum("Variant", { Elevated: "elevated" }) } })\nfigma.connect(Badge, "u", { props: { variant: figma.enum("Variant", { Neutral: "neutral" }) } })\n')
  assert.equal(run(root).status, 0, JSON.stringify(findings(root)))
  assert.deepEqual(findings(root), [])
})

const oneColor = (root, classes, value) => {
  manifest(root, ({ context, metadata, ...m }) => m)
  put(root, 'figma-parity/badge.variables.json', JSON.stringify({ 'bg/x': value }))
  put(root, 'components/ui/badge.tsx', `export const B = () => <div className="${classes}" />\n`)
  fs.rmSync(path.join(root, 'components/ui/badge.figma.tsx'))
  return run(root)
}

test('an unrelated unresolved class does not lower a missing color to warn', () => {
  for (const extra of ['bg-red-500', 'bg-red-500/50']) {
    const root = copyFixture('createui-good')
    assert.equal(oneColor(root, `bg-white ${extra}`, '#ff0000').status, 1, extra)
  }
  const root = copyFixture('createui-good')
  assert.equal(oneColor(root, 'bg-red-500', '#ff0000').status, 0)
  assert.equal(findings(root)[0].severity, 'warn')
})

test('an opacity modifier is compared as alpha', () => {
  for (const cls of ['bg-white/50', 'bg-white/[0.5]', 'bg-white/[50%]', 'bg-[#ffffff]/50']) {
    assert.equal(oneColor(copyFixture('createui-good'), cls, '#ffffff80').status, 0, cls)
    assert.equal(oneColor(copyFixture('createui-good'), cls, '#ffffff').status, 1, cls)
  }
})

test('variant names are read from symbol elements only', async () => {
  const { figmaVariants } = await import('../scripts/variants.mjs')
  const props = figmaVariants('<frame name="Set"><text name="a=b"/><symbol id="1:2" name="🎛️ | Variant=Primary, 📐 | Size=md"/></frame>')
  assert.deepEqual([...props.keys()], ['🎛️ | Variant', '📐 | Size'])
})

test('variants inside comments are ignored, an apostrophe in JSX text does not hide code', async () => {
  const { codeVariants } = await import('../scripts/variants.mjs')
  const code = codeVariants('// tone?: "a" | "b"\n/* variants: { old: { x: "" } } */\nconst t = <p>Don\'t</p>\nconst v = cva("", { variants: { size: { md: "" } } })\nconst u = "http://x" // kind: "c" | "d"\n')
  assert.deepEqual([...code.keys()], ['size'])
})

test('only the .dark root is read as dark', async () => {
  const { cssVars } = await import('../scripts/values.mjs')
  const css = '.darker { --a: 1px; }\n:root { --a: 2px; --b: 2px; }\n.dark .card { --b: 9px; }\n.dark-mode { --b: 8px; }\n:root.dark, .x { --c: 3px; }\n'
  assert.equal(cssVars(css, 'dark').get('--b'), '2px')
  assert.equal(cssVars(css, 'dark').get('--c'), '3px')
  assert.equal(cssVars(':root { --a: 2px; }\n.darker { --a: 1px; }\n', 'dark').get('--a'), '2px')
  assert.equal(cssVars('.darker { --only: 1px; }').get('--only'), '1px')
})
