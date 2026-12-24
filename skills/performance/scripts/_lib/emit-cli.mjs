// `emit.mjs` backend: lets a model record a judgment finding without hand-writing JSON (ADR Karar 1).
import path from 'node:path'
import { RULES, SCHEMA_VERSION, clip, serialize, validateFinding } from './finding.mjs'
import { appendLines, readJson, readLines } from './review-io.mjs'

const FLAGS = new Set(['root', 'run', 'rule', 'file', 'line', 'col', 'evidence', 'expected', 'severity', 'ref', 'exception'])

function parse(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i]?.replace(/^--/, '')
    if (!argv[i]?.startsWith('--') || !FLAGS.has(k) || argv[i + 1] === undefined) return { error: `bad argument: ${argv[i]}` }
    out[k] = argv[i + 1]
  }
  return { flags: out }
}

// Returns the exit code (0 ok, 2 usage or schema error).
export function runEmit(argv, { skill, stderr = console.error, stdout = console.log }) {
  const { flags, error } = parse(argv)
  if (error) {
    stderr(`emit: ${error}`)
    return 2
  }
  const root = path.resolve(flags.root ?? '.')
  const system = readJson(root, 'system.json')
  const adapter = system?.adapter ?? 'none'
  const lastRun = readLines(root, 'runs.jsonl').filter((r) => r.skill === skill).at(-1)
  const run = flags.run ?? lastRun?.run
  if (!run) {
    stderr(`emit: no ${skill} run found; run the check script first or pass --run`)
    return 2
  }
  const rule = flags.rule
  const finding = {
    v: SCHEMA_VERSION,
    run,
    skill,
    rule,
    status: flags.exception ? 'exception' : 'fail',
    severity: flags.severity,
    source: 'model',
    file: flags.file,
    evidence: flags.evidence === undefined ? undefined : clip(flags.evidence),
    ref: flags.ref ?? RULES[rule]?.refs?.[adapter] ?? 'none',
    adapter,
  }
  if (flags.line !== undefined) finding.line = Number(flags.line)
  if (flags.col !== undefined) finding.col = Number(flags.col)
  if (flags.expected !== undefined) finding.expected = clip(flags.expected)
  if (flags.exception) {
    const [code, ...note] = flags.exception.split(':')
    finding.exception = { code: code.trim(), note: note.join(':').trim() }
  }
  const errs = validateFinding(finding)
  if (errs.length) {
    stderr(`emit: invalid finding\n- ${errs.join('\n- ')}`)
    return 2
  }
  try {
    appendLines(root, 'findings.jsonl', [serialize(finding)])
  } catch (e) {
    stderr(`emit: ${e.message}`)
    return 2
  }
  stdout(`emit: recorded ${rule} in ${finding.file}`)
  return 0
}
