#!/usr/bin/env node
// component-usage check: no LLM, no network, no subprocess, writes only under .design-review/.
//   node scripts/check-components.mjs [--root .] [--files <path...>] [--adapter auto|createui|generic] [--run <id>] [--format jsonl|text]
// Exit: 0 no error, 1 error finding, 2 usage or schema error, 3 cannot judge (no design system found).
import fs from 'node:fs'
import path from 'node:path'
import { buildSystem, detect, listComponentNames, loadCatalog } from './_lib/adapter.mjs'
import { applyExceptions } from './_lib/exceptions.mjs'
import { RULES, SCHEMA_VERSION, clip, compareFindings, serialize, validateFinding, validateRun } from './_lib/finding.mjs'
import { attr, findTags, lineStarts, position } from './_lib/jsx.mjs'
import { appendLines, assertReviewDir, readGitHead, writeJson } from './_lib/review-io.mjs'
import { insideRoot, walkFiles } from './_lib/walk.mjs'

const SKILL = 'component-usage'
const SKILL_VERSION = '0.1.0'
const OWN_RULES = ['component/hand-rolled', 'component/not-installed', 'component/unknown-prop-value', 'component/deprecated-prop-value', 'component/deprecated-prop']
const CHECKED = { createui: OWN_RULES, generic: ['component/hand-rolled'], none: [] }

// ---- arguments -------------------------------------------------------------
function parseArgs(argv) {
  const o = { root: '.', files: [], adapter: 'auto', run: null, format: 'jsonl' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--files') {
      while (argv[i + 1] && !argv[i + 1].startsWith('--')) o.files.push(argv[++i])
    } else if (['--root', '--adapter', '--run', '--format'].includes(a) && argv[i + 1] !== undefined) o[a.slice(2)] = argv[++i]
    else return { error: `bad argument: ${a}` }
  }
  if (!['auto', 'createui', 'generic'].includes(o.adapter)) return { error: `bad --adapter: ${o.adapter}` }
  if (!['jsonl', 'text'].includes(o.format)) return { error: `bad --format: ${o.format}` }
  return { opts: o }
}

// ---- hand-rolled patterns ---------------------------------------------------
const ROLE_USE = { tablist: 'tabs', switch: 'switch', dialog: 'modal', alertdialog: 'modal', progressbar: 'progress' }
const TAG_USE = { button: 'button', select: 'select', textarea: 'textarea', table: 'table', hr: 'separator' }
const INPUT_SKIP = new Set(['hidden', 'file', 'image', 'submit', 'reset', 'button', 'range', 'color'])

function handRolledSignals(tag) {
  const signals = []
  const role = attr(tag, 'role')
  if (role?.literal && Object.hasOwn(ROLE_USE, role.value)) signals.push({ use: ROLE_USE[role.value], text: `role="${role.value}"`, offset: role.offset })
  if (Object.hasOwn(TAG_USE, tag.name)) signals.push({ use: TAG_USE[tag.name], text: `<${tag.name}>`, offset: tag.start })
  if (tag.name === 'input') {
    const type = attr(tag, 'type')
    const t = type?.literal ? type.value : 'text'
    if (!INPUT_SKIP.has(t)) signals.push({ use: t === 'checkbox' ? 'checkbox' : t === 'radio' ? 'radio' : 'input', text: type?.literal ? `<input type="${t}">` : '<input>', offset: tag.start })
  }
  return signals
}

const pascal = (kebab) => kebab.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('')

// ---- per-file analysis ------------------------------------------------------
function analyzeFile({ file, text, adapter, catalog, uiInfo, base }) {
  const out = []
  const starts = lineStarts(text)
  const tags = findTags(text)
  const catalogByName = new Map(catalog.components.map((c) => [c.name, c]))
  const push = (f, offset) => out.push({ ...base, status: 'fail', source: 'script', file, ...position(starts, offset), ...f })

  // component/hand-rolled
  for (const tag of tags) {
    for (const s of handRolledSignals(tag)) {
      if (adapter === 'createui') {
        const c = catalogByName.get(s.use)
        push({ rule: 'component/hand-rolled', severity: c?.tier === 'pro' ? 'warn' : 'error', evidence: s.text, expected: `${pascal(s.use)} (${c?.tier ?? 'free'}); npx @create-ui/cli add ${s.use}`, ref: RULES['component/hand-rolled'].refs.createui }, s.offset)
      } else if (adapter === 'generic' && uiInfo.names.includes(s.use)) {
        push({ rule: 'component/hand-rolled', severity: 'warn', evidence: s.text, expected: `The project's own ${pascal(s.use)} (${uiInfo.dir}/${s.use})`, ref: 'none' }, s.offset)
      }
    }
  }
  if (adapter !== 'createui') return out

  // component/not-installed + names imported from the library (used by unknown-prop-value)
  const imported = new Set()
  const importRe = /import\s+([^;]*?)\s+from\s+(["'])([^"']+)\2/g
  let m
  while ((m = importRe.exec(text))) {
    const spec = m[3]
    if (!(spec === uiInfo.alias || spec.startsWith(uiInfo.alias + '/'))) continue
    const name = spec.slice(uiInfo.alias.length + 1).split('/')[0].replace(/\.(tsx|jsx|ts|js)$/, '')
    if (!name) continue
    const specOffset = m.index + m[0].lastIndexOf(spec)
    if (!uiInfo.names.includes(name)) {
      push({ rule: 'component/not-installed', severity: 'error', evidence: clip(`from "${spec}"`), expected: `npx @create-ui/cli add ${name}`, ref: RULES['component/not-installed'].refs.createui }, specOffset)
    }
    const named = /\{([^}]*)\}/.exec(m[1])
    if (named) for (const part of named[1].split(',')) {
      const nm = part.trim().split(/\s+as\s+/).pop().trim()
      if (nm) imported.add(nm)
    }
  }

  // component/unknown-prop-value (error) and component/deprecated-prop-value (warn: still works, replacement known)
  const index = catalogIndex(catalog)
  for (const tag of tags) {
    if (!imported.has(tag.name)) continue
    const enums = index.props[tag.name] ?? null
    for (const a of tag.attrs) {
      if (!a.literal) continue
      const allowed = enums?.[a.name]
      if (allowed?.includes(a.value)) continue
      const dep = index.deprecated[tag.name]?.[a.name]?.[a.value]
      if (dep) {
        push({ rule: 'component/deprecated-prop-value', severity: 'warn', evidence: clip(`${tag.name} ${a.name}="${a.value}"`), expected: clip(deprecatedExpected(a, dep, tag)), ref: RULES['component/deprecated-prop-value'].refs.createui }, a.valueOffset)
      } else if (allowed) {
        const pro = index.pro[tag.name]?.[a.name] ?? []
        push({ rule: 'component/unknown-prop-value', severity: 'error', evidence: clip(`${tag.name} ${a.name}="${a.value}"`), expected: clip(`${a.name}: ${allowed.map((v) => (pro.includes(v) ? `${v} (pro)` : v)).join(' | ')}`), ref: RULES['component/unknown-prop-value'].refs.createui }, a.valueOffset)
      }
    }
  }

  // component/deprecated-prop: a prop the 2.0 API renamed (Tabs `variant` > `layout`, Select `variant` > `width`); warn, still works.
  for (const tag of tags) {
    if (!imported.has(tag.name.split('.')[0])) continue
    for (const a of tag.attrs) {
      const ren = index.renamed[tag.name]?.[a.name]
      if (!ren || index.props[tag.name]?.[a.name]) continue
      push({ rule: 'component/deprecated-prop', severity: 'warn', evidence: clip(a.literal ? `${tag.name} ${a.name}="${a.value}"` : `${tag.name} ${a.name}`), expected: clip(renamedExpected(a, ren, tag, index.props[tag.name]?.[ren.to], index.deprecated[tag.name]?.[ren.to])), ref: RULES['component/deprecated-prop'].refs.createui }, a.offset)
    }
  }
  return out
}

// Names the new prop; gives a value only on an exact match (the CLI value map, or the same value is a current value of the new prop).
// `kept` are old values the new prop still accepts (layout="vertical-line"): the old look survives the rename.
function renamedExpected(a, ren, tag, newValues, kept) {
  const head = `${a.name} was renamed to ${ren.to}`
  if (!a.literal) return `${ren.to} (${head}); the value is not a literal, check it against the ${ren.to} values`
  const mapped = ren.values && Object.hasOwn(ren.values, a.value) ? ren.values[a.value] : null
  const exact = mapped ?? (newValues?.includes(a.value) || (kept && Object.hasOwn(kept, a.value)) ? a.value : null)
  // A kept value that is itself deprecated (layout="vertical-line"): pass on its advice instead of proposing it.
  const stale = exact && kept && Object.hasOwn(kept, exact) ? kept[exact] : null
  if (stale?.note && noteApplies(stale, tag)) return `${ren.to} (${head}); "${exact}" is deprecated, ${stale.note}`
  let text
  if (exact) text = `${ren.to}="${exact}" (${head})`
  else text = `${ren.to} (${head}); "${a.value}" is not a ${ren.to} value${newValues ? `, use ${newValues.join(' | ')}` : ''}`
  if (exact && ren.lookChange && ren.lookChange.value === a.value && noteApplies(ren.lookChange, tag)) text += `; ${ren.lookChange.note}`
  return text
}

// The replacement text comes from the catalog (generated from the CLI deprecation tables).
// A catalog entry with `unless` carries its note only while the element does not set that prop.
const noteApplies = (entry, tag) => !entry.unless || !tag.attrs.some((x) => x.name === entry.unless)

function deprecatedExpected(a, dep, tag) {
  const note = dep.note && noteApplies(dep, tag) ? dep.note : null
  if (dep.keep) return `${a.name}="${a.value}" still works and has no safe automatic replacement; ${note ?? 'no note applies here'}`
  if (dep.bare) return `${dep.to} (boolean prop, no value); ${a.name}="${a.value}" is deprecated`
  const parts = [`${a.name}: ${dep.to}`]
  for (const [from, to] of Object.entries(dep.appearance ?? {})) parts.push(`appearance: ${to} when appearance is ${from} or unset`)
  let text = parts.join(', ') + ` (${a.value} is deprecated)`
  if (note) text += `; ${note}`
  return text
}

// Per-tag lookups built once per catalog: free+pro enum values, which values are Pro only, deprecated values.
const indexCache = new Map()
function catalogIndex(catalog) {
  if (!indexCache.has(catalog)) {
    const props = {}
    const pro = {}
    for (const c of catalog.components) {
      for (const [comp, byProp] of Object.entries(c.props)) props[comp] = byProp
      for (const [comp, byProp] of Object.entries(c.proValues ?? {})) pro[comp] = byProp
    }
    indexCache.set(catalog, { props, pro, deprecated: catalog.deprecated ?? {}, renamed: catalog.renamed ?? {} })
  }
  return indexCache.get(catalog)
}

// ---- main -------------------------------------------------------------------
function main(argv) {
  const { opts, error } = parseArgs(argv)
  if (error) {
    console.error(`${SKILL}: ${error}`)
    return 2
  }
  const root = path.resolve(opts.root)
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.error(`${SKILL}: root is not a directory: ${root}`)
    return 2
  }
  const catalog = loadCatalog(new URL('../references/createui-components.json', import.meta.url))
  const det = detect(root, opts.adapter)
  const system = buildSystem(root, det, catalog)
  for (const f of opts.files) {
    const rel = path.relative(root, path.resolve(root, f))
    if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(path.resolve(root, f)) || !insideRoot(root, path.resolve(root, f))) {
      console.error(`${SKILL}: --files path not found or outside the project: ${f} (nothing was checked)`)
      return 2
    }
  }
  assertReviewDir(root)
  const started = new Date().toISOString()
  const run = opts.run ?? `r-${started.slice(0, 10).replace(/-/g, '')}-${started.slice(11, 19).replace(/:/g, '')}-${SKILL.slice(0, 1)}1`
  const header = { v: SCHEMA_VERSION, run, skill: SKILL, skill_version: SKILL_VERSION, adapter: det.adapter, started, git_head: readGitHead(root), dirty: null, files_scanned: 0, rules_checked: CHECKED[det.adapter], result: 'pass', exit: 0 }
  writeJson(root, 'system.json', system)

  if (det.adapter === 'none') {
    header.result = 'skipped'
    header.exit = 3
    return finish(root, header, [], opts.format, 'no design system found (no components.json, @create-ui package, React dependency or DESIGN.md)')
  }

  const uiInfo = { alias: det.ui_alias, dir: det.ui_dir ?? '', names: det.ui_dir ? listComponentNames(path.join(root, det.ui_dir)) : [] }
  const { files, truncated } = walkFiles(root, { exts: ['.tsx', '.jsx'], only: opts.files })
  if (truncated) console.error(`${SKILL}: more than 5000 files; only the first 5000 were scanned`)
  const base = { v: SCHEMA_VERSION, run, skill: SKILL, adapter: det.adapter }
  const findings = []
  let scanned = 0
  for (const file of files) {
    // The library's own component sources are implementations, not usages.
    if (det.ui_dir && (file === det.ui_dir || file.startsWith(det.ui_dir + '/'))) continue
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    scanned++
    const own = analyzeFile({ file, text, adapter: det.adapter, catalog, uiInfo, base })
    const meta = applyExceptions({ file, text, findings: own, ownRules: CHECKED[det.adapter], base: { ...base, ref: 'none' } })
    findings.push(...own, ...meta)
  }
  header.files_scanned = scanned
  if (opts.files.length && scanned === 0) {
    header.result = 'skipped'
    header.exit = 3
    return finish(root, header, [], opts.format, `--files matched no scannable file (${opts.files.join(' ')}); nothing was checked`)
  }
  findings.sort(compareFindings)
  const hasError = findings.some((f) => f.status === 'fail' && f.severity === 'error')
  const hasWarn = findings.some((f) => f.status === 'fail' && f.severity === 'warn')
  header.exit = hasError ? 1 : 0
  header.result = hasError ? 'fail' : hasWarn ? 'warn' : 'pass'
  return finish(root, header, findings, opts.format)
}

function finish(root, header, findings, format, note) {
  for (const f of findings) {
    const errs = validateFinding(f)
    if (errs.length) {
      console.error(`${SKILL}: internal error, invalid finding: ${errs.join('; ')}`)
      return 2
    }
  }
  const herr = validateRun(header)
  if (herr.length) {
    console.error(`${SKILL}: internal error, invalid run header: ${herr.join('; ')}`)
    return 2
  }
  appendLines(root, 'findings.jsonl', findings.map(serialize))
  appendLines(root, 'runs.jsonl', [JSON.stringify(header)])
  const count = (sev) => findings.filter((f) => f.status === 'fail' && f.severity === sev).length
  if (format === 'text') {
    for (const f of findings) console.log(`${f.file}:${f.line ?? 0}:${f.col ?? 0} ${f.status === 'exception' ? 'exception' : f.severity} ${f.rule} ${f.evidence}${f.expected ? ` -> ${f.expected}` : ''}`)
  }
  if (header.exit === 3) console.log(`${SKILL}: skipped, ${note}`)
  else console.log(`${SKILL}: ${count('error')} error, ${count('warn')} warn, ${findings.filter((f) => f.status === 'exception').length} exception, ${header.files_scanned} files`)
  return header.exit
}

let code
try {
  code = main(process.argv.slice(2))
} catch (e) {
  console.error(`${SKILL}: ${e.message}`)
  code = 2
}
process.exit(code)
