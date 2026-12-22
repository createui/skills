#!/usr/bin/env node
// color-family check: no LLM, no network, no subprocess, writes only under .design-review/.
//   node scripts/check-color-family.mjs [--root .] [--files <path...>] [--adapter auto|createui|generic] [--run <id>] [--format jsonl|text]
// Exit: 0 no error, 1 error finding, 2 usage or schema error, 3 not checked (not a Create UI project, or nothing to scan).
import fs from 'node:fs'
import path from 'node:path'
import { buildSystem, detect, loadCatalog } from './_lib/adapter.mjs'
import { applyExceptions } from './_lib/exceptions.mjs'
import { RULES, SCHEMA_VERSION, clip, compareFindings, serialize, validateFinding, validateRun } from './_lib/finding.mjs'
import { lineStarts, literals, position } from './_lib/jsx.mjs'
import { appendLines, assertReviewDir, readGitHead, writeJson } from './_lib/review-io.mjs'
import { NOT_AUTHORED, insideRoot, walkFiles } from './_lib/walk.mjs'

const SKILL = 'color-family'
const SKILL_VERSION = '0.1.0'
const OWN_RULES = ['color/unknown-token', 'color/surface-as-text', 'color/contrast']

// Names other libraries use for color roles. This is not the token list (that comes from the
// token file); a name that the token file or the project CSS defines is never reported.
const FOREIGN = ['accent', 'background', 'border', 'card', 'chart', 'danger', 'destructive', 'foreground', 'input', 'muted', 'popover', 'ring', 'secondary', 'sidebar']
// `text-static` reads its own namespace (black on dark) while `bg-static` follows the page.
const TEXT_ALIAS = { static: 'on-strong-solid' }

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

// ---- color math (WCAG 2.x relative luminance, alpha composited) -------------
const rgba = (hex) => [1, 3, 5, 7].map((i) => (i < hex.length ? parseInt(hex.slice(i, i + 2), 16) : 255))
const over = (top, under) => [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * (255 - top[3])) / 255).concat(255)
const channel = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
const luminance = (c) => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2])
function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
// A translucent `on-*` fill sits on a solid surface the class string does not name.
const UNJUDGED_BG = /^on-.*alpha/
// Contrast of a text token on a bg token in one mode; the page surface is `static`.
function contrast(tokens, bg, text, mode) {
  const page = rgba(tokens.static[mode])
  const back = over(rgba(tokens[bg][mode]), page)
  return ratio(over(rgba(tokens[TEXT_ALIAS[text] ?? text][mode]), back), back)
}

// ---- vocabulary derived from the token file ----------------------------------
function prepare(data, projectColors) {
  const tokens = data.semantic
  const names = new Set(Object.keys(tokens))
  const roots = new Set([...names].filter((n) => n.includes('-')).map((n) => n.split('-')[0]))
  const palette = new RegExp(`^(?:${data.palette_families.join('|')})-(?:\\d+|alpha-\\d+)$`)
  const deprecated = new Set(Object.keys(data.deprecated_aliases))
  // A surface step: a bare name, or a weak / weakest tint, that stays under 3:1 on the page in both modes.
  const surfaces = new Set([...names].filter((n) => (!n.includes('-') || /-(?:weak|weakest)$/.test(n)) && n !== 'static' && n !== 'disabled' && !n.startsWith('on-') && ['light', 'dark'].every((m) => contrast(tokens, 'static', n, m) < 3)))
  const prefixes = [...data.color_utility_prefixes].sort((a, b) => b.length - a.length).join('|')
  return {
    tokens,
    surfaces,
    utility: new RegExp(`^((?:[^\\s:\\[\\]]*(?:\\[[^\\]\\s]*\\])?:)*)!?(${prefixes})-([a-z][a-z0-9-]*)!?(/[^\\s]+)?$`),
    unknown: (name) => {
      if (names.has(name) || deprecated.has(name) || projectColors.has(name) || palette.test(name)) return false
      const first = name.split('-')[0]
      return roots.has(first) || FOREIGN.includes(first) || name.endsWith('-foreground')
    },
  }
}

function projectColorNames(root) {
  const out = new Set()
  for (const file of walkFiles(root, { exts: ['.css'] }).files) {
    const css = fs.readFileSync(path.join(root, file), 'utf8')
    for (const m of css.matchAll(/--(?:color|text-color|background-color|border-color)-([a-z0-9-]+)\s*:/g)) out.add(m[1])
  }
  return out
}

// ---- per-file analysis ------------------------------------------------------
function classesOf(literal, offset, ctx) {
  const out = []
  for (const m of literal.matchAll(/[^\s"'`{}$,]+/g)) {
    const u = ctx.utility.exec(m[0])
    if (!u) continue
    const [, variants, prefix, name, opacity] = u
    out.push({ text: m[0], offset: offset + m.index, variants: variants.split(/:(?![^\[]*\])/).filter(Boolean), prefix, name, opacity: Boolean(opacity) })
  }
  return out
}

// Variants under which a text/bg pair is exempt from 1.4.3 or cannot be judged.
const SKIP_VARIANT = /disabled|placeholder|before|after|selection|\*|\[/

function contrastPairs(classes, ctx) {
  const colored = classes.filter((c) => (c.prefix === 'bg' || c.prefix === 'text') && Object.hasOwn(ctx.tokens, c.name))
  const key = (c) => c.variants.filter((v) => v !== 'dark').sort().join(':')
  const pick = (prefix, state, mode) => {
    const find = (k, dark) => colored.findLast((c) => c.prefix === prefix && key(c) === k && c.variants.includes('dark') === dark)
    return (mode === 'dark' ? find(state, true) : undefined) ?? find(state, false) ?? (mode === 'dark' ? find('', true) : undefined) ?? find('', false)
  }
  const seen = new Map()
  for (const state of new Set(colored.map(key))) {
    if (SKIP_VARIANT.test(state)) continue
    for (const mode of ['light', 'dark']) {
      const bg = pick('bg', state, mode)
      const text = pick('text', state, mode)
      if (!bg || !text || UNJUDGED_BG.test(bg.name) || bg.opacity || text.opacity || text.name.startsWith('disabled')) continue
      const id = `${bg.text} + ${text.text}`
      if (!seen.has(id)) seen.set(id, { evidence: id, offset: text.offset, modes: {} })
      seen.get(id).modes[mode] = contrast(ctx.tokens, bg.name, text.name, mode)
    }
  }
  return [...seen.values()].filter((p) => Object.values(p.modes).some((r) => r < 4.5))
}

function analyzeFile({ file, text, ctx, base }) {
  const out = []
  const starts = lineStarts(text)
  const push = (rule, offset, f) => out.push({ ...base, rule, status: 'fail', source: 'script', file, ...position(starts, offset), ref: RULES[rule].refs.createui, ...f })
  for (const lit of literals(text)) {
    const classes = classesOf(lit[0], lit.index, ctx)
    const hasBg = classes.some((c) => c.prefix === 'bg')
    for (const c of classes) {
      if (c.prefix.includes('shadow') || c.name.startsWith('shadow-')) continue
      if (ctx.unknown(c.name)) push('color/unknown-token', c.offset, { severity: 'error', evidence: clip(c.text), expected: 'A semantic color token that exists; see references/createui-tokens.json' })
      else if (c.prefix === 'text' && !hasBg && ctx.surfaces.has(c.name)) push('color/surface-as-text', c.offset, { severity: 'warn', evidence: clip(c.text), expected: `${c.name} is a surface step; for text use text-strongest, text-body or text-subtle` })
    }
    for (const p of contrastPairs(classes, ctx)) {
      const worst = Math.min(...Object.values(p.modes))
      // Two decimals, rounded down, so a failing ratio is never printed as 4.50 or 3.00.
      const shown = Object.entries(p.modes).map(([mode, r]) => `${mode} ${(Math.floor(r * 100) / 100).toFixed(2)}`).join(', ')
      push('color/contrast', p.offset, { severity: worst < 3 ? 'error' : 'warn', evidence: clip(p.evidence), expected: `Contrast 4.5:1 for normal text (3:1 for large text); got ${shown}` })
    }
  }
  return out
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
  for (const f of opts.files) {
    const rel = path.relative(root, path.resolve(root, f))
    if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(path.resolve(root, f)) || !insideRoot(root, path.resolve(root, f))) {
      console.error(`${SKILL}: --files path not found or outside the project: ${f} (nothing was checked)`)
      return 2
    }
  }
  const catalog = loadCatalog(new URL('../references/createui-components.json', import.meta.url))
  const data = loadCatalog(new URL('../references/createui-tokens.json', import.meta.url))
  const det = detect(root, opts.adapter)
  assertReviewDir(root)
  const started = new Date().toISOString()
  const run = opts.run ?? `r-${started.slice(0, 10).replace(/-/g, '')}-${started.slice(11, 19).replace(/:/g, '')}-f1`
  const header = { v: SCHEMA_VERSION, run, skill: SKILL, skill_version: SKILL_VERSION, adapter: det.adapter, started, git_head: readGitHead(root), dirty: null, files_scanned: 0, rules_checked: det.adapter === 'createui' ? OWN_RULES : [], result: 'pass', exit: 0 }
  const system = buildSystem(root, det, catalog)
  writeJson(root, 'system.json', system)
  const skip = (note) => {
    header.result = 'skipped'
    header.exit = 3
    return finish(root, header, [], opts.format, note)
  }
  if (det.adapter !== 'createui') return skip('these rules read Create UI tokens; this is not a Create UI project')

  const ctx = prepare(data, projectColorNames(root))
  const { files, truncated } = walkFiles(root, { exts: ['.tsx', '.jsx'], only: opts.files })
  if (truncated) console.error(`${SKILL}: more than 5000 files; only the first 5000 were scanned`)
  const base = { v: SCHEMA_VERSION, run, skill: SKILL, adapter: det.adapter }
  const findings = []
  let scanned = 0
  const skipped = { not_authored: 0 }
  for (const file of files) {
    if (NOT_AUTHORED.test(file)) {
      skipped.not_authored++
      continue
    }
    // The library's own component sources are implementations, not usages.
    if (det.ui_dir && (file === det.ui_dir || file.startsWith(det.ui_dir + '/'))) continue
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    scanned++
    const own = analyzeFile({ file, text, ctx, base })
    const meta = applyExceptions({ file, text, findings: own, ownRules: OWN_RULES, base: { ...base, ref: 'none' } })
    findings.push(...own, ...meta)
  }
  header.files_scanned = scanned
  writeJson(root, 'system.json', { ...system, scan: { skipped } })
  const skippedNote = skipped.not_authored ? `${skipped.not_authored} config/test/stories files skipped` : ''
  if (scanned === 0) return skip(['no .tsx or .jsx file to scan; nothing was checked', skippedNote].filter(Boolean).join('; '))
  findings.sort(compareFindings)
  const has = (sev) => findings.some((f) => f.status === 'fail' && f.severity === sev)
  header.exit = has('error') ? 1 : 0
  header.result = has('error') ? 'fail' : has('warn') ? 'warn' : 'pass'
  return finish(root, header, findings, opts.format, skippedNote)
}

function finish(root, header, findings, format, note) {
  for (const errs of [...findings.map(validateFinding), validateRun(header)]) {
    if (errs.length) {
      console.error(`${SKILL}: internal error: ${errs.join('; ')}`)
      return 2
    }
  }
  appendLines(root, 'findings.jsonl', findings.map(serialize))
  appendLines(root, 'runs.jsonl', [JSON.stringify(header)])
  const count = (sev) => findings.filter((f) => f.status === 'fail' && f.severity === sev).length
  if (format === 'text') {
    for (const f of findings) console.log(`${f.file}:${f.line ?? 0}:${f.col ?? 0} ${f.status === 'exception' ? 'exception' : f.severity} ${f.rule} ${f.evidence}${f.expected ? ` -> ${f.expected}` : ''}`)
  }
  if (header.exit === 3) console.log(`${SKILL}: skipped, ${note}`)
  else console.log(`${SKILL}: ${count('error')} error, ${count('warn')} warn, ${findings.filter((f) => f.status === 'exception').length} exception, ${header.files_scanned} files${note ? `; ${note}` : ''}`)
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
