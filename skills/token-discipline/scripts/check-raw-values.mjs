#!/usr/bin/env node
// token-discipline check: no LLM, no network, no subprocess, writes only under .design-review/.
//   node scripts/check-raw-values.mjs [--root .] [--files <path...>] [--adapter auto|createui|generic] [--run <id>] [--format jsonl|text]
// Exit: 0 no error finding, 1 error finding, 2 usage or schema error, 3 cannot judge (no design system found).
import fs from 'node:fs'
import path from 'node:path'
import { buildSystem, detect, detectTokenSource, loadCatalog } from './_lib/adapter.mjs'
import { applyExceptions } from './_lib/exceptions.mjs'
import { RULES, SCHEMA_VERSION, compareFindings, serialize, validateFinding, validateRun } from './_lib/finding.mjs'
import { appendLines, assertReviewDir, readGitHead, writeJson } from './_lib/review-io.mjs'
import { detectThemeOverrides, prepareTokens, scanText } from './_lib/token-rules.mjs'
import { lineStarts, position } from './_lib/jsx.mjs'
import { insideRoot, walkFiles } from './_lib/walk.mjs'

const SKILL = 'token-discipline'
const SKILL_VERSION = '0.1.0'
const CHECKED = { createui: ['token/raw-color', 'token/raw-size', 'token/deprecated-alias'], generic: ['token/raw-color', 'token/raw-size'], none: [] }
const EXTS = ['.tsx', '.jsx', '.ts', '.js']
const NOT_AUTHORED = /\.(config|test|spec|stories)\.[^/]+$/
const RULE_TEXT = [
  { id: 'token/raw-color', ref: 'cui:styling.semantic-tokens', text: 'Use a semantic color token, not a hex, color function or palette step.' },
  { id: 'token/raw-size', ref: 'cui:styling.semantic-tokens', text: 'Use the spacing, radius and type scale, not a fixed pixel value.' },
  { id: 'token/deprecated-alias', ref: 'cui:styling.semantic-tokens', text: 'Deprecated color and type aliases still work; use the documented replacement.' },
]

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
  const catalog = loadCatalog(new URL('../references/createui-components.json', import.meta.url))
  const tokens = loadCatalog(new URL('../references/createui-tokens.json', import.meta.url))
  const det = detect(root, opts.adapter)
  const tokenSource = detectTokenSource(root)
  const system = buildSystem(root, det, catalog, { tokens, tokenSource, extraRules: det.adapter === 'createui' ? RULE_TEXT : det.adapter === 'generic' ? RULE_TEXT.slice(0, 2).map((r) => ({ ...r, ref: 'none' })) : [] })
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

  if (det.adapter === 'none') {
    writeJson(root, 'system.json', system)
    header.result = 'skipped'
    header.exit = 3
    return finish(root, header, [], opts.format, 'no design system found (no components.json, @create-ui package, React dependency or DESIGN.md)')
  }

  // Generic project without any token source: a raw value may be the project's only way, so it is a warning, not an error.
  const downgrade = det.adapter === 'generic' && !tokenSource.found
  const overrides = det.adapter === 'createui' ? detectThemeOverrides(tokenSource.css, tokens) : new Set()
  const ctx = prepareTokens(tokens, { overrides })
  const rules = CHECKED[det.adapter]

  const { files, truncated } = walkFiles(root, { exts: EXTS, only: opts.files })
  if (truncated) console.error(`${SKILL}: more than 5000 files; only the first 5000 were scanned`)
  const base = { v: SCHEMA_VERSION, run, skill: SKILL, adapter: det.adapter }
  const skipped = { not_authored: 0, ui_dir: 0 }
  const findings = []
  let scanned = 0
  for (const file of files) {
    if (NOT_AUTHORED.test(file)) {
      skipped.not_authored++
      continue
    }
    // The library's own component sources define the tokens' use; they are implementations, not usages.
    if (det.adapter === 'createui' && det.ui_dir && (file === det.ui_dir || file.startsWith(det.ui_dir + '/'))) {
      skipped.ui_dir++
      continue
    }
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    scanned++
    const starts = lineStarts(text)
    const own = scanText(text, ctx, { rules }).map((h) => {
      const f = { ...base, rule: h.rule, status: 'fail', severity: downgrade ? 'warn' : h.severity, source: 'script', file, ...position(starts, h.offset), evidence: h.evidence, ref: RULES[h.rule].refs[det.adapter] }
      if (h.expected !== undefined && det.adapter === 'createui') f.expected = h.expected
      return f
    })
    const meta = applyExceptions({ file, text, findings: own, ownRules: rules, base: { ...base, ref: 'none' } })
    findings.push(...own, ...meta)
  }
  writeJson(root, 'system.json', { ...system, scan: { extensions: EXTS, skipped } })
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
  const note = downgrade ? 'no token source found (@theme, :root variables or DESIGN.md); raw values are warnings' : ''
  const skippedNote = skipped.not_authored + skipped.ui_dir ? `${skipped.not_authored} config/test/stories and ${skipped.ui_dir} ui-folder files skipped` : ''
  return finish(root, header, findings, opts.format, null, [note, skippedNote].filter(Boolean).join('; '))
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
    for (const f of findings) console.log(`${f.file}:${f.line ?? 0}:${f.col ?? 0} ${f.status === 'exception' ? 'exception' : f.severity} ${f.rule} ${f.evidence}${f.expected ? ` -> ${f.expected}` : ''}`)
  }
  if (header.exit === 3) console.log(`${SKILL}: skipped, ${skipNote}`)
  else console.log(`${SKILL}: ${count('error')} error, ${count('warn')} warn, ${findings.filter((f) => f.status === 'exception').length} exception, ${header.files_scanned} files${extra ? ` (${extra})` : ''}`)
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
