#!/usr/bin/env node
// accessibility check: no LLM, no network, no subprocess, writes only under .design-review/.
//   node scripts/check-a11y.mjs [--root .] [--files <path...>] [--adapter auto|createui|generic] [--run <id>] [--format jsonl|text]
// Exit: 0 no error, 1 error finding, 2 usage or schema error, 3 not checked (nothing to scan).
import fs from 'node:fs'
import path from 'node:path'
import { buildSystem, detect, loadCatalog } from './_lib/adapter.mjs'
import { applyExceptions } from './_lib/exceptions.mjs'
import { RULES, SCHEMA_VERSION, clip, compareFindings, serialize, validateFinding, validateRun } from './_lib/finding.mjs'
import { attr, findTags, lineStarts, literals, position } from './_lib/jsx.mjs'
import { appendLines, assertReviewDir, readGitHead, writeJson } from './_lib/review-io.mjs'
import { NOT_AUTHORED, insideRoot, walkFiles } from './_lib/walk.mjs'

const SKILL = 'accessibility-check'
const SKILL_VERSION = '0.1.0'
const OWN_RULES = ['a11y/img-alt', 'a11y/control-name', 'a11y/field-label', 'a11y/click-non-interactive', 'a11y/positive-tabindex', 'a11y/outline-removed']
// Create UI draws focus with outline-*; elsewhere a ring is a fine focus style, so this rule runs for that adapter only.
const CREATEUI_RULES = ['a11y/focus-ring']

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

// ---- element helpers ----------------------------------------------------------
// Closing tag offset of every element, matched once per file (a search per element would be quadratic).
const matched = new WeakMap()
function closers(tags, text) {
  let map = matched.get(tags)
  if (map) return map
  map = new Map()
  const events = [
    ...tags.filter((t) => !t.selfClosing).map((tag) => ({ at: tag.start, name: tag.name, tag })),
    ...[...text.matchAll(/<\/([A-Za-z][\w.]*)\s*>/g)].map((m) => ({ at: m.index, name: m[1], tag: null })),
  ].sort((a, b) => a.at - b.at)
  const open = new Map()
  for (const e of events) {
    let stack = open.get(e.name)
    if (!stack) open.set(e.name, (stack = []))
    if (e.tag) stack.push(e.tag)
    else if (stack.length && e.at >= stack[stack.length - 1].end) map.set(stack.pop(), e.at)
  }
  matched.set(tags, map)
  return map
}

// Offsets [start, end) of an element, by matching open and close tags of the same name.
function spanOf(tag, tags, text) {
  if (tag.selfClosing) return { inner: '', innerStart: tag.end, end: tag.end }
  const at = closers(tags, text).get(tag)
  return at === undefined ? null : { inner: text.slice(tag.end, at), innerStart: tag.end, end: at }
}

// Index of the first item whose key is >= value; items are ordered by that key.
function lowerBound(items, value, key) {
  let lo = 0
  let hi = items.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (key(items[mid]) < value) lo = mid + 1
    else hi = mid
  }
  return lo
}

// Answers "is pos inside any [from, to) range" in log time; ranges come ordered by `from`.
function insideAny(ranges) {
  let max = 0
  const reach = ranges.map(([, to]) => (max = Math.max(max, to)))
  return (pos) => {
    const i = lowerBound(ranges, pos + 1, (r) => r[0])
    return i > 0 && reach[i - 1] > pos
  }
}

const spread = (tag, text) => /\{\s*\.\.\./.test(text.slice(tag.start, tag.end))
const hasName = (tag) => ['aria-label', 'aria-labelledby', 'title'].some((n) => {
  const a = attr(tag, n)
  return a && !(a.literal && a.value.trim() === '')
})
const ICON = /^(?:svg|Ri[A-Z]\w*|\w*Icon|Spinner|Loader\w*)$/

// True only when the content is certainly nameless: no text, no expression, nothing but icons.
function nameless(tag, tags, text) {
  const span = spanOf(tag, tags, text)
  if (!span) return false
  const inside = tags.slice(lowerBound(tags, span.innerStart, (t) => t.start), lowerBound(tags, span.end, (t) => t.start))
  if (inside.some((t) => hasName(t) || attr(t, 'alt')?.value !== '' && attr(t, 'alt'))) return false
  const svgs = inside.filter((t) => t.name === 'svg').map((t) => [t.end, spanOf(t, tags, text)?.end ?? t.end])
  const inSvg = insideAny(svgs)
  const drawn = (t) => inSvg(t.start)
  if (inside.some((t) => t.selfClosing && !drawn(t) && !ICON.test(t.name))) return false
  let rest = ''
  let from = span.innerStart
  for (const t of inside) {
    if (t.start < from) continue
    if (t.name === 'svg') {
      const svg = spanOf(t, tags, text)
      if (!svg || /<title[\s>]/.test(svg.inner)) return false
      rest += text.slice(from, t.start)
      from = t.selfClosing ? t.end : svg.end + '</svg>'.length
    } else {
      rest += text.slice(from, t.start)
      from = t.end
    }
  }
  rest += text.slice(from, span.end)
  return rest.replace(/\{\/\*[\s\S]*?\*\/\}|<\/[\w.]+\s*>|\{\s*" *"\s*\}|<>|<\/>/g, '').trim() === ''
}

const SELF_NAMING = /^Pagination(?:Previous|Next|First|Last)$/
const FIELDS = new Set(['input', 'textarea', 'select', 'Input', 'Textarea', 'SelectTrigger', 'Checkbox', 'Switch', 'RadioGroupItem'])
const WRAPPERS = new Set(['label', 'Label', 'Field', 'FormControl', 'FormItem'])
const STATIC = new Set(['div', 'span', 'li', 'td', 'tr', 'p', 'section'])
const REMOVES = /^(?:[\w-]+:)*outline-(?:none|hidden|0)$/
// A ring drawn by a focus variant (focus-visible:ring-2, group-focus:ring). ring-0, ring-none, ring-transparent and ring-offset-* draw none,
// and Create UI uses inset-ring for borders, not for focus.
const FOCUS_RING = /^(?=.*focus[^\s]*:)(?:.*:)?!?ring(?:-(?!(?:0|none|transparent)!?$|offset)[\w./%()[\]:#,-]+)?!?$/

// ---- per-file analysis ------------------------------------------------------
function analyzeFile({ file, text, base }) {
  const out = []
  const starts = lineStarts(text)
  const tags = findTags(text)
  const push = (rule, offset, f) => out.push({ ...base, rule, status: 'fail', source: 'script', file, ...position(starts, offset), ref: RULES[rule].refs.createui, ...f })
  const wrapped = insideAny(tags.filter((t) => WRAPPERS.has(t.name) && !t.selfClosing).map((t) => [t.start + 1, spanOf(t, tags, text)?.end ?? t.end]))

  // An element under `asChild` takes the name of a named (or spread) parent. A parent with no name of
  // its own, such as a tooltip trigger, gives none; the Create UI pagination controls set one themselves. Elements taken out of the tab order are decoration.
  const hosts = tags.filter((t) => attr(t, 'asChild') && !t.selfClosing && (hasName(t) || spread(t, text) || SELF_NAMING.test(t.name))).map((t) => [t.end, spanOf(t, tags, text)?.end ?? t.end])
  const hosted = insideAny(hosts)
  const slotted = (tag) => tag.selfClosing && hosted(tag.start)
  const unfocusable = (tag) => /\btabIndex=(?:\{\s*|["'])-1/.test(text.slice(tag.start, tag.end))

  for (const tag of tags) {
    const open = text.slice(tag.start, tag.end)
    const report = (rule, severity, expected) => push(rule, tag.start, { severity, evidence: clip(open.replace(/\s+/g, ' ')), expected })
    const spreads = spread(tag, text)

    if ((tag.name === 'img' || tag.name === 'Image') && !spreads && !attr(tag, 'alt')) report('a11y/img-alt', 'error', 'alt text, or alt="" for a decorative image')

    const control = tag.name === 'button' || tag.name === 'Button' || ((tag.name === 'a' || tag.name === 'Link') && attr(tag, 'href'))
    if (control && !spreads && !attr(tag, 'asChild') && !attr(tag, 'children') && !attr(tag, 'slot') && !slotted(tag) && !hasName(tag) && nameless(tag, tags, text)) report('a11y/control-name', 'error', 'An accessible name: aria-label, or visible or sr-only text')

    if (FIELDS.has(tag.name) && !spreads && !hasName(tag) && !attr(tag, 'id') && !attr(tag, 'asChild') && !unfocusable(tag)) {
      const type = attr(tag, 'type')?.value
      const exempt = type && ['hidden', 'submit', 'button', 'reset', 'image'].includes(type)
      if (!exempt && !wrapped(tag.start)) report('a11y/field-label', 'error', 'A label: FieldLabel inside Field, <label htmlFor>, or aria-label (a placeholder is not a label)')
    }

    if (STATIC.has(tag.name) && attr(tag, 'onClick') && !spreads && attr(tag, 'aria-hidden') === undefined) {
      const keyboard = attr(tag, 'role') && attr(tag, 'tabIndex') && (attr(tag, 'onKeyDown') || attr(tag, 'onKeyUp'))
      if (!keyboard) report('a11y/click-non-interactive', 'error', 'A button (or Button), or role, tabIndex and a key handler together')
    }

    if (/\btabIndex=(?:\{\s*|["'])[1-9]/.test(open)) report('a11y/positive-tabindex', 'error', 'tabIndex 0 or -1; order the DOM instead')
  }

  for (const lit of literals(text)) {
    const classes = lit[0].slice(1, -1).split(/\s+/)
    const ring = base.adapter === 'createui' && classes.find((c) => FOCUS_RING.test(c))
    if (ring) push('a11y/focus-ring', lit.index + lit[0].indexOf(ring), { severity: 'warn', evidence: clip(ring), expected: 'Create UI focus is an outline, never a ring: outline-2 outline-transparent focus-visible:outline-primary-base' })
    const removed = classes.find((c) => REMOVES.test(c))
    if (!removed) continue
    const replaced = classes.some((c) => /(?:^|:)(?:(?:group-|peer-)?(?:data-\[?)?|has-\[[^\]]*)focus(?:-visible|-within)?[\]:/=]/.test(c) && !REMOVES.test(c))
    if (!replaced) push('a11y/outline-removed', lit.index + lit[0].indexOf(removed), { severity: 'warn', evidence: clip(removed), expected: 'A visible focus style, for example focus-visible:outline-2' })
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
  const det = detect(root, opts.adapter)
  assertReviewDir(root)
  const started = new Date().toISOString()
  const run = opts.run ?? `r-${started.slice(0, 10).replace(/-/g, '')}-${started.slice(11, 19).replace(/:/g, '')}-f1`
  const ownRules = det.adapter === 'createui' ? [...OWN_RULES, ...CREATEUI_RULES] : OWN_RULES
  const header = { v: SCHEMA_VERSION, run, skill: SKILL, skill_version: SKILL_VERSION, adapter: det.adapter, started, git_head: readGitHead(root), dirty: null, files_scanned: 0, rules_checked: ownRules, result: 'pass', exit: 0 }
  const system = buildSystem(root, det, catalog)
  writeJson(root, 'system.json', system)
  const skip = (note) => {
    header.result = 'skipped'
    header.exit = 3
    return finish(root, header, [], opts.format, note)
  }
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
    const own = analyzeFile({ file, text, base })
    const meta = applyExceptions({ file, text, findings: own, ownRules, base: { ...base, ref: 'none' } })
    findings.push(...own, ...meta)
  }
  header.files_scanned = scanned
  writeJson(root, 'system.json', { ...system, scan: { skipped } })
  const skippedNote = skipped.not_authored ? `${skipped.not_authored} config/test/stories files skipped` : ''
  if (scanned === 0) {
    header.rules_checked = []
    return skip(['no .tsx or .jsx file to scan; nothing was checked', skippedNote].filter(Boolean).join('; '))
  }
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
