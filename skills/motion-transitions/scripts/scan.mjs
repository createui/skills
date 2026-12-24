// Text-only motion scanner for class strings, CSS and style / motion objects. No project code is executed.
import fs from 'node:fs'
import { findTags, literals } from './_lib/jsx.mjs'

export const MIN_MS = 100
export const MAX_MS = 300

const LAYOUT = new Set(['width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'top', 'right', 'bottom', 'left', 'inset', 'margin', 'padding', 'gap', 'font-size', 'border-width'])
const isLayout = (p) => LAYOUT.has(p) || /^(margin|padding)-/.test(p)
// Disclosure keyframes have to change height (Create UI ships accordion-down and accordion-up this way).
const DISCLOSURE = /^(accordion|collapsible)-/
// A class string is covered only by the element that carries it. A media query or the motion hook covers
// CSS declarations and motion props anywhere in the file.
const CLASS_HANDLED = /motion-reduce:|motion-safe:|prefers-reduced-motion/
const MOVE_CLASS = /(?<![\w-])-?(?:translate|scale|rotate)(?:-[xyz])?-(\([^)]*\)|\[[^\]]*\]|[\w./]+)/g
const AT_REST = /^(?:0|100|none)$/
const MOTION_TOKEN = /^(?:\(--motion-(?:press-scale|offset|scale-from)\)|\[var\(--motion-(?:press-scale|offset|scale-from)\)\])$/
const FILE_HANDLED = /prefers-reduced-motion|useReducedMotion|reducedMotion/
// Create UI --duration-* values in ms (references/rules.md).
const TOKEN_MS = JSON.parse(fs.readFileSync(new URL('../references/createui-tokens.json', import.meta.url), 'utf8')).duration_ms
const TOKEN_CLASS = /^duration-(?:\(--duration-([a-z]+)\)|\[var\(--duration-([a-z]+)\)\])$/
const ENTER = /(^|\s)animate-in(\s|$)|data-\[state=open\]|data-open:|data-\[entering\]|data-entering:|starting:/

// Blank comment bodies, keeping offsets and newlines.
export function maskComments(text, css) {
  const re = css ? /\/\*[\s\S]*?(\*\/|$)/g : /\/\*[\s\S]*?(\*\/|$)|(?<=^|[\s;{}()])\/\/[^\n]*/gm
  return text.replace(re, (m) => m.replace(/[^\n]/g, ' '))
}

const toMs = (n, unit) => Math.round(Number(n) * (unit === 's' ? 1000 : 1))
const inRange = (ms) => ms === 0 || (ms >= MIN_MS && ms <= MAX_MS)

export const hasGlobalReducedMotion = (css) => {
  const t = maskComments(css, true)
  for (const m of t.matchAll(/@media[^{]*prefers-reduced-motion\s*:\s*reduce[^{]*\{/g)) {
    const body = block(t, m.index + m[0].length - 1)
    if (/(^|[{},])\s*\*(\s*,\s*[^{}]+)?\s*\{[^}]*(animation|transition)/.test(body)) return true
  }
  return false
}

// Offsets of the class helper calls, such as cn() or cva(), for class strings that sit outside a tag.
function helperCalls(text) {
  const calls = []
  for (const m of text.matchAll(/(?<![\w.])(?:cn|cva|clsx|cx|tv|twMerge)\s*\(/g)) {
    let depth = 0
    let end = m.index + m[0].length - 1
    for (; end < text.length; end++) {
      if (text[end] === '(') depth++
      else if (text[end] === ')' && --depth === 0) break
    }
    calls.push({ start: m.index, end: end + 1 })
  }
  return calls
}

const smallest = (ranges, offset) => ranges.filter((r) => r.start <= offset && offset < r.end).sort((a, b) => a.end - a.start - (b.end - b.start))[0]

// The { ... } block that starts at the brace at index i.
function block(text, i) {
  let depth = 0
  for (let j = i; j < text.length; j++) {
    if (text[j] === '{') depth++
    else if (text[j] === '}' && --depth === 0) return text.slice(i, j + 1)
  }
  return text.slice(i)
}

export function scanMotion(raw, { css, globalReduced = false, durationTokens = false }) {
  const text = maskComments(raw, css)
  const hits = []
  const tags = css ? [] : findTags(raw).filter((t) => t.end)
  const calls = css ? [] : helperCalls(text)
  // Names bound to useReducedMotion(): an element that reads one handles reduced motion itself.
  const flags = [...text.matchAll(/(?<![\w$])([A-Za-z_]\w*)\s*=\s*useReducedMotion\s*\(/g)].map((m) => m[1])
  const unhandled = new Map() // one finding per element; one per file for CSS
  const moves = (key, offset, evidence) => {
    const seen = unhandled.get(key)
    if (!seen || offset < seen.offset) unhandled.set(key, { offset, evidence })
  }
  const classMoves = (offset, evidence, literal) => {
    const unit = smallest(tags, offset) ?? smallest(calls, offset) ?? literal
    const body = text.slice(unit.start, unit.end)
    const moving = [...body.matchAll(MOVE_CLASS)].map((m) => m[1])
    // The Create UI movement tokens reset themselves with reduced motion.
    const shifted = moving.filter((v) => !AT_REST.test(v))
    if (durationTokens && shifted.length && !/(^|:)!?animate-/.test(evidence) && shifted.every((v) => MOTION_TOKEN.test(v))) return
    if (!CLASS_HANDLED.test(body) && !flags.some((n) => new RegExp(`\\b${n}\\b`).test(body))) moves(unit.start, offset, evidence)
  }
  const cssMoves = (offset, evidence) => {
    if (!FILE_HANDLED.test(text)) moves('css', offset, evidence)
  }
  const propMoves = (offset, evidence) => {
    if (!FILE_HANDLED.test(text)) moves(smallest(tags, offset)?.start ?? offset, offset, evidence)
  }
  const add = (rule, severity, offset, evidence, expected) => hits.push({ rule, severity, offset, evidence, expected })
  const duration = (offset, evidence, ms) => {
    if (!inRange(ms)) add('motion/duration-range', 'warn', offset, evidence, `${MIN_MS}-${MAX_MS}ms${durationTokens ? ' (--duration-fast, --duration-base, --duration-slow)' : ''}`)
  }
  const transitionAll = (offset, evidence) => add('motion/transition-all', 'error', offset, evidence, 'name the properties, such as transition-[transform,opacity]')
  const layout = (offset, evidence) => add('motion/layout-property', 'error', offset, evidence, 'animate transform or opacity')
  const infinite = (offset, evidence) => add('motion/infinite', 'warn', offset, evidence, 'stop it, or give a way to pause it')
  const easeIn = (offset, evidence) => add('motion/ease-in-enter', 'warn', offset, evidence, 'ease-out for entering elements')

  // Class strings
  if (!css) {
    for (const lit of literals(raw)) {
      const value = lit[0].slice(1, -1)
      const classes = []
      for (const m of value.matchAll(/[^\s]+/g)) {
        const parts = m[0].split(/:(?![^[(]*[\])])/)
        classes.push({ token: m[0], name: parts.pop().replace(/^!|!$/g, ''), variants: parts, offset: lit.index + 1 + m.index })
      }
      let enterMs = null
      const exits = []
      for (const c of classes) {
        const safe = c.variants.includes('motion-safe')
        const exit = c.variants.some((v) => /state=closed|data-closed|exiting/.test(v))
        if (c.name === 'transition-all') transitionAll(c.offset, c.token)
        const arbitrary = c.name.match(/^transition-\[([^\]]+)\]$/)
        const props = arbitrary ? arbitrary[1].split(',') : []
        if (props.includes('all')) transitionAll(c.offset, c.token)
        if (props.some(isLayout)) layout(c.offset, c.token)
        const d = c.name.match(/^duration-(?:(\d+)|\[(\d*\.?\d+)(ms|s)\])$/)
        const token = durationTokens ? c.name.match(TOKEN_CLASS) : null
        const ms = d ? (d[1] !== undefined ? Number(d[1]) : toMs(d[2], d[3])) : token ? TOKEN_MS[token[1] ?? token[2]] : undefined
        if (ms !== undefined) {
          duration(c.offset, c.token, ms)
          if (exit) exits.push({ c, ms })
          else enterMs = ms
        }
        if (/^animate-(ping|pulse|bounce)$/.test(c.name) && !safe) infinite(c.offset, c.token)
        if (/^animate-\[.*infinite.*\]$/.test(c.name) && !safe) infinite(c.offset, c.token)
        // animate-spin is a loading indicator and is left out.
        if ((/^animate-(?!none$|spin$)/.test(c.name) || c.name === 'transition-transform' || props.some((p) => /^(transform|translate|scale|rotate)$/.test(p))) && !safe) classMoves(c.offset, c.token, { start: lit.index, end: lit.index + lit[0].length })
      }
      for (const e of exits) if (enterMs !== null && e.ms > enterMs) add('motion/exit-slower', 'warn', e.c.offset, e.c.token, `exit no longer than enter (${enterMs}ms)`)
      const enter = ENTER.test(value)
      for (const c of classes) if (c.name === 'ease-in' && enter && !c.variants.some((v) => /state=closed|data-closed|exiting/.test(v))) easeIn(c.offset, c.token)
    }
  }

  // CSS declarations and inline style strings
  for (const m of text.matchAll(/(?<![\w-])(transition|animation)(-property|-duration|Property|Duration)?\s*:\s*(["'`]?)([^;{}\n"'`]+)\3/g)) {
    const [whole, kind, suffix = '', , value] = m
    const sub = suffix.replace('-', '').toLowerCase()
    const evidence = whole.trim()
    const segments = value.split(/,(?![^(]*\))/).map((s) => s.trim())
    if (kind === 'transition' && sub !== 'duration') {
      for (const s of segments) {
        const first = s.split(/\s+/)[0]
        if (first === 'all' || (!sub && /^\d*\.?\d+m?s$/.test(first))) transitionAll(m.index, evidence)
        if (isLayout(first)) layout(m.index, evidence)
        if (/^(transform|translate|scale|rotate|all)$/.test(first)) cssMoves(m.index, evidence)
      }
    }
    if (kind === 'animation' && sub !== 'duration' && value.trim() !== 'none') cssMoves(m.index, evidence)
    if (/(^|\s)infinite(\s|$|,)/.test(value)) infinite(m.index, evidence)
    else if (sub !== 'property') {
      for (const s of segments) {
        const timed = durationTokens ? s.replace(/var\(\s*--duration-([a-z]+)[^)]*\)/g, (v, name) => (name in TOKEN_MS ? `${TOKEN_MS[name]}ms` : v)) : s
        const t = timed.match(/(?<![\w.-])(\d*\.?\d+)(ms|s)(?![\w-])/) // the first time is the duration, the second a delay
        if (t) duration(m.index, evidence, toMs(t[1], t[2]))
      }
    }
  }

  // CSS rules for entering elements
  for (const m of text.matchAll(/(state=["']?open|data-entering|data-open|@starting-style)[^{};]*\{/g)) {
    const at = m.index + m[0].length - 1
    const e = block(text, at).match(/(?<![\w-])ease-in(?![\w-])/)
    if (e) easeIn(at + e.index, 'ease-in in an entering rule')
  }

  // Keyframes
  for (const m of text.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    const body = block(text, m.index + m[0].length - 1)
    if (/(?<![\w-])(transform|translate|scale|rotate)\s*:/.test(body)) cssMoves(m.index, `@keyframes ${m[1]}`)
    if (DISCLOSURE.test(m[1])) continue
    const p = [...body.matchAll(/(?<![\w-])([a-z][a-z-]*)\s*:/g)].find((x) => isLayout(x[1]))
    if (p) layout(m.index, `@keyframes ${m[1]} animates ${p[1]}`)
  }

  // motion / framer-motion props
  if (!css) {
    for (const m of text.matchAll(/(?<![\w-])transition\s*(?:=\s*\{\s*\{|:\s*\{)([^{}]*)\}/g)) {
      const body = m[1]
      const d = body.match(/(?<![\w-])duration\s*:\s*(\d*\.?\d+)/)
      if (/repeat\s*:\s*Infinity/.test(body)) infinite(m.index, 'repeat: Infinity')
      else if (d) duration(m.index, `duration: ${d[1]}`, toMs(d[1], 's'))
      if (/ease\s*:\s*["']easeIn["']/.test(body)) {
        const tag = text.slice(text.lastIndexOf('<', m.index), m.index)
        if (/\sinitial\s*=/.test(tag)) easeIn(m.index, "ease: 'easeIn'")
      }
    }
    for (const m of text.matchAll(/(?<![\w-])(animate|exit|whileHover|whileTap)\s*=\s*\{\s*\{([^{}]*)\}/g)) {
      const p = m[2].match(/(?<![\w-])(width|height|top|right|bottom|left|margin|padding)\s*:/)
      if (p) layout(m.index, `${m[1]}={{ ${p[1]} }}`)
      if (/(?<![\w-])(x|y|scale|rotate|width|height)\s*:/.test(m[2])) propMoves(m.index, `${m[1]}={{ ... }}`)
    }
  }

  if (!globalReduced) {
    for (const u of [...unhandled.values()].sort((a, b) => a.offset - b.offset)) add('motion/reduced-motion', 'error', u.offset, u.evidence, 'classes: motion-reduce: / motion-safe: on the element; CSS and motion props: prefers-reduced-motion or useReducedMotion')
  }
  return hits
}
