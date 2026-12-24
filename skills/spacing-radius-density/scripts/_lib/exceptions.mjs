import { EXCEPTION_CODES, RULES, clip } from './finding.mjs'

// Inline marker: `design-allow: <rule> <code>: <note>` (ADR Karar 3).
// Applies to its own line or the line right after it.
const MARKER = /design-allow:\s*(\S+)\s*([^\s:]*)\s*(?::\s*(.*?))?\s*(?:\*\/\}?\s*|-->\s*)?$/

export function parseMarkers(text) {
  const markers = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = MARKER.exec(lines[i])
    if (!m) continue
    markers.push({ line: i + 1, col: lines[i].indexOf('design-allow:') + 1, rule: m[1], code: m[2], note: (m[3] ?? '').trim(), used: false })
  }
  return markers
}

// Mutates findings (status -> exception when a valid marker covers them) and
// returns meta findings for broken or unused markers.
// `ownRules` limits "unused" reporting to markers that target this skill's rules.
export function applyExceptions({ file, text, findings, ownRules, base }) {
  const markers = parseMarkers(text)
  const meta = []
  for (const mk of markers) {
    const knownRule = Object.hasOwn(RULES, mk.rule)
    const codeOk = EXCEPTION_CODES.includes(mk.code)
    if (!knownRule || !codeOk || mk.note === '') {
      const why = !knownRule ? `unknown rule "${mk.rule}"` : !codeOk ? `code "${mk.code}" is not in ${EXCEPTION_CODES.join('|')}` : 'note is empty'
      meta.push({ ...base, rule: 'meta/invalid-exception', status: 'fail', severity: 'error', source: 'script', file, line: mk.line, col: mk.col, evidence: clip(`design-allow: ${mk.rule} ${mk.code}: ${mk.note}`), expected: clip(`design-allow: <rule> <${EXCEPTION_CODES.join('|')}>: <note> (${why})`) })
      mk.invalid = true
    }
  }
  for (const f of findings) {
    if (f.file !== file || f.line === undefined) continue
    const mk = markers.find((m) => !m.invalid && m.rule === f.rule && (m.line === f.line || m.line === f.line - 1))
    if (!mk) continue
    mk.used = true
    f.status = 'exception'
    f.exception = { code: mk.code, note: mk.note }
  }
  for (const mk of markers) {
    if (mk.invalid || mk.used || !ownRules.includes(mk.rule)) continue
    meta.push({ ...base, rule: 'meta/unused-exception', status: 'fail', severity: 'warn', source: 'script', file, line: mk.line, col: mk.col, evidence: clip(`design-allow: ${mk.rule} ${mk.code}: ${mk.note}`), expected: 'Remove the marker; it covers no finding' })
  }
  return meta
}
