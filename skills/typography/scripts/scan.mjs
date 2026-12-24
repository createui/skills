// Text-only checks. Returns hits: { rule, severity, offset, evidence, expected? }.
import { findTags, literals } from './_lib/jsx.mjs'
import { TYPE_TOKENS } from './rules.mjs'

const DASHES = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]|&[mn]dash;`)
const VISIBLE_ATTRS = ['title', 'placeholder', 'label', 'alt', 'aria-label', 'description']
const SCALE_LIKE = /^(?:(?:display|heading|paragraph|numeric|code)-[a-z0-9]+|body-(?:\d?x[sl]|sm|md|lg)|ui-(?:control|overline|caption)-[a-z0-9]+)$/
const DEFAULT_SIZE = /^text-(?:xs|sm|base|lg|[2-9]?xl)(?:\/\S+)?$/
const ARBITRARY = /^(?:text-\[(?:length:)?-?[\d.]+(?:px|rem|em)\](?:\/\S+)?|(?:leading|tracking)-\[[^\]]+\])$/
const LINE_OR_TRACKING = /^-?(?:leading-(?:none|tight|snug|normal|relaxed|loose|\d+)|tracking-(?:tighter|tight|normal|wide|wider|widest))$/
const STYLE_PROP = /\b(fontSize|lineHeight|letterSpacing)\s*:\s*(-?\d[\d.]*|["'`]-?[\d.]+(?:px|rem|em|%)?["'`])/g
const NUMBER_OUTPUT = /\.(?:toLocaleString|toFixed)\(|\bIntl\.NumberFormat\b|\bformat(?:Price|Currency|Number|Amount)\(|(?:^|[^\w$])[$€£₺]\s?\d[\d,.]*/
const TABULAR = /(?:^|[\s:"'`])(?:tabular-nums|font-numeric|font-mono)(?=$|[\s"'`])/
const CLAMP = /(?:^|[\s:"'`])(?:truncate|line-clamp-(?:[1-9]\d*|\[[^\]]+\]))(?=$|[\s"'`])/
const FULL_TEXT_WRAPPER = /Tooltip|HoverCard/

const base = (cls) => cls.slice(cls.lastIndexOf(':', cls.indexOf('[') === -1 ? cls.length : cls.indexOf('[')) + 1).replace(/^!|!$/g, '')

function scanClasses(text, adapter, hits) {
  for (const lit of literals(text)) {
    const body = lit[0].slice(1, -1)
    const re = /[^\s]+/g
    let m
    while ((m = re.exec(body))) {
      const cls = base(m[0])
      const offset = lit.index + 1 + m.index
      const hit = (rule, severity, expected) => hits.push({ rule, severity, offset, evidence: m[0], ...(expected ? { expected } : {}) })
      if (ARBITRARY.test(cls)) hit('typography/raw-size', 'error', adapter === 'createui' ? 'a text-{token} type class' : undefined)
      else if (adapter !== 'createui') continue
      else if (DEFAULT_SIZE.test(cls)) hit('typography/raw-size', 'warn', 'a text-{token} type class')
      else if (LINE_OR_TRACKING.test(cls)) hit('typography/raw-size', 'warn', 'remove it; the text-{token} class sets line height and letter spacing')
      else if (cls.startsWith('text-')) {
        const name = cls.slice(5).split('/')[0]
        if (SCALE_LIKE.test(name) && !TYPE_TOKENS.has(name)) hit('typography/unknown-token', 'error', 'a type token from references/rules.md')
      }
    }
  }
}

// Opening and closing tags in source order, so that each tag knows its ancestors.
function outline(text) {
  const events = findTags(text).map((t) => ({ at: t.start, tag: t }))
  for (const m of text.matchAll(/<\/([A-Za-z][\w.]*)\s*>/g)) events.push({ at: m.index, close: m[1], end: m.index + m[0].length })
  events.sort((a, b) => a.at - b.at)
  const stack = []
  const tags = []
  const segments = []
  for (const e of events) {
    if (e.tag) {
      tags.push({ ...e.tag, ancestors: stack.slice() })
      if (!e.tag.selfClosing) stack.push(e.tag)
      if (!e.tag.selfClosing || stack.length) segments.push({ from: e.tag.end, owner: stack.at(-1) })
    } else {
      const i = stack.map((t) => t.name).lastIndexOf(e.close)
      if (i === -1) continue
      stack.length = i
      if (stack.length) segments.push({ from: e.end, owner: stack.at(-1) })
    }
  }
  for (const s of segments) {
    const rest = /[<{}]/g
    rest.lastIndex = s.from
    const stop = rest.exec(text)
    s.text = text.slice(s.from, stop ? stop.index : text.length)
    // An expression child belongs to the same element: keep its source for number detection.
    s.expr = stop?.[0] === '{' ? text.slice(stop.index, text.indexOf('<', stop.index) + 1 || text.length) : ''
  }
  return { tags, segments }
}

const attrSource = (text, tag) => text.slice(tag.start, tag.end)

function scanHeadings(tags, hits) {
  let h1 = 0
  let previous = 0
  for (const t of tags) {
    const m = /^h([1-6])$/.exec(t.name)
    if (!m) continue
    const level = Number(m[1])
    const hit = (evidence, expected) => hits.push({ rule: 'typography/heading-order', severity: 'warn', offset: t.start, evidence, expected })
    if (level === 1 && ++h1 > 1) hit(`<h1> number ${h1} in this file`, 'one h1 per page')
    else if (previous && level > previous + 1) hit(`<h${level}> follows <h${previous}>`, `<h${previous + 1}>`)
    previous = level
  }
}

function scanNumbers(text, tags, segments, hits) {
  const seen = new Set()
  for (const s of segments) {
    if (!s.owner || seen.has(s.owner.start)) continue
    const found = NUMBER_OUTPUT.exec(s.text) ?? NUMBER_OUTPUT.exec(s.expr)
    if (!found) continue
    const owner = tags.find((t) => t.start === s.owner.start)
    if ([owner, ...owner.ancestors].some((t) => TABULAR.test(attrSource(text, t)))) continue
    seen.add(owner.start)
    hits.push({ rule: 'typography/tabular-nums', severity: 'warn', offset: owner.start, evidence: `<${owner.name}> prints a number without tabular figures`, expected: 'tabular-nums or font-numeric' })
  }
}

function scanTruncation(text, tags, hits) {
  for (const t of tags) {
    if (!CLAMP.test(attrSource(text, t))) continue
    if (t.attrs.some((a) => a.name === 'title') || t.ancestors.some((a) => FULL_TEXT_WRAPPER.test(a.name))) continue
    hits.push({ rule: 'typography/truncation', severity: 'warn', offset: t.start, evidence: `<${t.name}> cuts text without a title`, expected: 'a title with the full text, or another way to read it' })
  }
}

function punctuation(value, offset, hits) {
  const checks = [
    [/[A-Za-z]'[A-Za-z]|&apos;|&#39;/, 'warn', 'a curly apostrophe (U+2019)'],
    [/"[^"]+"|&quot;/, 'warn', 'curly quotes (U+201C and U+201D)'],
    [/\.\.\./, 'warn', 'an ellipsis character (U+2026)'],
    [DASHES, 'info', 'optional house style: a comma, a colon, a period or a hyphen'],
  ]
  for (const [re, severity, expected] of checks) {
    const m = re.exec(value)
    if (m) hits.push({ rule: 'typography/punctuation', severity, offset: offset + m.index, evidence: value.trim(), expected })
  }
}

function scanCopy(tags, segments, hits) {
  for (const s of segments) if (s.owner && !/^(code|pre|kbd|samp|script|style|CodeBlock|CodeSnippet)$/.test(s.owner.name)) punctuation(s.text, s.from, hits)
  for (const t of tags) for (const a of t.attrs) if (a.literal && VISIBLE_ATTRS.includes(a.name)) punctuation(a.value, a.valueOffset, hits)
}

export function scanTypography(text, { adapter, markup }) {
  const hits = []
  scanClasses(text, adapter, hits)
  for (const m of text.matchAll(STYLE_PROP)) {
    const before = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index)
    if (!/\/\/|\/\*/.test(before)) hits.push({ rule: 'typography/raw-size', severity: 'error', offset: m.index, evidence: m[0] })
  }
  if (markup) {
    const { tags, segments } = outline(text)
    scanHeadings(tags, hits)
    scanNumbers(text, tags, segments, hits)
    scanTruncation(text, tags, hits)
    scanCopy(tags, segments, hits)
  }
  return hits
}
