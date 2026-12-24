// Token discipline matchers and suggestions (rules token/raw-color, token/raw-size, token/deprecated-alias).
// Pure functions over one line of source and the generated token data (shared/data/createui-tokens.json).
// `expected` is only returned for an exact, unambiguous match; when unsure there is no suggestion.
import { clip } from './finding.mjs'

export const TOKEN_RULE_IDS = ['token/raw-color', 'token/raw-size', 'token/deprecated-alias']

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const longestFirst = (list) => [...list].sort((a, b) => b.length - a.length || (a < b ? -1 : 1))
const alt = (list) => longestFirst(list).map(esc).join('|')

// Optional variant chain (dark:, md:, hover:, [&>svg]:) in front of a utility.
const VARIANTS = '((?:[^\\s"\'`:{}]+:)*)'
const START = '(?<![\\w:-])'
// The variant chain backtracks quadratically over a huge unbroken run. No class list has one, so the class
// matchers see it as blank (same length, columns unchanged). Color and size literals still read the original line.
const UNBROKEN_RUN = /[^\s"'`{}]{500,}/g
const HEX = '#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})'
const COLOR_FN = '(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)'
const PALETTE_STEP = '(?:50|100|200|300|400|500|600|700|800|900|950|alpha-\\d+)'
const SPACING_PREFIXES = ['gap-x', 'gap-y', 'space-x', 'space-y', 'gap', 'px', 'py', 'pt', 'pr', 'pb', 'pl', 'ps', 'pe', 'p', 'mx', 'my', 'mt', 'mr', 'mb', 'ml', 'ms', 'me', 'm']
const RADIUS_DIRS = ['tl', 'tr', 'br', 'bl', 'ss', 'se', 'ee', 'es', 't', 'r', 'b', 'l', 's', 'e']
// Text right before a quoted literal. A px string is a raw size only after a spacing, radius or font size key (width, size, height are not scanned).
const SIZE_KEY = /(?:^|[^\w$])["']?(?:(?:padding|margin)[A-Za-z-]*|gap|rowGap|row-gap|columnGap|column-gap|fontSize|font-size|lineHeight|line-height|border(?:[A-Z][a-z]+){0,2}Radius|border(?:-[a-z]+){0,2}-radius)["']?\s*[:=]\s*\{?\s*$/
// A quoted hex counts as a color after a color-like key (color, fill, stroke, background, border, outline, shadow, gradient...), when it is a whole 6 or 8 digit literal, or as a var() fallback.
const COLOR_KEY = /(?:^|[^\w$])["']?[A-Za-z-]*(?:color|Color|fill|Fill|stroke|Stroke|background|Background|bg|Bg|border|Border|outline|Outline|shadow|Shadow|gradient|Gradient|tint|Tint|accent|Accent|caret|Caret)[A-Za-z-]*["']?\s*[:=]\s*\{?\s*$/
const NOT_A_COLOR_CONTEXT = /\b(?:href|id|to|htmlFor)\s*[=:]\s*\{?\s*$|\b(?:querySelector(?:All)?|getElementById|closest|matches)\s*\(\s*$/

function normalizeHex(hex) {
  let h = hex.slice(1).toUpperCase()
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
  return `#${h}`
}

// ctx: compiled regexes and lookup tables. `overrides` = theme alias names the project CSS redefines (detectThemeOverrides).
export function prepareTokens(data, { overrides = new Set() } = {}) {
  const prefixes = alt(data.color_utility_prefixes)
  const families = alt(data.palette_families)
  const oldColors = Object.keys(data.deprecated_aliases)
  const oldTypo = Object.keys(data.deprecated_typography)
  const hexIndex = new Map()
  for (const [name, t] of Object.entries(data.semantic)) {
    const h = t.light.toUpperCase()
    if (!hexIndex.has(h)) hexIndex.set(h, [])
    hexIndex.get(h).push(name)
  }
  const full = Object.entries(data.radius).find(([, v]) => v.every((n) => n === 9999))
  return {
    data,
    overrides,
    hexIndex,
    radiusFull: full ? full[0] : null,
    re: {
      colorArbitrary: new RegExp(`${START}${VARIANTS}(${prefixes})-\\[(${HEX}|${COLOR_FN}\\([^\\])]*\\))\\]`, 'g'),
      palette: new RegExp(`${START}${VARIANTS}(?:${prefixes})-(?:${families})-${PALETTE_STEP}(?![\\w-])`, 'g'),
      whiteBlack: new RegExp(`${START}${VARIANTS}(?:${prefixes})-(?:white|black)(?![\\w-])`, 'g'),
      sizeSpacing: new RegExp(`${START}${VARIANTS}(-?)(${alt(SPACING_PREFIXES)})-\\[(\\d+(?:\\.\\d+)?)px\\](?![\\w-])`, 'g'),
      sizeRounded: new RegExp(`${START}${VARIANTS}(rounded(?:-(?:${alt(RADIUS_DIRS)}))?)-\\[(\\d+(?:\\.\\d+)?)px\\](?![\\w-])`, 'g'),
      sizeText: new RegExp(`${START}${VARIANTS}text-\\[(\\d+(?:\\.\\d+)?)px\\](?![\\w-])`, 'g'),
      oldColor: oldColors.length ? new RegExp(`${START}${VARIANTS}((?:${prefixes})-(${alt(oldColors)}))(?![\\w-])`, 'g') : null,
      oldVar: oldColors.length ? new RegExp(`var\\(--color-(${alt(oldColors)})\\)`, 'g') : null,
      oldTypo: oldTypo.length ? new RegExp(`${START}${VARIANTS}text-(${alt(oldTypo)})(?![\\w-])`, 'g') : null,
    },
  }
}

// Theme aliases (--color-neutral-100: var(--color-zinc-100)) a project's CSS points somewhere else.
export function detectThemeOverrides(css, data) {
  const out = new Set()
  for (const [fam, target] of Object.entries(data.theme_aliases)) {
    for (const m of css.matchAll(new RegExp(`--color-${esc(fam)}-([a-z0-9-]+)\\s*:\\s*([^;}]+)`, 'g'))) {
      if (m[2].trim() !== `var(--color-${target}-${m[1]})`) out.add(`${fam}-${m[1]}`)
    }
  }
  return out
}

// `prefix-token` when the hex equals the light value of exactly one semantic token and no theme alias behind it is overridden.
export function suggestColor(hex, prefix, ctx) {
  const names = ctx.hexIndex.get(normalizeHex(hex))
  if (!names || names.length !== 1) return undefined
  const t = ctx.data.semantic[names[0]]
  if (t.theme_dependent && t.theme_vars.some((v) => ctx.overrides.has(v))) return undefined
  return `${prefix}-${names[0]}`
}

// Spacing on the 4px grid or a half step becomes the Tailwind step; radius 0 and full become tokens; everything else: no suggestion.
export function suggestSize(kind, prefix, px, ctx, negative = '') {
  if (kind === 'spacing') {
    if (px === 0) return `${negative}${prefix}-0`
    if (Number.isInteger(px) && px % 2 === 0) return `${negative}${prefix}-${px / 4}`
    return undefined
  }
  if (kind === 'radius') {
    if (px === 0) return `${prefix}-none`
    if (px === 9999 && ctx.radiusFull) return `${prefix}-${ctx.radiusFull}`
  }
  return undefined
}

function withLook(text, look) {
  return clip(look ? `${text} (look changes: ${look})` : text)
}

// One line -> [{ rule, col (1-based), evidence, severity, expected? }] ordered by column.
export function scanLine(line, ctx, { rules = TOKEN_RULE_IDS } = {}) {
  const want = new Set(rules)
  const hits = []
  const spans = []
  const add = (rule, index, text, severity, expected) => {
    const end = index + text.length
    if (spans.some(([a, b]) => index < b && end > a)) return
    spans.push([index, end])
    const h = { rule, col: index + 1, evidence: clip(text), severity }
    if (expected !== undefined) h.expected = clip(expected)
    hits.push(h)
  }
  const { re, data } = ctx
  const classes = line.replace(UNBROKEN_RUN, (run) => ' '.repeat(run.length))

  if (want.has('token/raw-color')) {
    for (const m of classes.matchAll(re.colorArbitrary)) {
      const [text, variants, prefix, value] = m
      const hex = value.startsWith('#') && line[m.index + text.length] !== '/' && !/(^|:)dark:/.test(variants) ? suggestColor(value, prefix, ctx) : undefined
      add('token/raw-color', m.index, text, 'error', hex)
    }
    for (const m of classes.matchAll(re.palette)) add('token/raw-color', m.index, m[0], 'error')
    for (const m of classes.matchAll(re.whiteBlack)) add('token/raw-color', m.index, m[0], 'warn')
  }

  // Quoted values (hex strings, color functions) and style px strings.
  for (const lit of line.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    const body = lit[2]
    const bodyStart = lit.index + 1
    // The key patterns are anchored at the end; a bounded tail keeps many literals on one line linear.
    const before = line.slice(Math.max(0, lit.index - 200), lit.index)
    if (want.has('token/raw-color') && !NOT_A_COLOR_CONTEXT.test(before)) {
      const keyed = COLOR_KEY.test(before)
      for (const m of body.matchAll(new RegExp(`(?<![\\w&#])${HEX}(?![\\w])`, 'g'))) {
        const head = body.slice(0, m.index)
        if (head.endsWith('url(')) continue
        const whole = head === '' && m[0].length === body.length && m[0].length !== 4 && m[0].length !== 5
        if (!keyed && !whole && !/var\(\s*--[\w-]+\s*,\s*$/.test(head)) continue
        add('token/raw-color', bodyStart + m.index, m[0], 'error')
      }
      for (const m of body.matchAll(new RegExp(`(?<![\\w-])${COLOR_FN}\\(\\s*[-\\d.][^)]*\\)`, 'g'))) add('token/raw-color', bodyStart + m.index, m[0], 'error')
    }
    if (want.has('token/raw-size') && SIZE_KEY.test(before) && /^\d+(?:\.\d+)?px$/.test(body) && parseFloat(body) > 0) {
      add('token/raw-size', lit.index, lit[0], 'error')
    }
  }

  if (want.has('token/raw-size')) {
    for (const m of classes.matchAll(re.sizeSpacing)) add('token/raw-size', m.index, m[0], 'error', suggestSize('spacing', m[3], Number(m[4]), ctx, m[2]))
    for (const m of classes.matchAll(re.sizeRounded)) add('token/raw-size', m.index, m[0], 'error', suggestSize('radius', m[2], Number(m[3]), ctx))
    for (const m of classes.matchAll(re.sizeText)) add('token/raw-size', m.index, m[0], 'error')
  }

  if (want.has('token/deprecated-alias')) {
    if (re.oldColor) {
      for (const m of classes.matchAll(re.oldColor)) {
        const e = data.deprecated_aliases[m[3]]
        const prefix = m[2].slice(0, m[2].length - m[3].length - 1)
        add('token/deprecated-alias', m.index, m[0], 'warn', e.to ? withLook(`${prefix}-${e.to}`, e.look_changes) : e.advice)
      }
      for (const m of line.matchAll(re.oldVar)) {
        const e = data.deprecated_aliases[m[1]]
        add('token/deprecated-alias', m.index, m[0], 'warn', e.to ? withLook(`var(--color-${e.to})`, e.look_changes) : e.advice)
      }
    }
    if (re.oldTypo) {
      for (const m of classes.matchAll(re.oldTypo)) {
        const e = data.deprecated_typography[m[2]]
        add('token/deprecated-alias', m.index, m[0], 'warn', withLook(e.alias ? `text-${e.alias}` : e.text, e.look_changes))
      }
    }
  }

  return hits.sort((a, b) => a.col - b.col || (a.rule < b.rule ? -1 : 1))
}

// Regex literal rule (documented in rules.md): a `/` starts a regex when the last non-space character before it is not a word
// character, `)` or `]` (a keyword such as `return` counts as an operator), it is not `</` or `/>`, and a closing `/` follows on the same line
// (escapes and [...] classes respected). Returns the index after the literal and its flags, or -1 (then it is a division).
const REGEX_KEYWORD = /(?:^|[^\w$])(?:return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await)$/
function regexEnd(line, j) {
  if (line[j + 1] === '>' || line[j + 1] === '/' || line[j + 1] === '*') return -1
  const prev = line.slice(0, j).trimEnd()
  if (prev.endsWith('<')) return -1
  if (/[\w$)\]]$/.test(prev) && !REGEX_KEYWORD.test(prev)) return -1
  let inClass = false
  for (let k = j + 1; k < line.length; k++) {
    const ch = line[k]
    if (ch === '\\') k++
    else if (ch === '[') inClass = true
    else if (ch === ']') inClass = false
    else if (ch === '/' && !inClass) {
      let e = k + 1
      while (e < line.length && /[a-z]/.test(line[e])) e++
      return e
    }
  }
  return -1
}

// ---- whole-file scanning -----------------------------------------------------
// className and style values often run over several lines (template literals, a JSX attribute string with a line break).
// chunkSource() groups such lines into one unit so scanLine sees the whole value; every other line is its own unit.
const MAX_CHUNK_LINES = 40

export function chunkSource(text, maxLines = MAX_CHUNK_LINES) {
  const lines = text.split('\n')
  const chunks = []
  let state = null // null | 'tpl' | 'dq' | 'block'
  let offset = 0
  let open = null // { start, from, to } while a unit spans several lines
  const flushLines = (from, to, start) => {
    let off = start
    for (let i = from; i <= to; i++) {
      chunks.push({ start: off, text: lines[i] })
      off += lines[i].length + 1
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const startOffset = offset
    offset += line.length + 1
    let j = 0
    while (j < line.length) {
      const c = line[j]
      if (state === 'block') {
        const k = line.indexOf('*/', j)
        if (k < 0) break
        state = null
        j = k + 2
      } else if (state === 'tpl' || state === 'dq') {
        const q = state === 'tpl' ? '`' : '"'
        if (c === '\\') j += 2
        else {
          if (c === q) state = null
          j++
        }
      } else if (c === '/' && regexEnd(line, j) > 0) {
        j = regexEnd(line, j)
      } else if (c === '/' && line[j + 1] === '*') {
        state = 'block'
        j += 2
      } else if (c === '/' && line[j + 1] === '/' && (j === 0 || /[\s;{}()]/.test(line[j - 1]))) break
      else if (c === '`') {
        state = 'tpl'
        j++
      } else if (c === '"' && line[j - 1] === '=') {
        state = 'dq'
        j++
      } else if (c === '"' || c === "'") {
        let k = j + 1
        while (k < line.length && line[k] !== c) k += line[k] === '\\' ? 2 : 1
        j = k < line.length ? k + 1 : j + 1 // unterminated on this line: an apostrophe, not a string
      } else j++
    }
    const spans = state === 'tpl' || state === 'dq'
    if (open) {
      open.to = i
      if (!spans) {
        chunks.push({ start: open.start, text: lines.slice(open.from, open.to + 1).join('\n') })
        open = null
      } else if (open.to - open.from + 1 > maxLines) {
        flushLines(open.from, open.to, open.start)
        open = null
        state = null
      }
    } else if (spans) open = { start: startOffset, from: i, to: i }
    else chunks.push({ start: startOffset, text: line })
  }
  if (open) flushLines(open.from, open.to, open.start)
  return chunks
}

// Comments are not scanned: // and /* */ ranges become spaces (newlines stay), so line and column positions do not move.
// Same string rules as chunkSource: a quote that does not close on its line is an apostrophe, `//` after a word character is not a comment.
export function blankComments(text) {
  const lines = text.split('\n')
  let state = null // null | 'tpl' | 'dq' | 'block'
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    let out = null
    const blank = (a, b) => {
      out ??= line.split('')
      for (let x = a; x < b; x++) out[x] = ' '
    }
    let j = 0
    while (j < line.length) {
      const c = line[j]
      if (state === 'block') {
        const k = line.indexOf('*/', j)
        if (k < 0) {
          blank(j, line.length)
          break
        }
        blank(j, k + 2)
        state = null
        j = k + 2
      } else if (state === 'tpl' || state === 'dq') {
        const q = state === 'tpl' ? '`' : '"'
        if (c === '\\') j += 2
        else {
          if (c === q) state = null
          j++
        }
      } else if (c === '/' && regexEnd(line, j) > 0) {
        j = regexEnd(line, j)
      } else if (c === '/' && line[j + 1] === '*') {
        const start = j
        const k = line.indexOf('*/', j + 2)
        if (k < 0) {
          blank(start, line.length)
          state = 'block'
          break
        }
        blank(start, k + 2)
        j = k + 2
      } else if (c === '/' && line[j + 1] === '/' && (j === 0 || /[\s;{}()]/.test(line[j - 1]))) {
        blank(j, line.length)
        break
      } else if (c === '`') {
        state = 'tpl'
        j++
      } else if (c === '"' && line[j - 1] === '=') {
        state = 'dq'
        j++
      } else if (c === '"' || c === "'") {
        let k = j + 1
        while (k < line.length && line[k] !== c) k += line[k] === '\\' ? 2 : 1
        j = k < line.length ? k + 1 : j + 1
      } else j++
    }
    if (out) lines[i] = out.join('')
  }
  return lines.join('\n')
}

// Whole file -> [{ rule, offset (0-based index in text), evidence, severity, expected? }] in source order.
export function scanText(text, ctx, opts) {
  const out = []
  for (const chunk of chunkSource(blankComments(text))) {
    for (const h of scanLine(chunk.text, ctx, opts)) {
      const { col, ...rest } = h
      out.push({ ...rest, offset: chunk.start + col - 1 })
    }
  }
  return out
}
