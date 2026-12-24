#!/usr/bin/env node
// figma-parity check: compares saved Figma exports with code. No model, no network, no subprocess,
// writes only under .design-review/.
//   node scripts/check-figma-parity.mjs [--root .] [--exports figma-parity] [--files <code path...>] [--adapter auto|createui|generic] [--run <id>] [--format jsonl|text]
// Exit: 0 no error finding, 1 error finding, 2 usage or input error, 3 nothing was compared.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSystem, detect, detectTokenSource, loadCatalog } from './_lib/adapter.mjs'
import { applyExceptions } from './_lib/exceptions.mjs'
import { RULES, SCHEMA_VERSION, clip, compareFindings, serialize, validateFinding, validateRun } from './_lib/finding.mjs'
import { appendLines, assertReviewDir, readGitHead, writeJson } from './_lib/review-io.mjs'
import { lineStarts, position } from './_lib/jsx.mjs'
import { insideRoot, walkFiles } from './_lib/walk.mjs'
import { PARITY_RULES, SKILL } from './rules.mjs'
import { makeResolver, readClasses, readVariables } from './values.mjs'
import { codeVariants, connectEnums, connectPart, figmaVariants, norm } from './variants.mjs'

const SKILL_VERSION = '0.1.0'
const MAX_INPUT_BYTES = 1024 * 1024
const CONNECT_FILE = /\.figma\.(tsx|ts|jsx|js)$/
// Figma properties that are interaction states or on/off switches; CSS and booleans express them.
const STATE_PROPS = new Set(['state', 'interaction'])
const SWITCH = new Set(['true', 'false', 'on', 'off', 'yes', 'no'])

const SNIPPET_HINT = 'A component with Code Connect returns only a snippet: call get_design_context with disableCodeConnect: true'

function parseArgs(argv) {
  const o = { root: '.', exports: 'figma-parity', files: [], adapter: 'auto', run: null, format: 'jsonl' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--files') {
      while (argv[i + 1] && !argv[i + 1].startsWith('--')) o.files.push(argv[++i])
    } else if (['--root', '--exports', '--adapter', '--run', '--format'].includes(a) && argv[i + 1] !== undefined) o[a.slice(2)] = argv[++i]
    else return { error: `bad argument: ${a}` }
  }
  if (!['auto', 'createui', 'generic'].includes(o.adapter)) return { error: `bad --adapter: ${o.adapter}` }
  if (!['jsonl', 'text'].includes(o.format)) return { error: `bad --format: ${o.format}` }
  return { opts: o }
}

// A regular file inside the project, or an error. Paths come from manifests, so they are not trusted.
function readInside(root, rel) {
  if (typeof rel !== 'string' || rel === '') throw new Error(`bad path in export manifest: ${rel}`)
  const abs = path.resolve(root, rel)
  const out = path.relative(root, abs)
  const bad = () => new Error(`not a file inside the project: ${rel}`)
  if (out.startsWith('..') || path.isAbsolute(out) || !fs.existsSync(abs)) throw bad()
  const st = fs.lstatSync(abs)
  if (!st.isFile() || st.size > MAX_INPUT_BYTES || !insideRoot(root, abs)) throw bad()
  return { file: out.split(path.sep).join('/'), text: fs.readFileSync(abs, 'utf8') }
}

function parseJson(src) {
  let v
  try {
    v = JSON.parse(src.text)
  } catch {
    throw new Error(`${src.file} is not valid JSON`)
  }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${src.file} must hold a JSON object`)
  return v
}

// A manifest is any *.json in the exports folder that has a "code" list.
function loadManifests(root, opts) {
  const dir = path.resolve(root, opts.exports)
  if (!fs.existsSync(dir)) return []
  const out = []
  for (const file of walkFiles(root, { exts: ['.json'], only: [opts.exports] }).files) {
    const m = parseJson(readInside(root, file))
    if (!Array.isArray(m.code)) continue
    if (!m.code.length || (!m.context && !m.variables && !m.metadata)) throw new Error(`${file}: needs a non-empty "code" list and at least one of "context", "variables", "metadata"`)
    const code = m.code.map((c) => readInside(root, c))
    if (opts.files.length && !code.some((c) => opts.files.some((f) => path.resolve(root, f) === path.resolve(root, c.file)))) continue
    const mode = m.mode === 'dark' ? 'dark' : 'light'
    out.push({
      name: String(m.component ?? path.basename(file, '.json')),
      mode,
      code,
      context: m.context ? readInside(root, m.context).text : null,
      variables: m.variables ? parseJson(readInside(root, m.variables)) : null,
      metadata: m.metadata ? readInside(root, m.metadata).text : null,
    })
  }
  return out
}

// Values the Figma export uses, one entry per kind, group and value. A named variable wins over a bare value.
function figmaItems(manifest, resolver) {
  const seen = new Map()
  const add = (it) => {
    const value = it.values[0]
    if (value === undefined || value === 0) return
    const same = [...seen.values()].find((s) => s.kind === it.kind && s.value === value && (s.group === it.group || !it.group || !s.group))
    if (same) {
      same.variable ??= it.variable
      same.group ??= it.group
      return
    }
    seen.set(`${it.kind}|${it.group}|${value}`, { kind: it.kind, group: it.group, value, variable: it.variable })
  }
  if (manifest.context) for (const it of readClasses(manifest.context, resolver)) add(it)
  if (manifest.variables) for (const it of readVariables(manifest.variables)) add(it)
  return [...seen.values()]
}

const unit = (kind, v) => (kind === 'color' ? v : `${v}px`)
const label = (f) => `${f.group ?? f.kind} ${unit(f.kind, f.value)}${f.variable ? ` (${f.variable})` : ''}`

// Value and token differences for one manifest. `push(rule, severity, src, offset, evidence, expected)`.
// Returns how many Figma values were compared, and whether the design context held any.
function compareValues(manifest, resolver, push) {
  const fromContext = manifest.context ? readClasses(manifest.context, resolver).some((it) => it.values.length && it.values[0] !== 0) : false
  if (!manifest.context && !manifest.variables) return { count: 0, fromContext }
  const code = manifest.code.flatMap((src) => readClasses(src.text, resolver).map((it) => ({ ...it, src })))
  const figma = figmaItems(manifest, resolver)
  const sameGroup = (c, f) => c.kind === f.kind && (!f.group || c.group === f.group || (f.group === 'icon' && c.group === 'text'))
  for (const f of figma) {
    const rule = `parity/${f.kind}`
    const pool = code.filter((c) => sameGroup(c, f))
    const hits = pool.filter((c) => c.values.includes(f.value))
    if (hits.length) {
      const hard = f.variable ? hits.find((c) => c.raw) : null
      if (hard && hits.every((c) => c.raw)) push('parity/unbound-value', 'warn', hard.src, hard.offset, `${hard.cls} hardcodes ${unit(f.kind, f.value)}; Figma binds ${f.variable}`, `Use the token class for ${f.variable}`)
      continue
    }
    if (f.kind === 'color') {
      // Only a group with nothing but unresolved classes is uncertain; a resolved color that differs stays an error.
      const unknown = pool.find((c) => c.values.length === 0)
      const unsure = Boolean(unknown) && pool.every((c) => c.values.length === 0)
      const near = unsure ? unknown : pool.find((c) => c.values.length)
      push(rule, unsure ? 'warn' : 'error', near?.src ?? manifest.code[0], near?.offset ?? 0,
        `${manifest.name}: Figma ${label(f)} has no match in code${unknown ? `; ${unknown.cls} could not be resolved` : ''}`, label(f))
      continue
    }
    let near = null
    for (const c of pool) for (const v of c.values) if (!near || Math.abs(v - f.value) < Math.abs(near.v - f.value)) near = { c, v }
    push(rule, 'error', near?.c.src ?? manifest.code[0], near?.c.offset ?? 0,
      `${manifest.name}: Figma ${label(f)}; ${near ? `nearest code value ${near.c.cls} = ${near.v}px, diff ${Math.abs(near.v - f.value)}px` : `code has no ${f.group ?? f.kind} class`}`, label(f))
  }
  // Without values from the design context only the variables are known, so "not in Figma" cannot be claimed.
  if (!fromContext) return { count: figma.length, fromContext }
  for (const c of code) {
    if (c.kind === 'color' || c.values.every((v) => v === 0)) continue
    if (figma.some((f) => sameGroup(c, f) && c.values.includes(f.value))) continue
    push(`parity/${c.kind}`, 'info', c.src, c.offset, `${manifest.name}: ${c.cls} = ${c.values.join('/')}px is not in the Figma export`)
  }
  return { count: figma.length, fromContext }
}

// Returns whether any Figma variant property was checked.
function compareVariants(manifest, connects, push) {
  const figma = manifest.metadata ? figmaVariants(manifest.metadata) : new Map()
  const code = new Map()
  for (const src of manifest.code) for (const [k, v] of codeVariants(src.text)) if (!code.has(k)) code.set(k, { ...v, src })

  const mine = connects.flatMap((c) => {
    const part = connectPart(c.file, c.text, manifest.name, manifest.code.map((x) => x.file))
    return part === null ? [] : [{ ...c, part }]
  })
  if (connects.length && !mine.length) push('parity/code-connect', 'warn', manifest.code[0], 0, `${manifest.name}: the project uses Code Connect but no *.figma file covers this component`, 'Add a figma.connect file')

  const mapped = new Map()
  let checked = false
  for (const src of mine) {
    for (const e of connectEnums(src.part)) {
      const figmaProp = [...figma.keys()].find((k) => norm(k) === norm(e.figmaProp))
      if (manifest.metadata && !figmaProp) {
        push('parity/code-connect', 'error', src, e.offset, `figma.enum("${e.figmaProp}") names a property the Figma export does not have`, [...figma.keys()].join(', '))
        continue
      }
      if (figmaProp) checked = true
      mapped.set(norm(e.figmaProp), new Set([...(mapped.get(norm(e.figmaProp)) ?? []), ...e.map.map(([k]) => norm(k))]))
      const target = e.prop ? code.get(norm(e.prop)) : null
      for (const [key, value] of e.map) {
        if (figmaProp && ![...figma.get(figmaProp)].some((v) => norm(v) === norm(key))) push('parity/code-connect', 'error', src, e.offset, `Code Connect maps ${e.figmaProp}=${key}, which the Figma export does not have`, [...figma.get(figmaProp)].join(', '))
        if (target && value !== null && !target.values.has(norm(value))) push('parity/code-connect', 'error', src, e.offset, `Code Connect maps ${e.figmaProp}=${key} to ${e.prop}="${value}", which the code does not accept`, [...target.values].join(', '))
      }
    }
  }

  for (const [prop, values] of figma) {
    const key = norm(prop)
    if (STATE_PROPS.has(key) || [...values].every((v) => SWITCH.has(v.toLowerCase()))) continue
    checked = true
    const connected = mapped.get(key)
    if (connected) {
      for (const v of values) if (!connected.has(norm(v))) push('parity/variant', 'error', manifest.code[0], 0, `${manifest.name}: Figma ${prop}=${v} is not mapped in Code Connect`, `Map ${prop}=${v}`)
      continue
    }
    const have = code.get(key)
    if (!have) {
      push('parity/variant', 'warn', manifest.code[0], 0, `${manifest.name}: Figma property ${prop} (${[...values].join(', ')}) has no cva variant or string union of the same name`, `prop ${prop}`)
      continue
    }
    for (const v of values) if (!have.values.has(norm(v))) push('parity/variant', 'error', have.src, have.offset, `${manifest.name}: Figma ${prop}=${v} is missing in code (code has ${[...have.values].join(', ')})`, `${prop}=${v}`)
  }
  return checked
}

function main(argv) {
  const { opts, error } = parseArgs(argv)
  if (error) {
    console.error(`${SKILL}: ${error}`)
    return 2
  }
  const root = path.resolve(opts.root)
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.error(`${SKILL}: --root is not a directory: ${opts.root}`)
    return 2
  }
  for (const f of opts.files) {
    const abs = path.resolve(root, f)
    const rel = path.relative(root, abs)
    if (rel.startsWith('..') || path.isAbsolute(rel) || (fs.existsSync(abs) && !insideRoot(root, abs))) {
      console.error(`${SKILL}: --files path is outside the project: ${f}`)
      return 2
    }
  }
  const refs = (name) => fileURLToPath(new URL(`../references/${name}`, import.meta.url))
  const det = detect(root, opts.adapter)
  const system = buildSystem(root, det, loadCatalog(new URL('../references/createui-components.json', import.meta.url)))
  assertReviewDir(root)
  const manifests = det.adapter === 'none' ? [] : loadManifests(root, opts)
  const started = new Date().toISOString()
  const run = opts.run ?? `r-${started.slice(0, 10).replace(/-/g, '')}-${started.slice(11, 19).replace(/:/g, '')}-f1`
  const header = { v: SCHEMA_VERSION, run, skill: SKILL, skill_version: SKILL_VERSION, adapter: det.adapter, started, git_head: readGitHead(root), dirty: null, files_scanned: 0, rules_checked: [], result: 'skipped', exit: 3 }

  if (!manifests.length) {
    writeJson(root, 'system.json', system)
    const why = det.adapter === 'none' ? 'no design system found (no components.json, @create-ui package, React dependency or DESIGN.md)' : `no export manifest in ${opts.exports}/${opts.files.length ? ' for the given --files' : ''}`
    return finish(root, header, [], opts.format, why)
  }

  const data = det.adapter === 'createui' ? JSON.parse(fs.readFileSync(refs('createui-tokens.json'), 'utf8')) : null
  const { css } = detectTokenSource(root)
  const connects = walkFiles(root, { exts: ['.tsx', '.ts', '.jsx', '.js'] }).files.filter((f) => CONNECT_FILE.test(f)).map((f) => readInside(root, f))
  const base = { v: SCHEMA_VERSION, run, skill: SKILL, adapter: det.adapter }
  const findings = []
  const sources = new Map()
  const seen = new Set()
  const push = (rule, severity, src, offset, evidence, expected) => {
    sources.set(src.file, src)
    const f = { ...base, rule, status: 'fail', severity, source: 'script', file: src.file, ...position(lineStarts(src.text), offset), evidence: clip(evidence), ref: RULES[rule].refs[det.adapter] }
    if (expected !== undefined) f.expected = clip(expected)
    const id = serialize(f)
    if (!seen.has(id)) findings.push(f)
    seen.add(id)
  }
  // An export that gave no value and no variant property was not compared, and must not count as passed.
  const compared = []
  const unread = []
  for (const manifest of manifests) {
    for (const src of manifest.code) sources.set(src.file, src)
    const values = compareValues(manifest, makeResolver({ adapter: det.adapter, data, css, mode: manifest.mode }), push)
    const variants = compareVariants(manifest, connects, push)
    if (!values.count && !variants) unread.push(manifest)
    else compared.push(manifest)
    if (manifest.context && !values.fromContext) push('parity/export', 'warn', manifest.code[0], 0, `${manifest.name}: the design context holds no spacing, radius or color value. ${SNIPPET_HINT}`)
    else if (!values.count && !variants) push('parity/export', 'warn', manifest.code[0], 0, `${manifest.name}: no Figma value or variant property could be read from the export`)
  }
  if (!compared.length) {
    writeJson(root, 'system.json', system)
    return finish(root, header, [], opts.format, `no Figma value or variant property could be read from ${unread.map((m) => m.name).join(', ')}. ${SNIPPET_HINT}`)
  }
  for (const { file, text } of sources.values()) {
    const own = findings.filter((f) => f.file === file)
    findings.push(...applyExceptions({ file, text, findings: own, ownRules: PARITY_RULES, base: { ...base, ref: 'none' } }))
  }
  writeJson(root, 'system.json', system)
  findings.sort(compareFindings)
  const has = (severity) => findings.some((f) => f.status === 'fail' && f.severity === severity)
  header.files_scanned = new Set(compared.flatMap((m) => m.code.map((c) => c.file))).size
  header.rules_checked = PARITY_RULES
  header.exit = has('error') ? 1 : 0
  header.result = has('error') ? 'fail' : has('warn') ? 'warn' : 'pass'
  return finish(root, header, findings, opts.format, null, `${compared.length} export${compared.length === 1 ? '' : 's'} compared${unread.length ? `, ${unread.length} not compared` : ''}`)
}

function finish(root, header, findings, format, skipNote, extra = '') {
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
    for (const f of findings) console.log(`${f.file}:${f.line ?? 0}:${f.col ?? 0} ${f.status === 'exception' ? 'exception' : f.severity} ${f.rule} ${f.evidence}`)
  }
  if (header.exit === 3) console.log(`${SKILL}: skipped, ${skipNote}`)
  else console.log(`${SKILL}: ${count('error')} error, ${count('warn')} warn, ${count('info')} info, ${findings.filter((f) => f.status === 'exception').length} exception, ${header.files_scanned} files (${extra})`)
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
