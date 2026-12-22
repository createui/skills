#!/usr/bin/env node
// governance report: no LLM, no network, no subprocess. Reads .design-review/{findings,runs}.jsonl and writes report.md + report.json there.
//   node scripts/report.mjs [--root .] [--format text|json]
// Exit: 0 no open error, 1 open error finding, 2 usage or schema error, 3 nothing to report (no run recorded).
import path from 'node:path'
import { RULES, cmp, compareFindings, validateFinding, validateRun } from './_lib/finding.mjs'
import { readLines, writeJson, writeText } from './_lib/review-io.mjs'

const SKILL = 'governance-report'

function parseArgs(argv) {
  const o = { root: '.', format: 'text' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (['--root', '--format'].includes(a) && argv[i + 1] !== undefined) o[a.slice(2)] = argv[++i]
    else return { error: `bad argument: ${a}` }
  }
  if (!['text', 'json'].includes(o.format)) return { error: `bad --format: ${o.format}` }
  return { opts: o }
}

function load(root, name, validate) {
  return readLines(root, name).map((row, i) => {
    const errs = validate(row)
    if (errs.length) throw new Error(`${name} line ${i + 1}: ${errs.join('; ')}`)
    return row
  })
}

const keyOf = (f) => JSON.stringify([f.skill, f.rule, f.status, f.source, f.file, f.line ?? 0, f.col ?? 0, f.evidence])

function build(runs, findings) {
  // The latest run of each skill is its current state; the files are append-only.
  const latest = new Map(runs.map((r) => [r.skill, r]))
  const current = new Map()
  let olderModel = 0
  for (const f of findings) {
    if (latest.get(f.skill)?.run === f.run) current.set(keyOf(f), f)
    else if (f.source === 'model') olderModel++
  }
  const open = [...current.values()].sort(compareFindings)

  const rules = Object.entries(RULES).map(([rule, meta]) => {
    const mine = open.filter((f) => f.rule === rule)
    const fail = mine.filter((f) => f.status === 'fail')
    const exception = mine.length - fail.length
    const checked = [...latest.values()].some((r) => r.result !== 'skipped' && r.rules_checked.includes(rule))
    // Meta rules belong to every skill and only exist when a marker is wrong.
    const state = fail.length ? 'failed' : exception ? 'exception' : checked ? 'passed' : meta.skill === '*' ? null : 'not checked'
    return { rule, skill: meta.skill, state, script_findings: fail.filter((f) => f.source === 'script').length, model_findings: fail.filter((f) => f.source === 'model').length, exceptions: exception }
  }).filter((r) => r.state !== null).sort((a, b) => cmp(a.rule, b.rule))

  const skills = [...new Set([...Object.values(RULES).map((m) => m.skill).filter((s) => s !== '*'), ...latest.keys()])].sort(cmp).map((skill) => {
    const r = latest.get(skill)
    return r ? { skill, run: r.run, started: r.started, result: r.result, files_scanned: r.files_scanned, adapter: r.adapter, git_head: r.git_head } : { skill, run: null, result: 'not run' }
  })

  const fails = open.filter((f) => f.status === 'fail')
  const totals = Object.fromEntries(['error', 'warn', 'info'].map((s) => [s, fails.filter((f) => f.severity === s).length]))
  totals.exception = open.length - fails.length
  return { v: 1, totals, older_model_findings: olderModel, skills, rules, findings: open }
}

const cell = (v) => String(v ?? '').replace(/\r?\n/g, ' ').replace(/[\\|`<>[\]]/g, '\\$&')
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n')

function markdown(rep) {
  const t = rep.totals
  const out = [
    '# Design governance report',
    '',
    `Open findings: ${t.error} error, ${t.warn} warn, ${t.info} info. Exceptions: ${t.exception}.`,
    'A passed rule means the script found nothing in the files it read. It is not proof of quality or WCAG conformance.',
    '',
    '## Skills',
    '',
    table(['Skill', 'Last run', 'Result', 'Files'], rep.skills.map((s) => [s.skill, s.started ?? 'never', s.result, s.files_scanned ?? 0])),
    '',
    '## Rules',
    '',
    table(['Rule', 'State', 'Script', 'Model judgment', 'Exceptions'], rep.rules.map((r) => [r.rule, r.state, r.script_findings, r.model_findings, r.exceptions])),
    '',
    '## Findings',
    '',
    rep.findings.length
      ? table(['Severity', 'Rule', 'Where', 'Source', 'Evidence', 'Expected or reason'], rep.findings.map((f) => [f.status === 'exception' ? 'exception' : f.severity, f.rule, `${f.file}:${f.line ?? 0}`, f.source, f.evidence, f.exception ? `${f.exception.code}: ${f.exception.note}` : f.expected]))
      : 'No findings in the latest runs.',
  ]
  if (rep.older_model_findings) out.push('', `Not included: ${rep.older_model_findings} model judgment(s) from earlier runs. They were not rechecked.`)
  return out.join('\n') + '\n'
}

function main(argv) {
  const { opts, error } = parseArgs(argv)
  if (error) {
    console.error(`${SKILL}: ${error}`)
    return 2
  }
  const root = path.resolve(opts.root)
  const runs = load(root, 'runs.jsonl', validateRun)
  if (!runs.length) {
    console.log(`${SKILL}: no run recorded; nothing was checked (run a check skill first)`)
    return 3
  }
  const rep = build(runs, load(root, 'findings.jsonl', validateFinding))
  writeJson(root, 'report.json', rep)
  writeText(root, 'report.md', markdown(rep))
  const t = rep.totals
  const unchecked = rep.rules.filter((r) => r.state === 'not checked').length
  if (opts.format === 'json') console.log(JSON.stringify(rep))
  else console.log(`${SKILL}: ${t.error} error, ${t.warn} warn, ${t.exception} exception, ${unchecked} rules not checked; see .design-review/report.md`)
  return t.error ? 1 : 0
}

let code
try {
  code = main(process.argv.slice(2))
} catch (e) {
  console.error(`${SKILL}: ${e.message}`)
  code = 2
}
process.exit(code)
