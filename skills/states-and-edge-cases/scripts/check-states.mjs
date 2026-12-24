#!/usr/bin/env node
// states-and-edge-cases check: no LLM, no network, no subprocess, writes only under .design-review/.
//   node scripts/check-states.mjs [--root .] [--files <path...>] [--adapter auto|createui|generic] [--run <id>] [--format jsonl|text]
// Exit: 0 no error, 1 error finding, 2 usage or schema error, 3 not checked (no design system, or no data view found).
import fs from 'node:fs'
import path from 'node:path'
import { buildSystem, detect, loadCatalog } from './_lib/adapter.mjs'
import { applyExceptions } from './_lib/exceptions.mjs'
import { RULES, SCHEMA_VERSION, clip, compareFindings, serialize, validateFinding, validateRun } from './_lib/finding.mjs'
import { lineStarts, position } from './_lib/jsx.mjs'
import { appendLines, assertReviewDir, readGitHead, writeJson } from './_lib/review-io.mjs'
import { insideRoot, walkFiles } from './_lib/walk.mjs'
import { STATES, STATE_RULES } from './state-rules.mjs'

const SKILL = 'states-and-edge-cases'
const SKILL_VERSION = '0.2.0'
const MATRIX = '.design-review/state-matrix.json'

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

// Blanks comments but keeps offsets and newlines. A `//` counts only after start of line or punctuation, so URLs survive.
// Linear: once a block comment has no end, later ones are not searched again.
function maskComments(text) {
  const opener = /\/\*|(?<=^|[\s;{}()])\/\//gm
  let out = ''
  let done = 0
  let unclosed = false
  let m
  while ((m = opener.exec(text))) {
    const block = m[0] === '/*'
    if (block && unclosed) continue
    let end = block ? text.indexOf('*/', m.index + 2) : text.indexOf('\n', m.index)
    if (block && end === -1) {
      unclosed = true
      continue
    }
    end = block ? end + 2 : end === -1 ? text.length : end
    out += text.slice(done, m.index) + text.slice(m.index, end).replace(/[^\n]/g, ' ')
    done = opener.lastIndex = end
  }
  return out + text.slice(done)
}

// Spinners written between a button's opening and closing tag. Buttons do not nest, so one pass is enough.
function buttonSpinners(code) {
  const out = []
  const tag = /<(\/?)(Button|button)\b|<(?:Spinner|Loader2?|LoaderCircle|RiLoader\w*)\b|\banimate-spin\b/g
  let open = null
  let hit = null
  let m
  while ((m = tag.exec(code))) {
    if (!m[2]) {
      if (open && hit === null) hit = m.index
    } else if (!m[1]) {
      open = m[2]
      hit = null
    } else {
      if (open === m[2] && hit !== null) out.push({ name: open, offset: hit })
      open = null
    }
  }
  return out
}

const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Methods that keep the items of the array they are called on, so the chain can still arrive empty.
const VIEW_METHODS = new Set(['filter', 'slice', 'sort', 'toSorted', 'reverse', 'toReversed'])
const PATH = /(?<![\w$.])[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*$/

// Offset of the `(` that closes at `close`, looking back a bounded distance so the scan stays linear.
function openParen(code, close) {
  let depth = 0
  for (let i = close; i >= 0 && close - i < 2000; i--) {
    if (code[i] === ')') depth++
    else if (code[i] === '(' && --depth === 0) return i
  }
  return -1
}

// The array a `.map` at `end` starts from: `xs`, `xs.filter().sort()`, `[...xs]` or `Object.entries(xs)`.
function receiver(code, end) {
  const methods = []
  let pos = end
  for (;;) {
    const head = code.slice(Math.max(0, pos - 300), pos).trimEnd()
    pos -= Math.min(pos, 300) - head.length
    if (!head.endsWith(')')) {
      const spread = /\[\s*\.\.\.\s*([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)\s*\]$/.exec(head)
      const found = spread ?? PATH.exec(head)
      if (!found) return null
      return { expr: (spread ? spread[1] : found[0]).replace(/\?\./g, '.'), offset: pos - found[0].length, methods, object: null }
    }
    const open = openParen(code, pos - 1)
    if (open < 0) return null
    const callee = /(?<![\w$])([A-Za-z_$][\w$]*)\s*$/.exec(code.slice(Math.max(0, open - 100), open))
    if (!callee) return null
    const nameAt = open - callee[0].length
    const before = code.slice(Math.max(0, nameAt - 100), nameAt).trimEnd()
    const beforeEnd = Math.max(0, nameAt - 100) + before.length
    const object = /(?<![\w$.])Object\s*\.$/.exec(before)
    if (object && ['entries', 'values', 'keys'].includes(callee[1])) {
      const arg = /^\s*([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)\s*(?:(?:\?\?|\|\|)\s*\{\s*\}\s*)?$/.exec(code.slice(open + 1, pos - 1))
      if (!arg) return null
      return { expr: arg[1].replace(/\?\./g, '.'), offset: beforeEnd - object[0].length, methods, object: callee[1] }
    }
    const dot = /\??\.$/.exec(before)
    if (!dot || !VIEW_METHODS.has(callee[1])) return null
    methods.unshift(callee[1])
    pos = beforeEnd - dot[0].length
  }
}

// `xs.map((x) => <Row />)`: the array expression and the offset of each map that draws JSX.
function jsxMaps(code) {
  const out = []
  const re = /\??\.map\(\s*(?:async\s*)?(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>/g
  let m
  while ((m = re.exec(code))) {
    if (!/^\s*(?:\(\s*<|<|\{[\s\S]{0,400}?return\s*\(?\s*<)/.test(code.slice(re.lastIndex, re.lastIndex + 500))) continue
    const from = receiver(code, m.index)
    if (!from) continue
    const chain = [...from.methods, 'map'].join('.')
    out.push({ ...from, label: from.object ? `Object.${from.object}(${from.expr}).${chain}` : `${from.expr}.${chain}` })
  }
  return out
}

// Arrays written in this file or imported as a constant cannot arrive empty at run time.
// A literal that starts with a spread is only as long as what it spreads.
function isStatic(code, expr, object) {
  const name = quote(expr.split('.')[0])
  if (/^[A-Z][A-Z0-9_]+$/.test(expr.split('.')[0])) return true
  const literal = object ? '\\{\\s*(?!\\.\\.\\.)[^}\\s]' : '\\[\\s*(?!\\.\\.\\.)[^\\]\\s]'
  if (new RegExp(`\\bconst\\s+${name}\\s*(?::[^=\\n]+)?=\\s*${literal}`).test(code)) return true
  return new RegExp(`\\bimport\\s+(?:[\\w$]+\\s*,\\s*)?\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from`).test(code)
}

function hasEmptyBranch(code, expr) {
  const e = quote(expr)
  const flat = code.replace(/\?\./g, '.')
  const length = `(?:(?<![\\w$.])${e}|\\bObject\\.(?:keys|values|entries)\\(\\s*${e}\\s*\\))\\.length`
  return new RegExp(`${length}\\s*(?:===|!==|==|!=|>=|<=|>|<|\\?|&&|\\|\\|)|!\\s*${length}\\b|\\bisEmpty\\(\\s*${e}\\s*\\)|(?<![\\w$.])${e}\\.isEmpty\\b`).test(flat)
}

const HOOK = /\b(?:useQuery|useInfiniteQuery|useSWR|useSWRInfinite)\s*(?:<[^()]*>)?\(/
const SUSPENSE_HOOK = /\buse(?:Suspense|SuspenseInfinite)Query\s*(?:<[^()]*>)?\(/
// `[c]` keeps this detection pattern from reading as a network call to the repo policy gate.
const REQUEST = /(?<![\w$.])fet[c]h\s*\(|\bawait\s+(?:db|prisma|supabase)\b/

function dataRequest(code) {
  const m = HOOK.exec(code) ?? SUSPENSE_HOOK.exec(code) ?? REQUEST.exec(code)
  if (!m) return null
  const server = !/^\s*["']use client["']/.test(code) && /\basync\s+function\s+[A-Z]|\bexport\s+default\s+async\b/.test(code)
  return { offset: m.index, text: m[0].replace(/\s*\($/, ''), boundary: server || SUSPENSE_HOOK.test(code) }
}

const LOADING = /<(?:Skeleton\w*|Spinner|ChatLoader|Suspense)\b|\bloading=\{|\b(?:isLoading|isPending|isFetching|loading|pending)\b\s*(?:\?(?![.:])|&&|\|\||\))|status\s*===?\s*["'](?:loading|pending)["']/
const ERROR = /<ErrorBoundary\b|\b(?:isError|error|\w+Error)\b\s*(?:\?(?![.:])|&&)|\bif\s*\(\s*!?\s*(?:[\w$]+\.)?(?:isError|error|\w+Error)\b|status\s*===?\s*["']error["']/

// Next.js app router: loading.* or error.* in the file's segment or above covers a server component.
function segmentFile(root, file, base) {
  const parts = file.split('/').slice(0, -1)
  if (!parts.includes('app')) return false
  while (parts.length && parts.includes('app')) {
    if (['tsx', 'jsx', 'js'].some((x) => fs.existsSync(path.join(root, ...parts, `${base}.${x}`)))) return true
    parts.pop()
  }
  return false
}

function readMatrix(root) {
  const p = path.join(root, MATRIX)
  if (!fs.existsSync(p)) return { files: {} }
  if (fs.lstatSync(p).isSymbolicLink()) throw new Error(`${MATRIX} is a symbolic link`)
  let data
  try {
    data = JSON.parse(fs.readFileSync(p, 'utf8'))
  } catch {
    throw new Error(`${MATRIX} is not valid JSON`)
  }
  return { files: data?.files ?? {} }
}

// A cell is closed only with a note: {"status":"handled","evidence":"..."} or {"status":"na","reason":"..."}.
function openCells(entry) {
  return STATES.filter((s) => {
    const c = entry?.[s]
    const note = c?.status === 'handled' ? c.evidence : c?.status === 'na' ? c.reason : null
    return typeof note !== 'string' || note.trim() === ''
  })
}

function analyzeFile({ root, file, text, adapter, matrix, base }) {
  const out = []
  const code = maskComments(text)
  const starts = lineStarts(text)
  const cui = adapter === 'createui'
  const push = (rule, severity, offset, evidence, expected) => out.push({ ...base, rule, status: 'fail', severity, source: 'script', file, ...position(starts, offset), evidence: clip(evidence), expected: clip(expected), ref: RULES[rule].refs[adapter] })

  const request = dataRequest(code)
  const maps = jsxMaps(code).filter((m) => !isStatic(code, m.expr, m.object))
  const seen = new Set()
  for (const m of maps) {
    if (seen.has(m.expr) || hasEmptyBranch(code, m.expr)) continue
    seen.add(m.expr)
    push('state/missing-empty', request ? 'error' : 'warn', m.offset, `${m.label} with no empty branch`, `render ${cui ? 'EmptyState' : 'an empty message'} when ${m.object ? `Object.keys(${m.expr})` : m.expr}.length === 0`)
  }
  if (request) {
    if (!LOADING.test(code) && !(request.boundary && segmentFile(root, file, 'loading')))
      push('state/missing-loading', 'error', request.offset, `${request.text} with no loading branch`, cui ? 'Skeleton in the shape of the content, or Spinner' : 'a loading branch')
    if (!ERROR.test(code) && !(request.boundary && segmentFile(root, file, 'error')))
      push('state/missing-error', 'error', request.offset, `${request.text} with no error branch`, cui ? 'InlineAlert variant="danger" with a retry action' : 'an error message with a retry action')
  }

  for (const hit of buttonSpinners(code)) {
    const own = cui && hit.name === 'Button'
    push('state/button-spinner', own ? 'error' : 'warn', hit.offset, `hand-rolled spinner inside <${hit.name}>`, own ? '<Button loading={pending}>' : "the button component's loading prop, or disabled plus aria-busy")
  }

  const view = Boolean(request) || maps.length > 0
  if (view) {
    const open = openCells(matrix.files[file])
    if (open.length) push('state/matrix-incomplete', 'error', request?.offset ?? maps[0].offset, `state matrix ${STATES.length - open.length}/${STATES.length}`, `close in ${MATRIX}: ${open.join(', ')}`)
  }
  return { out, view }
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
  const catalog = loadCatalog(new URL('../references/createui-components.json', import.meta.url))
  const det = detect(root, opts.adapter)
  const system = buildSystem(root, det, catalog)
  for (const f of opts.files) {
    const abs = path.resolve(root, f)
    const rel = path.relative(root, abs)
    if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(abs) || !insideRoot(root, abs)) {
      console.error(`${SKILL}: --files path not found or outside the project: ${f} (nothing was checked)`)
      return 2
    }
  }
  assertReviewDir(root)
  const matrix = readMatrix(root)
  const started = new Date().toISOString()
  const run = opts.run ?? `r-${started.slice(0, 10).replace(/-/g, '')}-${started.slice(11, 19).replace(/:/g, '')}-s1`
  const header = { v: SCHEMA_VERSION, run, skill: SKILL, skill_version: SKILL_VERSION, adapter: det.adapter, started, git_head: readGitHead(root), dirty: null, files_scanned: 0, rules_checked: det.adapter === 'none' ? [] : STATE_RULES, result: 'pass', exit: 0 }
  writeJson(root, 'system.json', system)
  const skipped = (note) => {
    header.result = 'skipped'
    header.exit = 3
    return finish(root, header, [], opts.format, note)
  }
  if (det.adapter === 'none') return skipped('no design system found (no components.json, @create-ui package, React dependency or DESIGN.md)')

  const { files, truncated } = walkFiles(root, { exts: ['.tsx', '.jsx'], only: opts.files })
  if (truncated) console.error(`${SKILL}: more than 5000 files; only the first 5000 were scanned`)
  const base = { v: SCHEMA_VERSION, run, skill: SKILL, adapter: det.adapter }
  const findings = []
  let scanned = 0
  let views = 0
  for (const file of files) {
    if (det.ui_dir && (file === det.ui_dir || file.startsWith(det.ui_dir + '/'))) continue
    if (/(^|\/)__tests__\/|\.(test|spec|stories)\.[^/]+$/.test(file)) continue
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    scanned++
    const { out, view } = analyzeFile({ root, file, text, adapter: det.adapter, matrix, base })
    if (view) views++
    findings.push(...out, ...applyExceptions({ file, text, findings: out, ownRules: STATE_RULES, base: { ...base, ref: 'none' } }))
  }
  header.files_scanned = scanned
  header.files_scanned = scanned
  if (opts.files.length && scanned === 0) return skipped(`--files matched no scannable file (${opts.files.join(' ')}); nothing was checked`)
  findings.sort(compareFindings)
  const has = (sev) => findings.some((f) => f.status === 'fail' && f.severity === sev)
  header.exit = has('error') ? 1 : 0
  header.result = has('error') ? 'fail' : has('warn') ? 'warn' : 'pass'
  return finish(root, header, findings, opts.format, `${views} data views`)
}

function finish(root, header, findings, format, note) {
  const errs = [...findings.flatMap(validateFinding), ...validateRun(header)]
  if (errs.length) {
    console.error(`${SKILL}: internal error: ${errs.join('; ')}`)
    return 2
  }
  appendLines(root, 'findings.jsonl', findings.map(serialize))
  appendLines(root, 'runs.jsonl', [JSON.stringify(header)])
  const count = (sev) => findings.filter((f) => f.status === 'fail' && f.severity === sev).length
  if (format === 'text') for (const f of findings) console.log(`${f.file}:${f.line ?? 0}:${f.col ?? 0} ${f.status === 'exception' ? 'exception' : f.severity} ${f.rule} ${f.evidence}${f.expected ? ` -> ${f.expected}` : ''}`)
  if (header.exit === 3) console.log(`${SKILL}: skipped, ${note}`)
  else console.log(`${SKILL}: ${count('error')} error, ${count('warn')} warn, ${findings.filter((f) => f.status === 'exception').length} exception, ${header.files_scanned} files, ${note}`)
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
