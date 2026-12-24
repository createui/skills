#!/usr/bin/env node
// spacing-radius-density check: no LLM, no network, no subprocess, writes only under .design-review/.
//   node scripts/check-spacing.mjs [--root .] [--files <path...>] [--adapter auto|createui|generic] [--run <id>] [--format jsonl|text]
// Exit: 0 no error finding, 1 error finding, 2 usage or schema error, 3 cannot judge.
import fs from 'node:fs'
import path from 'node:path'
import { SKILL, RULE_IDS } from './rules.mjs'
import { buildSystem, detect, detectTokenSource, loadCatalog } from './_lib/adapter.mjs'
import { applyExceptions } from './_lib/exceptions.mjs'
import { RULES, SCHEMA_VERSION, clip, compareFindings, serialize, validateFinding, validateRun } from './_lib/finding.mjs'
import { TAILWIND_RADIUS } from './_lib/tailwind-defaults.mjs'
import { findTags, lineStarts, literals, position } from './_lib/jsx.mjs'
import { appendLines, assertReviewDir, readGitHead, writeJson } from './_lib/review-io.mjs'
import { insideRoot, walkFiles } from './_lib/walk.mjs'

const SKILL_VERSION = '0.2.0'
const EXTS = ['.tsx', '.jsx']
const NOT_AUTHORED = /\.(config|test|spec|stories)\.[^/]+$/
const DENSITIES = ['compact', 'default', 'comfortable']
// Create UI derives an inner corner only when the two shapes are this close (shape.mdx, "Nested corners").
const DERIVE_MAX_GAP = 12
// A data-shape other than "rounded" (literal or dynamic) restyles the role radii of that subtree only.
const otherShape = (tag) => tag.attrs.some((a) => a.name === 'data-shape' && a.value !== 'rounded')
const inOtherShape = (tag) => {
  for (let t = tag; t; t = t.parent) if (otherShape(t)) return true
  return false
}
// On <html> or <body> the mode reaches every file.
const rootOtherShape = (text) => findTags(text).some((t) => (t.name === 'html' || t.name === 'body') && otherShape(t))
const CONTROLS = ['Button', 'Input', 'SelectTrigger']
const CLICKABLE = ['button', 'a', 'Button', 'Link']
const SPACE_CLASS = /(?<![\w-])-?(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy]|rounded(?:-(?:tl|tr|br|bl|ss|se|ee|es|[trblse]))?)-\[[^\]\s"'`]*\d[^\]\s"'`]*\](?![\w-])/g

// Desktop values of the Create UI tokens (last column of the [mobile, tablet, desktop] triples).
function tokenValues(tokens) {
  const last = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v[2]]))
  // The bare `rounded` class keeps the Tailwind value in Create UI too.
  return {
    spacing: last(tokens.spacing),
    radius: last(tokens.radius),
    radiusSteps: { '': TAILWIND_RADIUS[''], ...tokens.radius_steps },
    roleRadius: tokens.role_radius,
  }
}

const split = (cls) => cls.split(/\s+/).filter(Boolean)
const bare = (c) => c.slice(c.lastIndexOf(':') + 1).replace(/^!|!$/g, '')

function spaceValue(v, spacing) {
  if (v === 'px') return 1
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v) * 4
  return Object.hasOwn(spacing, v) ? spacing[v] : null
}

// { value: px | null (unknown), manual: reason | null }
function radiusOf(cls, ctx) {
  const all = split(cls).filter((c) => /^rounded($|-)/.test(bare(c)))
  if (!all.length) return { none: true }
  if (all.some((c) => c.includes(':'))) return { manual: 'variant radius' }
  if (all.length > 1) return { manual: 'several radius classes' }
  const u = bare(all[0])
  if (/^rounded-(tl|tr|br|bl|ss|se|ee|es|t|r|b|l|s|e)($|-)/.test(u)) return { manual: 'side radius' }
  const key = u === 'rounded' ? '' : u.slice('rounded-'.length)
  if (key === 'full') return { full: true }
  const px = /^\[(\d+(?:\.\d+)?)px\]$/.exec(key)
  if (px) return { value: Number(px[1]) }
  // 9999px and up is a pill, like rounded-full: nesting arithmetic does not apply.
  const sized = (v) => (v >= 9999 ? { full: true } : { value: v })
  if (key.startsWith('component-') && ctx.createui && Object.hasOwn(ctx.radius, key)) return sized(ctx.radius[key])
  if (ctx.createui && Object.hasOwn(ctx.roleRadius, key)) return ctx.otherShape ? { manual: 'role radius under another shape mode' } : sized(ctx.roleRadius[key])
  const steps = ctx.createui ? ctx.radiusSteps : TAILWIND_RADIUS
  if (Object.hasOwn(steps, key) && !ctx.customRadius) return { value: steps[key] }
  return { manual: 'unknown radius value' }
}

// Padding (or margin) on all four sides; prefix 'p' or 'm'.
function boxOf(cls, prefix, ctx) {
  const side = { t: 0, r: 0, b: 0, l: 0 }
  const re = new RegExp(`^${prefix}([xytrblse]?)-(.+)$`)
  const hits = []
  for (const c of split(cls)) {
    const m = re.exec(bare(c))
    if (m) hits.push({ c, dir: m[1], v: m[2] })
  }
  if (hits.some((h) => h.c.includes(':'))) return { manual: 'variant spacing' }
  const order = (d) => (d === '' ? 0 : d === 'x' || d === 'y' ? 1 : 2)
  for (const h of hits.sort((a, b) => order(a.dir) - order(b.dir))) {
    const px = /^\[(\d+(?:\.\d+)?)px\]$/.exec(h.v)
    const n = px ? Number(px[1]) : spaceValue(h.v, ctx.createui ? ctx.spacing : {})
    if (n === null || h.dir === 's' || h.dir === 'e') return { manual: 'unknown spacing value' }
    const keys = h.dir === '' ? ['t', 'r', 'b', 'l'] : h.dir === 'x' ? ['r', 'l'] : h.dir === 'y' ? ['t', 'b'] : [h.dir]
    for (const k of keys) side[k] = n
  }
  const values = new Set(Object.values(side))
  return values.size === 1 ? { value: side.t } : { manual: 'uneven spacing' }
}

// Blanks comments and string literals in expression position that contain `<`, so tag-like text
// inside them neither opens nor closes an element. JSX text quotes are left alone.
function maskNonCode(text) {
  const chars = text.split('')
  const blank = (from, to) => {
    for (let i = from; i < to; i++) if (chars[i] !== '\n') chars[i] = ' '
  }
  for (const m of text.matchAll(/(?<![:\w])\/\/[^\n]*|\/\*[\s\S]*?\*\//g)) blank(m.index, m.index + m[0].length)
  for (const m of literals(text)) {
    if (m[0].includes('<') && /[{([,=:?+|&]\s*$/.test(text.slice(Math.max(0, m.index - 80), m.index))) blank(m.index, m.index + m[0].length)
  }
  return chars.join('')
}

// Parent/child links from opening tags plus closing tags; same file only.
function tree(text) {
  const code = maskNonCode(text)
  const tags = findTags(text).filter((t) => code[t.start] === '<')
  const events = tags.map((t) => ({ at: t.start, tag: t }))
  for (const m of code.matchAll(/<\/([A-Za-z][\w.]*)\s*>/g)) events.push({ at: m.index, close: m[1] })
  events.sort((a, b) => a.at - b.at)
  const stack = []
  for (const e of events) {
    if (e.tag) {
      e.tag.parent = stack.at(-1) ?? null
      e.tag.children = 0
      if (e.tag.parent) e.tag.parent.children++
      if (!e.tag.selfClosing) stack.push(e.tag)
    } else {
      const i = stack.map((t) => t.name).lastIndexOf(e.close)
      if (i !== -1) stack.length = i
    }
  }
  return tags
}

function classOf(tag, text) {
  const a = tag.attrs.find((x) => x.name === 'className' || x.name === 'class')
  if (!a) return { cls: '' }
  if (a.literal) return { cls: a.value, offset: a.valueOffset }
  const rest = text.slice(a.offset, tag.end)
  return { cls: '', dynamic: true, dynamicRadius: /(?<![\w-])rounded/.test(rest), offset: a.offset }
}

function scanFile(text, ctx) {
  const out = []
  const add = (rule, severity, offset, evidence, expected) => out.push({ rule, severity, offset, evidence: clip(evidence), ...(expected ? { expected: clip(expected) } : {}) })
  const tags = tree(text)
  // Arbitrary values: only inside tags and string literals of this file, comments excluded by findTags masking.
  for (const tag of tags) {
    for (const m of text.slice(tag.start, tag.end).matchAll(SPACE_CLASS)) add('spacing/arbitrary-value', 'error', tag.start + m.index, m[0])
  }
  for (const tag of tags) {
    const { cls, offset = tag.start, dynamic, dynamicRadius } = classOf(tag, text)
    const d = tag.attrs.find((x) => x.name === 'data-density')
    if (d?.literal && !DENSITIES.includes(d.value)) add('density/invalid-value', 'error', d.offset, `data-density="${d.value}"`, DENSITIES.join(' | '))
    const units = split(cls).map(bare)
    if (ctx.createui && CONTROLS.includes(tag.name)) {
      const h = units.find((u) => /^h-(\d+(\.\d+)?|\[\d+px\])$/.test(u))
      if (h) add('density/control-height', 'warn', offset, `<${tag.name}> ${h}`, 'use the size prop')
    }
    if (CLICKABLE.includes(tag.name) || tag.attrs.some((x) => x.name === 'role' && x.value === 'button')) {
      for (const u of units) {
        const m = /^(?:h|size)-(\d+(?:\.\d+)?|\[(\d+)px\])$/.exec(u)
        if (m && (m[2] ? Number(m[2]) : Number(m[1]) * 4) < 24) add('target/too-small', 'warn', offset, `<${tag.name}> ${u}`, 'at least 24px')
      }
    }
    const parent = tag.parent
    if (!parent) continue
    const outer = classOf(parent, text)
    const childHasRadius = dynamicRadius || /(?<![\w-])rounded/.test(cls)
    if (childHasRadius && (outer.dynamic || (dynamic && /(?<![\w-])rounded/.test(outer.cls)))) {
      add('radius/nested-unverified', 'info', offset, `manual: dynamic className on <${outer.dynamic ? parent.name : tag.name}>`)
      continue
    }
    if (!childHasRadius) continue
    // rounded-inner derives the corner from --shape-outer and --shape-inset.
    if (ctx.createui && !dynamic && split(cls).includes('rounded-inner')) continue
    const local = { ...ctx, otherShape: ctx.rootShape || inOtherShape(tag) }
    const R = radiusOf(outer.cls, local)
    if (R.none || R.full) continue
    const r = radiusOf(cls, local)
    if (r.full) continue
    const pad = boxOf(outer.cls, 'p', ctx)
    const mar = boxOf(cls, 'm', ctx)
    const why = R.manual ?? r.manual ?? pad.manual ?? mar.manual
    if (why) {
      add('radius/nested-unverified', 'info', offset, `manual: ${why} (<${parent.name}> > <${tag.name}>)`)
      continue
    }
    const gap = pad.value + mar.value
    if (pad.value === 0 && !split(outer.cls).some((c) => /^p-0$/.test(c))) continue
    if (gap >= R.value || (ctx.createui && gap > DERIVE_MAX_GAP)) continue
    if (r.value + gap !== R.value) add('radius/nested-mismatch', parent.children === 1 ? 'error' : 'warn', offset, `inner ${r.value}px + gap ${gap}px != outer ${R.value}px`, `inner radius ${R.value - gap}px${ctx.createui ? ' (rounded-inner with --shape-outer and --shape-inset)' : ''}`)
  }
  return out
}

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
    const abs = path.resolve(root, f)
    const rel = path.relative(root, abs)
    if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(abs) || !insideRoot(root, abs)) {
      console.error(`${SKILL}: --files path not found or outside the project: ${f} (nothing was checked)`)
      return 2
    }
  }
  const catalog = loadCatalog(new URL('../references/createui-components.json', import.meta.url))
  const tokens = loadCatalog(new URL('../references/createui-tokens.json', import.meta.url))
  const det = detect(root, opts.adapter)
  const tokenSource = detectTokenSource(root)
  const system = buildSystem(root, det, catalog, { tokens, tokenSource })
  assertReviewDir(root)
  const started = new Date().toISOString()
  const run = opts.run ?? `r-${started.slice(0, 10).replace(/-/g, '')}-${started.slice(11, 19).replace(/:/g, '')}-r1`
  const rules = det.adapter === 'none' ? [] : RULE_IDS.filter((r) => det.adapter === 'createui' || r !== 'density/control-height')
  const header = { v: SCHEMA_VERSION, run, skill: SKILL, skill_version: SKILL_VERSION, adapter: det.adapter, started, git_head: readGitHead(root), dirty: null, files_scanned: 0, rules_checked: rules, result: 'skipped', exit: 3 }
  writeJson(root, 'system.json', system)
  if (det.adapter === 'none') return finish(root, header, [], opts.format, 'no design system found')

  const ctx = { createui: det.adapter === 'createui', customRadius: det.adapter === 'generic' && /--radius[\w-]*\s*:/.test(tokenSource.css), ...tokenValues(tokens) }
  const base = { v: SCHEMA_VERSION, run, skill: SKILL, adapter: det.adapter }
  const findings = []
  let scanned = 0
  const authored = (file) => !NOT_AUTHORED.test(file) && !(ctx.createui && det.ui_dir && file.startsWith(det.ui_dir + '/'))
  ctx.rootShape = ctx.createui && walkFiles(root, { exts: EXTS }).files.some((file) => authored(file) && rootOtherShape(fs.readFileSync(path.join(root, file), 'utf8')))
  for (const file of walkFiles(root, { exts: EXTS, only: opts.files }).files) {
    if (!authored(file)) continue
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    scanned++
    const starts = lineStarts(text)
    const own = scanFile(text, ctx)
      .filter((h) => rules.includes(h.rule))
      .map((h) => ({ ...base, rule: h.rule, status: 'fail', severity: h.severity, source: 'script', file, ...position(starts, h.offset), evidence: h.evidence, ...(h.expected ? { expected: h.expected } : {}), ref: RULES[h.rule].refs[det.adapter] }))
    findings.push(...own, ...applyExceptions({ file, text, findings: own, ownRules: rules, base: { ...base, ref: 'none' } }))
  }
  header.files_scanned = scanned
  if (scanned === 0) return finish(root, header, [], opts.format, 'no .tsx or .jsx file to scan; nothing was checked')
  findings.sort(compareFindings)
  const has = (sev) => findings.some((f) => f.status === 'fail' && f.severity === sev)
  header.exit = has('error') ? 1 : 0
  header.result = has('error') ? 'fail' : has('warn') ? 'warn' : 'pass'
  return finish(root, header, findings, opts.format, null)
}

function finish(root, header, findings, format, skipNote) {
  const errs = [...findings.flatMap(validateFinding), ...validateRun(header)]
  if (errs.length) {
    console.error(`${SKILL}: internal error: ${errs.join('; ')}`)
    return 2
  }
  appendLines(root, 'findings.jsonl', findings.map(serialize))
  appendLines(root, 'runs.jsonl', [JSON.stringify(header)])
  const count = (sev) => findings.filter((f) => f.status === 'fail' && f.severity === sev).length
  if (format === 'text') for (const f of findings) console.log(`${f.file}:${f.line}:${f.col} ${f.status === 'exception' ? 'exception' : f.severity} ${f.rule} ${f.evidence}${f.expected ? ` -> ${f.expected}` : ''}`)
  if (header.exit === 3) console.log(`${SKILL}: skipped, ${skipNote}`)
  else console.log(`${SKILL}: ${count('error')} error, ${count('warn')} warn, ${count('info')} manual, ${header.files_scanned} files`)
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
