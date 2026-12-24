// Finding line + run header contract (ADR Karar 1). Schema version 1.
export const SCHEMA_VERSION = 1
export const SEVERITIES = ['error', 'warn', 'info']
export const STATUSES = ['fail', 'exception']
export const SOURCES = ['script', 'model']
export const ADAPTERS = ['createui', 'generic', 'none']
export const EXCEPTION_CODES = ['third-party', 'brand-asset', 'data-viz', 'generated', 'legacy-migration']
export const RESULTS = ['pass', 'warn', 'fail', 'skipped']
export const REF_PATTERN = /^(cui:[A-Za-z0-9._-]+|design-md:[A-Za-z0-9._-]+|wcag:\d+\.\d+\.\d+|none)$/
export const MAX_TEXT = 200

// Stable rule ids. A published id never changes; a removed one becomes deprecated.
export const RULES = {
  'component/hand-rolled': { skill: 'component-usage', refs: { createui: 'cui:never-hand-roll', generic: 'none', none: 'none' } },
  'component/not-installed': { skill: 'component-usage', refs: { createui: 'cui:installed-only', generic: 'none', none: 'none' } },
  'component/unknown-prop-value': { skill: 'component-usage', refs: { createui: 'cui:component-api', generic: 'none', none: 'none' } },
  'component/deprecated-prop-value': { skill: 'component-usage', refs: { createui: 'cui:component-api', generic: 'none', none: 'none' } },
  'token/raw-color': { skill: 'token-discipline', refs: { createui: 'cui:styling.semantic-tokens', generic: 'none', none: 'none' } },
  'token/raw-size': { skill: 'token-discipline', refs: { createui: 'cui:styling.semantic-tokens', generic: 'none', none: 'none' } },
  'token/deprecated-alias': { skill: 'token-discipline', refs: { createui: 'cui:styling.semantic-tokens', generic: 'none', none: 'none' } },
  'a11y/img-alt': { skill: 'accessibility-check', refs: { createui: 'wcag:1.1.1', generic: 'wcag:1.1.1', none: 'wcag:1.1.1' } },
  'a11y/control-name': { skill: 'accessibility-check', refs: { createui: 'wcag:4.1.2', generic: 'wcag:4.1.2', none: 'wcag:4.1.2' } },
  'a11y/field-label': { skill: 'accessibility-check', refs: { createui: 'wcag:1.3.1', generic: 'wcag:1.3.1', none: 'wcag:1.3.1' } },
  'a11y/click-non-interactive': { skill: 'accessibility-check', refs: { createui: 'wcag:2.1.1', generic: 'wcag:2.1.1', none: 'wcag:2.1.1' } },
  'a11y/positive-tabindex': { skill: 'accessibility-check', refs: { createui: 'wcag:2.4.3', generic: 'wcag:2.4.3', none: 'wcag:2.4.3' } },
  'a11y/outline-removed': { skill: 'accessibility-check', refs: { createui: 'wcag:2.4.7', generic: 'wcag:2.4.7', none: 'wcag:2.4.7' } },
  'a11y/focus-ring': { skill: 'accessibility-check', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'meta/invalid-exception': { skill: '*', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'typography/raw-size': { skill: 'typography', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'typography/unknown-token': { skill: 'typography', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'typography/heading-order': { skill: 'typography', refs: { createui: 'wcag:1.3.1', generic: 'wcag:1.3.1', none: 'none' } },
  'typography/tabular-nums': { skill: 'typography', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'typography/truncation': { skill: 'typography', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'typography/punctuation': { skill: 'typography', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/dark-variant': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/scope-variant': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/missing-token': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/dark-override': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/media-conflict': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/color-scheme': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/css-raw-color': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/hydration': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/js-color-branch': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/first-paint': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'theme/both-themes': { skill: 'theming', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'spacing/arbitrary-value': { skill: 'spacing-radius-density', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'radius/nested-mismatch': { skill: 'spacing-radius-density', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'radius/nested-unverified': { skill: 'spacing-radius-density', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'density/invalid-value': { skill: 'spacing-radius-density', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'density/control-height': { skill: 'spacing-radius-density', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'target/too-small': { skill: 'spacing-radius-density', refs: { createui: 'wcag:2.5.8', generic: 'wcag:2.5.8', none: 'wcag:2.5.8' } },
  'state/missing-empty': { skill: 'states-and-edge-cases', refs: { createui: 'cui:states', generic: 'none', none: 'none' } },
  'state/missing-loading': { skill: 'states-and-edge-cases', refs: { createui: 'cui:states', generic: 'none', none: 'none' } },
  'state/missing-error': { skill: 'states-and-edge-cases', refs: { createui: 'cui:states', generic: 'none', none: 'none' } },
  'state/button-spinner': { skill: 'states-and-edge-cases', refs: { createui: 'cui:states', generic: 'none', none: 'none' } },
  'state/matrix-incomplete': { skill: 'states-and-edge-cases', refs: { createui: 'cui:states', generic: 'none', none: 'none' } },
  'writing/link-text': { skill: 'ux-writing', refs: { createui: 'wcag:2.4.4', generic: 'wcag:2.4.4', none: 'none' } },
  'writing/vague-button': { skill: 'ux-writing', refs: { createui: 'wcag:2.4.6', generic: 'wcag:2.4.6', none: 'none' } },
  'writing/vague-confirm': { skill: 'ux-writing', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'writing/error-next-step': { skill: 'ux-writing', refs: { createui: 'wcag:3.3.3', generic: 'wcag:3.3.3', none: 'none' } },
  'writing/empty-state': { skill: 'ux-writing', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'writing/exclamation': { skill: 'ux-writing', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'writing/all-caps': { skill: 'ux-writing', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'writing/filler': { skill: 'ux-writing', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/media-dimensions': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/font-display': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/font-preload': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/layout-animation': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/icon-import': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/client-boundary': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/layout-shift': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/largest-paint': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'performance/bundle-weight': { skill: 'performance', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'motion/transition-all': { skill: 'motion-transitions', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'motion/layout-property': { skill: 'motion-transitions', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'motion/reduced-motion': { skill: 'motion-transitions', refs: { createui: 'wcag:2.3.3', generic: 'wcag:2.3.3', none: 'none' } },
  'motion/duration-range': { skill: 'motion-transitions', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'motion/exit-slower': { skill: 'motion-transitions', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'motion/ease-in-enter': { skill: 'motion-transitions', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'motion/infinite': { skill: 'motion-transitions', refs: { createui: 'wcag:2.2.2', generic: 'wcag:2.2.2', none: 'none' } },
  'meta/unused-exception': { skill: '*', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'meta/design-md-conflict': { skill: '*', refs: { createui: 'none', generic: 'none', none: 'none' } },
  // SKV01A-B11: a prop the 2.0 API renamed (own block at the end, see rules.md)
  'component/deprecated-prop': { skill: 'component-usage', refs: { createui: 'cui:component-api', generic: 'none', none: 'none' } },
  'color/unknown-token': { skill: 'color-family', refs: { createui: 'cui:styling.semantic-tokens', generic: 'none', none: 'none' } },
  'color/surface-as-text': { skill: 'color-family', refs: { createui: 'cui:styling.semantic-tokens', generic: 'none', none: 'none' } },
  'color/contrast': { skill: 'color-family', refs: { createui: 'wcag:1.4.3', generic: 'wcag:1.4.3', none: 'wcag:1.4.3' } },
  // v0.3 skills (own block; each skill's rules.mjs holds the same ids)
  'extract/repeated-raw-value': { skill: 'design-system-extract', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'extract/token-bypass': { skill: 'design-system-extract', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'extract/conflicting-token': { skill: 'design-system-extract', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'design-critique/primary-competition': { skill: 'design-critique', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'design-critique/inverted-hierarchy': { skill: 'design-critique', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'design-critique/type-variety': { skill: 'design-critique', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'design-critique/gap-variety': { skill: 'design-critique', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'design-critique/focal-point': { skill: 'design-critique', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'design-critique/emphasis': { skill: 'design-critique', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'design-critique/grouping': { skill: 'design-critique', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'design-critique/alignment': { skill: 'design-critique', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'parity/spacing': { skill: 'figma-parity', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'parity/radius': { skill: 'figma-parity', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'parity/color': { skill: 'figma-parity', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'parity/unbound-value': { skill: 'figma-parity', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'parity/variant': { skill: 'figma-parity', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'parity/code-connect': { skill: 'figma-parity', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'parity/export': { skill: 'figma-parity', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'sounds/autoplay': { skill: 'ui-sounds', refs: { createui: 'wcag:1.4.2', generic: 'wcag:1.4.2', none: 'wcag:1.4.2' } },
  'sounds/hover': { skill: 'ui-sounds', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'sounds/frequent': { skill: 'ui-sounds', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'sounds/loop': { skill: 'ui-sounds', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'sounds/user-setting': { skill: 'ui-sounds', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'sounds/volume': { skill: 'ui-sounds', refs: { createui: 'none', generic: 'none', none: 'none' } },
  'sounds/visual-equivalent': { skill: 'ui-sounds', refs: { createui: 'wcag:1.3.3', generic: 'wcag:1.3.3', none: 'wcag:1.3.3' } },
}

const FINDING_KEYS = ['v', 'run', 'skill', 'rule', 'status', 'severity', 'source', 'file', 'line', 'col', 'evidence', 'expected', 'ref', 'adapter', 'exception']
export const FINDING_REQUIRED = ['v', 'run', 'skill', 'rule', 'status', 'severity', 'source', 'file', 'evidence', 'ref', 'adapter']

const isPosInt = (n) => Number.isInteger(n) && n >= 1

export function validateFinding(f) {
  const errs = []
  if (f === null || typeof f !== 'object' || Array.isArray(f)) return ['finding must be an object']
  for (const k of Object.keys(f)) if (!FINDING_KEYS.includes(k)) errs.push(`unknown field: ${k}`)
  for (const k of FINDING_REQUIRED) if (f[k] === undefined) errs.push(`missing field: ${k}`)
  if (f.v !== undefined && f.v !== SCHEMA_VERSION) errs.push(`v must be ${SCHEMA_VERSION}`)
  for (const k of ['run', 'skill', 'file']) if (f[k] !== undefined && (typeof f[k] !== 'string' || f[k] === '')) errs.push(`${k} must be a non-empty string`)
  if (f.rule !== undefined && !(typeof f.rule === 'string' && Object.hasOwn(RULES, f.rule))) errs.push(`unknown rule id: ${f.rule}`)
  if (f.status !== undefined && !STATUSES.includes(f.status)) errs.push(`status must be one of ${STATUSES.join('|')}`)
  if (f.severity !== undefined && !SEVERITIES.includes(f.severity)) errs.push(`severity must be one of ${SEVERITIES.join('|')}`)
  if (f.source !== undefined && !SOURCES.includes(f.source)) errs.push(`source must be one of ${SOURCES.join('|')}`)
  if (f.adapter !== undefined && !ADAPTERS.includes(f.adapter)) errs.push(`adapter must be one of ${ADAPTERS.join('|')}`)
  if (f.line !== undefined && !isPosInt(f.line)) errs.push('line must be an integer >= 1')
  if (f.col !== undefined && !isPosInt(f.col)) errs.push('col must be an integer >= 1')
  if (f.col !== undefined && f.line === undefined) errs.push('col requires line')
  for (const k of ['evidence', 'expected']) {
    if (f[k] !== undefined && (typeof f[k] !== 'string' || f[k].length > MAX_TEXT)) errs.push(`${k} must be a string of at most ${MAX_TEXT} characters`)
  }
  if (f.ref !== undefined && !(typeof f.ref === 'string' && REF_PATTERN.test(f.ref))) errs.push('ref must be cui:<id>, design-md:<section>, wcag:<n.n.n> or none')
  if (typeof f.file === 'string' && (f.file.startsWith('/') || f.file.includes('..'))) errs.push('file must be relative to the project root')
  if (f.status === 'exception') {
    const e = f.exception
    if (!e || typeof e !== 'object') errs.push('exception is required when status is exception')
    else {
      if (!EXCEPTION_CODES.includes(e.code)) errs.push(`exception.code must be one of ${EXCEPTION_CODES.join('|')}`)
      if (typeof e.note !== 'string' || e.note.trim() === '') errs.push('exception.note must be a non-empty string')
    }
  } else if (f.exception !== undefined) errs.push('exception is only allowed when status is exception')
  return errs
}

export function validateRun(r) {
  const errs = []
  if (r === null || typeof r !== 'object') return ['run header must be an object']
  for (const k of ['v', 'run', 'skill', 'skill_version', 'adapter', 'started', 'git_head', 'dirty', 'files_scanned', 'rules_checked', 'result', 'exit']) {
    if (r[k] === undefined) errs.push(`missing field: ${k}`)
  }
  if (r.v !== SCHEMA_VERSION) errs.push(`v must be ${SCHEMA_VERSION}`)
  if (r.adapter !== undefined && !ADAPTERS.includes(r.adapter)) errs.push('bad adapter')
  if (r.result !== undefined && !RESULTS.includes(r.result)) errs.push('bad result')
  if (r.exit !== undefined && ![0, 1, 2, 3].includes(r.exit)) errs.push('bad exit')
  if (r.rules_checked !== undefined && !(Array.isArray(r.rules_checked) && r.rules_checked.every((x) => Object.hasOwn(RULES, x)))) errs.push('rules_checked must list known rule ids')
  if (r.dirty !== undefined && r.dirty !== null && typeof r.dirty !== 'boolean') errs.push('dirty must be boolean or null')
  if (r.git_head !== undefined && r.git_head !== null && typeof r.git_head !== 'string') errs.push('git_head must be string or null')
  return errs
}

export function cmp(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

// Deterministic order: file, line, col, rule.
export function compareFindings(a, b) {
  return cmp(a.file, b.file) || (a.line ?? 0) - (b.line ?? 0) || (a.col ?? 0) - (b.col ?? 0) || cmp(a.rule, b.rule)
}

export function clip(s, n = MAX_TEXT) {
  const one = String(s).replace(/\s+/g, ' ').trim()
  return one.length <= n ? one : one.slice(0, n - 3) + '...'
}

// Fixed key order keeps lines diff-friendly and byte-stable.
export function serialize(obj) {
  const out = {}
  for (const k of FINDING_KEYS) if (obj[k] !== undefined) out[k] = obj[k]
  for (const k of Object.keys(obj)) if (out[k] === undefined) out[k] = obj[k]
  return JSON.stringify(out)
}
