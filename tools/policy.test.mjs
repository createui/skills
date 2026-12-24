// Repository policy (ADR Karar 3 and 6): no network or subprocess in scripts, no em/en dash,
// SKILL.md <= 300 lines, shared copies byte-identical to their source, schema in step with the code.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { drift, plan, repoRoot, skillNames } from './sync.mjs'
import * as finding from '../shared/lib/finding.mjs'
import { violations } from './script-policy.mjs'

const rel = (p) => path.relative(repoRoot, p).split(path.sep).join('/')

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', '.design-review'].includes(e.name)) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

const all = walk(repoRoot)
const scriptFiles = all.filter((p) => /^skills\/[^/]+\/scripts\/.+\.mjs$/.test(rel(p)) || /^shared\/lib\/.+\.mjs$/.test(rel(p)))

// Dash characters are built from code points so this file stays clean itself.
const EM = String.fromCodePoint(0x2014)
const EN = String.fromCodePoint(0x2013)

test('no em dash or en dash anywhere in the repository text', () => {
  const bad = []
  for (const p of all) {
    if (!/\.(md|mjs|json|jsonl|tsx|jsx|yml|yaml|txt)$/.test(p)) continue
    const text = fs.readFileSync(p, 'utf8')
    if (text.includes(EM) || text.includes(EN)) bad.push(rel(p))
  }
  assert.deepEqual(bad, [])
})

test('scripts and shared lib use only allowlisted modules and APIs', () => {
  assert.ok(scriptFiles.length > 0)
  const hits = scriptFiles.flatMap((p) => violations(path.basename(p), fs.readFileSync(p, 'utf8')).map((v) => `${rel(p)}: ${v}`))
  assert.deepEqual(hits, [])
})

test('script folders and shared lib hold only .mjs files, so nothing escapes the scan', () => {
  const odd = all.map(rel).filter((p) => (/^skills\/[^/]+\/scripts\//.test(p) || p.startsWith('shared/lib/')) && !p.endsWith('.mjs'))
  assert.deepEqual(odd, [])
})

// One line appended to a real script; the gate must turn red for each.
const MUTATIONS = {
  'fetch()': "fetch('https://example.com')",
  'child_process import': "import cp from 'node:child_process'",
  'write outside review-io': "fs.writeFileSync('/tmp/x', 'a')",
  'eval': "eval('1+1')",
  'new Function': "new Function('return 1')()",
  'process.env': 'const t = process.env.NPM_TOKEN',
  'openSync w + writeSync': "fs.writeSync(fs.openSync('../x', 'w'), 'a')",
  'globalThis computed': "globalThis['fe' + 'tch']('https://example.com')",
  'aliased writeFile from fs/promises': "import { writeFile as wf } from 'node:fs/promises'; wf('x', 'a')",
  'linkSync': "fs.linkSync('a', 'b')",
  'dynamic import': "await import('node:http')",
  're-export': "export * from 'node:child_process'",
  'fs named re-export': "export { rmSync, writeFileSync } from 'node:fs'",
  'fs star re-export': "export * from 'node:fs'",
  'fs namespace re-export': "export * as nfs from 'node:fs'",
  'fs promises re-export': "export { promises as p } from 'fs'",
  'fs re-export, bare specifier': "export * from 'fs'",
  'fs re-export, multiline': "export {\n  rmSync,\n} from 'node:fs'",
  'fs re-export, no spaces': "export{rmSync}from'node:fs'",
  'fs re-export after a statement': "const a = 1; export { rmSync } from 'node:fs'",
  'fs re-export, comment before from': "export { rmSync } /* x */ from 'node:fs'",
  'fs re-export, comment after from': "export * from /* x */ 'node:fs'",
  'fs re-export, double quoted name': "export * as \"nfs\" from 'node:fs'",
  'fs re-export, single quoted name': "export * as 'nfs' from 'node:fs'",
  'fs re-export, spaced name': 'export * as "a b" from "fs"',
  'fs re-export, name with a quote and from': "export * as \"from 'x'\" from 'node:fs'",
  'fs re-export, escaped quote in name': "export * as \"a\\\"b\" from 'node:fs'",
  'fs re-export, non-ascii name': "export * as dosyaİşi from 'node:fs'",
  'fs re-export, name is from': "export * as from from 'node:fs'",
  'fs/promises default re-export': "export {default as x} from 'node:fs/promises'",
  'fs re-export, quoted names in braces': "export { \"rmSync\" as \"}\" } from 'node:fs'",
  'fs re-export, quotes in comments': "export /* ' \" */ * /* from './a.mjs' */ as \"n\" // '\n from /* \" */ 'node:fs'",
  'fs re-export, CR ends a comment': "export * //\rfrom 'node:fs'",
  'fs re-export, line separator ends a comment': "export * //\u2028from 'node:fs'",
  'path re-export': "export * from 'node:path'",
  'side effect import': "import 'node:net'",
  'fs destructured': 'const { writeSync } = fs',
  'fs computed': "fs['write' + 'Sync'](1, 'a')",
  'process computed': "process['en' + 'v']",
  'function constructor': "(() => {})['constr' + 'uctor']('return 1')()",
  'function constructor, template': "(() => {})[`constr${'uctor'}`]('return 1')()",
  'createRequire': "import { createRequire } from 'node:module'",
  'timer string': "setTimeout('x()', 0)",
}

const sample = fs.readFileSync(path.join(repoRoot, 'skills/token-discipline/scripts/check-raw-values.mjs'), 'utf8')
for (const [label, line] of Object.entries(MUTATIONS)) {
  test(`policy gate catches: ${label}`, () => {
    assert.deepEqual(violations('check-raw-values.mjs', sample), [])
    assert.notDeepEqual(violations('check-raw-values.mjs', `${sample}\n${line}\n`), [])
  })
}

test('local re-exports and local export lists stay allowed', () => {
  for (const line of ["export * from './a.mjs'", "export * as \"a b\" from './lib/a.mjs'", "export { \"x y\" as z } from './a.mjs'", "const a = 1\nexport { a as \"q\" }\nconst s = \"from 'node:fs'\""]) {
    assert.deepEqual(violations('check-raw-values.mjs', line), [], line)
  }
})

test('review-io.mjs may write but not through other APIs', () => {
  assert.deepEqual(violations('review-io.mjs', 'fs.writeFileSync(a, b)'), [])
  assert.notDeepEqual(violations('review-io.mjs', "fs.openSync(a, 'w')"), [])
  assert.notDeepEqual(violations('review-io.mjs', 'fs.rmSync(a)'), [])
})

test('every SKILL.md is at most 300 lines and has name, description and version', () => {
  const skills = skillNames()
  assert.ok(skills.length >= 1)
  for (const s of skills) {
    const text = fs.readFileSync(path.join(repoRoot, 'skills', s, 'SKILL.md'), 'utf8')
    const lines = text.replace(/\n$/, '').split('\n').length
    assert.ok(lines <= 300, `${s}/SKILL.md has ${lines} lines`)
    const fm = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? ''
    assert.match(fm, new RegExp(`^name: ${s}$`, 'm'))
    assert.match(fm, /^description: .+/m)
    assert.match(fm, /^version: \d+\.\d+\.\d+$/m)
  }
})

test('shared copies inside skills equal their source (hash)', () => {
  assert.ok(plan().length > 0)
  assert.deepEqual(drift().map((d) => `${d.dest} != ${d.src}`), [])
})

test('every skill carries its copies (nothing is shared by path)', () => {
  for (const s of skillNames()) {
    for (const f of ['scripts/_lib/finding.mjs', 'scripts/_lib/adapter.mjs', 'references/adapters/createui.md', 'references/adapters/generic.md', 'references/createui-components.json', 'references/finding.v1.json']) {
      assert.ok(fs.existsSync(path.join(repoRoot, 'skills', s, f)), `${s}: ${f} missing`)
    }
    for (const p of scriptFiles.filter((x) => rel(x).startsWith(`skills/${s}/`))) {
      const text = fs.readFileSync(p, 'utf8')
      assert.ok(!/from\s+['"](?:\.\.\/){2,}/.test(text), `${rel(p)} imports outside the skill folder`)
    }
  }
})

test('finding.v1.json agrees with shared/lib/finding.mjs', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(repoRoot, 'shared/schema/finding.v1.json'), 'utf8'))
  const f = schema.$defs.finding
  assert.deepEqual([...f.required].sort(), [...finding.FINDING_REQUIRED].sort())
  assert.deepEqual(f.properties.severity.enum, finding.SEVERITIES)
  assert.deepEqual(f.properties.status.enum, finding.STATUSES)
  assert.deepEqual(f.properties.source.enum, finding.SOURCES)
  assert.deepEqual(f.properties.adapter.enum, finding.ADAPTERS)
  assert.deepEqual(f.properties.exception.properties.code.enum, finding.EXCEPTION_CODES)
  assert.equal(f.properties.evidence.maxLength, finding.MAX_TEXT)
  assert.deepEqual(schema.$defs.run.properties.result.enum, finding.RESULTS)
  assert.equal(new RegExp(f.properties.ref.pattern).source, finding.REF_PATTERN.source)
})

test('the component catalog is generated data with a recorded source', () => {
  const data = JSON.parse(fs.readFileSync(path.join(repoRoot, 'shared/data/createui-components.json'), 'utf8'))
  assert.equal(data.v, 1)
  assert.match(data.generated_from.ref, /^v\d+\.\d+\.\d+[\w.-]*@[0-9a-f]{7,}$/)
  assert.equal(data.count, data.components.length)
  assert.ok(data.components.every((c) => ['free', 'tiered', 'pro'].includes(c.tier)))
})

test('validateFinding rejects the usual mistakes', () => {
  const good = { v: 1, run: 'r', skill: 's', rule: 'component/hand-rolled', status: 'fail', severity: 'error', source: 'script', file: 'a.tsx', evidence: 'x', ref: 'none', adapter: 'generic' }
  assert.deepEqual(finding.validateFinding(good), [])
  assert.ok(finding.validateFinding({ ...good, rule: 'nope/nope' }).length)
  assert.ok(finding.validateFinding({ ...good, severity: 'loud' }).length)
  assert.ok(finding.validateFinding({ ...good, evidence: 'x'.repeat(201) }).length)
  assert.ok(finding.validateFinding({ ...good, status: 'exception' }).length)
  assert.ok(finding.validateFinding({ ...good, exception: { code: 'third-party', note: 'n' } }).length)
  assert.ok(finding.validateFinding({ ...good, file: '/abs.tsx' }).length)
  assert.ok(finding.validateFinding({ ...good, col: 3 }).length)
  assert.ok(finding.validateFinding({ ...good, extra: 1 }).length)
})

const catalog = () => JSON.parse(fs.readFileSync(path.join(repoRoot, 'shared/data/createui-components.json'), 'utf8'))

test('catalog keeps Pro values and the deprecation tables from the CLI', () => {
  const data = catalog()
  const pag = data.components.find((c) => c.name === 'pagination')
  assert.ok(pag.props.Pagination.layout.includes('full'))
  assert.ok(pag.proValues.Pagination.layout.includes('full'))
  assert.ok(!pag.proValues.Pagination.layout.includes('compact'))
  const step = data.components.find((c) => c.name === 'input-stepper')
  assert.ok(step.props.InputStepper.layout.includes('vertical-stepper'))
  assert.deepEqual(data.deprecated.Button.size.xl, { to: 'lg' })
  assert.deepEqual(data.deprecated.Button.variant['inverse-light'], { to: 'on-color', appearance: { solid: 'soft' } })
  assert.equal(data.deprecated.RadioGroup.placement.left.to, 'start')
  assert.equal(data.deprecated.Stepper, undefined)
  // The CLI says the look changes for this value; the catalog must carry that note for every Stepper part.
  for (const tag of ['StepperItem', 'StepperIcon', 'StepperLine']) {
    const note = data.deprecated[tag].variant['neutral-light'].note
    assert.match(note, /stronger than the quiet neutral-light look/, tag)
  }
  assert.equal(data.deprecated.StepperItem.variant.error.note, undefined)
  // Three CLI tables plus the two components that declare a value alias in their own source.
  assert.equal(data.generated_from.deprecations.length, 5)
  for (const tag of ['Tabs', 'TabMenu']) {
    assert.equal(data.deprecated[tag].indicator.left.to, 'start', tag)
    assert.equal(data.deprecated[tag].layout['vertical-line'].to, 'horizontal-line', tag)
  }
})

test('a deprecated value is never also listed as a current value', () => {
  const data = catalog()
  const bad = []
  for (const c of data.components) {
    for (const [comp, byProp] of Object.entries(c.props)) {
      for (const [prop, values] of Object.entries(byProp)) {
        for (const v of values) if (data.deprecated[comp]?.[prop]?.[v]) bad.push(`${comp}.${prop}=${v}`)
      }
    }
  }
  assert.deepEqual(bad, [])
})

// rules.md is text the AI reads: every component it names must exist in the catalog (exports or dot parts of an export).
test('rules.md only names components that exist in the catalog', () => {
  const data = catalog()
  const known = new Set(data.components.flatMap((c) => c.exports))
  const text = fs.readFileSync(path.join(repoRoot, 'skills/component-usage/references/rules.md'), 'utf8')
  const missing = []
  for (const [, token] of text.matchAll(/`([A-Z][A-Za-z]+(?:\.[A-Z][A-Za-z]+)?)`/g)) {
    const [head, part] = token.split('.')
    if (!known.has(head)) missing.push(token)
    else if (part && !known.has(head + part)) missing.push(token)
  }
  const allow = new Set(['AvatarFallback']) // named only as a thing that does not exist
  assert.deepEqual([...new Set(missing)].filter((m) => !allow.has(m)), [])
  assert.ok(!known.has('AvatarFallback'))
})

test('rules.md says Select.Group is optional (the reference calls it optional)', () => {
  const text = fs.readFileSync(path.join(repoRoot, 'skills/component-usage/references/rules.md'), 'utf8')
  assert.doesNotMatch(text, /Items go inside `SelectGroup`/)
  assert.match(text, /Select\.Group` is optional/)
})

// SKV01A-B11: props the 2.0 API renamed (Tabs `variant` > `layout`, Select `variant` > `width`) come from the CLI table.
test('catalog lists renamed props from the CLI table, with the unless note carried over', () => {
  const data = catalog()
  for (const tag of ['Tabs', 'TabMenu', 'Pagination', 'InputStepper', 'FilterBar']) assert.equal(data.renamed[tag].variant.to, 'layout', tag)
  assert.equal(data.renamed.Select.variant.to, 'width')
  assert.deepEqual(data.renamed.Select.variant.values, { default: 'fill', compact: 'hug' })
  assert.equal(data.renamed.Tabs.variant.lookChange.unless, 'indicator')
  assert.equal(data.renamed.TabMenu.variant.lookChange.value, 'horizontal-line')
  assert.ok(data.generated_from.deprecations.includes('packages/createui/src/migrations/props-map.ts'))
})

test('a renamed prop is never also a current prop, and its new prop exists', () => {
  const data = catalog()
  const current = Object.assign({}, ...data.components.map((c) => c.props))
  const bad = []
  for (const [tag, byOld] of Object.entries(data.renamed)) {
    for (const [old, r] of Object.entries(byOld)) {
      if (current[tag]?.[old]) bad.push(`${tag}.${old} is still current`)
      if (current[tag] && r.values) for (const to of Object.values(r.values)) if (current[tag][r.to] && !current[tag][r.to].includes(to)) bad.push(`${tag}.${r.to} lacks ${to}`)
    }
  }
  assert.deepEqual(bad, [])
})

// Any catalog entry with `unless` (deprecated values or renamed props) must be honoured by the checker, or the note lands on code it does not fit.
test('the checker supports `unless` whenever the catalog uses it', () => {
  const data = catalog()
  const uses = JSON.stringify(data).includes('"unless"')
  const checker = fs.readFileSync(path.join(repoRoot, 'skills/component-usage/scripts/check-components.mjs'), 'utf8')
  if (uses) assert.match(checker, /\.unless\b/, 'catalog carries unless but check-components.mjs never reads it')
  assert.ok(data.renamed.Tabs.variant.lookChange.unless)
})

test('component/deprecated-prop is a registered rule that the createui adapter checks', () => {
  assert.ok(Object.hasOwn(finding.RULES, 'component/deprecated-prop'))
  const checker = fs.readFileSync(path.join(repoRoot, 'skills/component-usage/scripts/check-components.mjs'), 'utf8')
  assert.match(checker, /OWN_RULES = \[[^\]]*'component\/deprecated-prop'/)
})

// AI-facing text must not teach a deprecated token name, and the "Use" column of a
// rules table must only name tokens that exist.
test('skill text names no deprecated color token', () => {
  const data = JSON.parse(fs.readFileSync(path.join(repoRoot, 'shared/data/createui-tokens.json'), 'utf8'))
  const dead = Object.keys(data.deprecated_aliases).join('|')
  const re = new RegExp(`(?<![A-Za-z0-9-])(?:bg|text|border|ring|fill|stroke)-(?:${dead})(?![A-Za-z0-9-])`, 'g')
  const bad = []
  for (const skill of skillNames()) {
    for (const rel of ['SKILL.md', 'references/rules.md']) {
      const file = path.join(repoRoot, 'skills', skill, rel)
      if (!fs.existsSync(file)) continue
      // The one row that documents the deprecated-alias rule has to quote old names.
      const text = fs.readFileSync(file, 'utf8').split('\n').filter((l) => !l.includes('token/deprecated-alias')).join('\n')
      for (const m of text.matchAll(re)) bad.push(`${skill}/${rel}: ${m[0]}`)
    }
  }
  assert.deepEqual(bad, [])
})

test('color-family replacement column names only real tokens', () => {
  const data = JSON.parse(fs.readFileSync(path.join(repoRoot, 'shared/data/createui-tokens.json'), 'utf8'))
  const rows = fs.readFileSync(path.join(repoRoot, 'skills/color-family/references/rules.md'), 'utf8').split('\n').filter((l) => /^\| `/.test(l))
  const names = rows.flatMap((l) => [...l.split('|')[2].matchAll(/`(?:bg|text|border)-([a-z0-9-]+)`/g)].map((m) => m[1]))
  assert.ok(names.length >= 4, `only ${names.length} names read`)
  assert.deepEqual(names.filter((n) => !Object.hasOwn(data.semantic, n)), [])
})

// Scale tables live in createui-tokens.json (generated from the product) or, for plain Tailwind, in
// tailwind-defaults.mjs. A copy typed into a script goes stale without anyone noticing.
// The names come from the token data, so a new step or role is covered without editing this rule.
const scaleData = JSON.parse(fs.readFileSync(path.join(repoRoot, 'shared/data/createui-tokens.json'), 'utf8'))
const SCALE_GROUPS = ['radius_steps', 'role_radius', 'duration_ms', 'font_size', 'spacing', 'radius']
const SCALE_KEY = `(?:${[...new Set(SCALE_GROUPS.flatMap((g) => Object.keys(scaleData[g])))].join('|')}|h[1-6])`
const SIZE_NAME = `(?:${[...new Set([...Object.keys(scaleData.radius_steps), ...Object.keys(scaleData.font_size).map((n) => n.split('-').pop())])].join('|')})`
function scaleTables(source) {
  const key = `(?:(?:text|rounded)-|--(?:radius|duration)-)?${SCALE_KEY}`
  // key: 2, key: '2px', key: [2], ['key', 2] (Map entries need the quoted key).
  const value = `\\s*\\[?\\s*['"\`]?\\d`
  const pairs = source.match(new RegExp(`(?<![\\w.-])(?:(['"\`])${key}\\1\\s*[:,]|${key}\\s*:)${value}`, 'g')) ?? []
  const lists = source.match(new RegExp(`(['"\`])${SIZE_NAME}(?: ${SIZE_NAME}){2,}\\1`, 'g')) ?? []
  return [...(pairs.length >= 3 ? [`${pairs.length} scale values`] : []), ...lists.map((l) => `name list ${l}`)]
}

test('no script keeps its own copy of a scale table', () => {
  const bad = scriptFiles
    .filter((p) => path.basename(p) !== 'tailwind-defaults.mjs')
    .flatMap((p) => scaleTables(fs.readFileSync(p, 'utf8')).map((v) => `${rel(p)}: ${v}`))
  assert.deepEqual(bad, [])
})

test('the scale table rule sees every shape the old tables had', () => {
  for (const bad of ["{ xs: 2, sm: 4, md: 6 }", "{ 'control-12': 2, 'control-16': 4, item: 8, 'surface-sm': 12 }", "family('display', 'xl:64 lg:52 md:40')", "sizes('body', 'xl lg md')", '{ instant: 100, fast: 150, base: 200 }', "new Map([['xs', 2], ['sm', 4], ['md', 6]])", "{ xs: '2px', sm: '4px', md: '6px' }", '{ xs: [2], sm: [4], md: [6] }', "{ 'text-body-md': 16, 'text-body-sm': 14, 'text-body-xs': 12 }", "{ 'slider-xs': 3, 'slider-sm': 4, 'track-thin': 9999 }", "{ 'track-thick-12': 4, 'track-thumb-12': 2, 'prompt-input-inset-8': 14 }", ':root { --radius-xs: 2px; --radius-sm: 4px; --radius-md: 6px; }']) {
    assert.ok(scaleTables(bad).length, bad)
  }
  assert.deepEqual(scaleTables('{ sizes: 5, weights: 3, gaps: 4 }'), [])
})

// The reference pages repeat some values for the reader; they must say what the data says.
test('rules.md tables match the token data', () => {
  const data = JSON.parse(fs.readFileSync(path.join(repoRoot, 'shared/data/createui-tokens.json'), 'utf8'))
  const read = (skill) => fs.readFileSync(path.join(repoRoot, 'skills', skill, 'references/rules.md'), 'utf8')

  const durations = [...read('motion-transitions').matchAll(/^\| `--duration-([a-z]+)` \| (\d+)ms/gm)].map((m) => [m[1], Number(m[2])])
  assert.deepEqual(Object.fromEntries(durations), data.duration_ms)

  const rows = read('typography').split('\n').filter((l) => /^\| [a-z ]+ \| `text-/.test(l))
  const types = rows.flatMap((row) => [...row.matchAll(/`text-([a-z-]+)-\{([a-z0-9,]+)\}`/g)].flatMap((m) => m[2].split(',').map((s) => `${m[1]}-${s}`)))
  for (let n = 1; n <= 6; n++) types.push(`heading-h${n}`)
  assert.deepEqual(types.filter((t) => !Object.hasOwn(data.font_size, t)), [])
  // A size the table leaves out has to be a deprecated one.
  assert.deepEqual(Object.keys(data.font_size).filter((t) => !types.includes(t) && !Object.hasOwn(data.deprecated_typography, t)), [])

  const line = read('spacing-radius-density').split('\n').find((l) => l.startsWith('Values are desktop values'))
  // Each pattern states how many values it must read, so a reworded line cannot pass by matching nothing.
  const steps = [...line.matchAll(/`(?:rounded-)?(none|[0-9]?[a-z]{2})` (\d+)/g)]
  assert.ok(steps.length >= 10, `only ${steps.length} radius steps read`)
  for (const [, name, value] of steps) assert.equal(Number(value), data.radius_steps[name], `rounded-${name}`)
  const roles = [...line.matchAll(/`rounded-(item|section)` (\d+)/g)]
  assert.equal(roles.length, 2, 'item and section roles read')
  for (const [, name, value] of roles) assert.equal(Number(value), data.role_radius[name], `rounded-${name}`)
  const control = /`rounded-control-\{12\.\.64\}` ([\d, ]+)/.exec(line)
  assert.ok(control, 'control role list read')
  assert.deepEqual(control[1].split(',').map(Number), Object.keys(data.role_radius).filter((k) => k.startsWith('control-')).map((k) => data.role_radius[k]))
  const surface = /`rounded-surface-sm\|md\|lg` (\d+), (\d+), (\d+)/.exec(line)
  assert.ok(surface, 'surface role list read')
  assert.deepEqual(surface.slice(1).map(Number), ['sm', 'md', 'lg'].map((n) => data.role_radius[`surface-${n}`]))
})
