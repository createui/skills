// Text-only scan of one JSX file. Returns [{rule, severity, offset, evidence, expected}].
import fs from 'node:fs'
import { attr, findTags, literals } from './_lib/jsx.mjs'
import { CREATEUI_SIZES, LIMITS, TAILWIND_SIZES } from './rules.mjs'

// Content of these sits on its own layer, so its primary button does not compete with the page.
const LAYER = /^(Dialog|Modal|Drawer|Sheet|AlertDialog|Popover)(Content)?$/
// Only one tab panel shows at a time, but it shows next to what is around the tabs.
const PANEL = /^TabsContent$/
const COMPONENT = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s+[A-Z]|const\s+[A-Z]\w*\s*[=:])/gm
const WEIGHT = /^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/
const GAP = /^(?:gap(?:-[xy])?|space-[xy])-(\d+(?:\.5)?|(component|section|layout)-(?:none|xs|sm|md|lg|xl))$/
// Create UI spacing tokens in px: [small, medium, large screen]. The large screen value is the default one.
const SPACING = JSON.parse(fs.readFileSync(new URL('../references/createui-tokens.json', import.meta.url), 'utf8')).spacing

// End offset of the element opened by `tag`, counting nested elements of the same name.
function elementEnd(text, tag) {
  if (tag.selfClosing) return tag.end
  const name = tag.name.replace(/\./g, '\\.')
  const re = new RegExp(`<${name}(?=[\\s/>])|</${name}\\s*>`, 'g')
  re.lastIndex = tag.end
  let depth = 1
  let m
  while ((m = re.exec(text))) {
    if (m[0].startsWith('</')) depth--
    else if (!/^[^<>]*\/>/.test(text.slice(m.index + 1, m.index + 400))) depth++
    if (depth === 0) return m.index
  }
  return text.length
}

// [start, end] of every `.map(` call, by parenthesis depth.
function mapRanges(text) {
  const ranges = []
  const re = /\.map\(/g
  let m
  while ((m = re.exec(text))) {
    let depth = 1
    let i = m.index + m[0].length
    for (; i < text.length && depth; i++) {
      if (text[i] === '(') depth++
      else if (text[i] === ')') depth--
    }
    ranges.push([m.index, i])
  }
  return ranges
}

const lastBefore = (offsets, at) => offsets.filter((o) => o <= at).at(-1) ?? -1
const offsetsOf = (text, re) => [...text.matchAll(re)].map((m) => m.index)

function isPrimary(text, tag, adapter) {
  if (tag.name !== 'Button') return false
  // A spread may carry the variant, so the button cannot be judged.
  if (text.slice(tag.start, tag.end).includes('{...')) return false
  const variant = attr(tag, 'variant')
  const appearance = attr(tag, 'appearance')
  if ((variant && !variant.literal) || (appearance && !appearance.literal)) return false
  if (appearance && appearance.value !== 'solid') return false
  if (!variant) return true
  return variant.value === 'primary' || (adapter === 'generic' && variant.value === 'default')
}

// True when the text before `at` is JSX text: walking back over {expressions} reaches the end of a tag, with words
// on the way. A `>` that does not end a tag is a comparison.
function isJsxText(text, at, tagEnds) {
  let depth = 0
  for (let i = at - 1; i >= 0; i--) {
    if (text[i] === '}') depth++
    else if (text[i] === '{') {
      if (!depth--) return false
    } else if (!depth && text[i] === '>' && (tagEnds.has(i + 1) || /<\/?[\w.]*\s*>$/.test(text.slice(Math.max(0, i - 80), i + 1)))) {
      const words = text.slice(i + 1, at)
      // `</p> : b ? x` or `<A />\n) : (` is code after a tag, not text.
      return words.trim() !== '' && !/^\s*[)\]&|]|^\s+[?:]/.test(words)
    }
  }
  return false
}

// True when the tag opens the else branch of a ternary: it is drawn instead of the first branch, not next to it.
// A colon that ends a label in JSX text ("Total: <Button>", "Ready? Click: <Button>") is not that.
function isElseBranch(text, at, tagEnds) {
  const lead = /:\s*\(?\s*$/.exec(text.slice(Math.max(0, at - 80), at))
  if (!lead) return false
  const colon = at - lead[0].length
  if (isJsxText(text, colon, tagEnds)) return false
  // Plain words between the last tag or brace and the colon are a text label.
  let from = colon
  while (from > 0 && !'{}'.includes(text[from - 1]) && !(text[from - 1] === '>' && text[from - 2] !== '=')) from--
  const words = text.slice(from, colon).trim()
  if (words && !/^[)\]]|\?/.test(words)) return false
  // It must sit inside an open { expression } that holds a `?` before the colon.
  let depth = 0
  for (let i = colon - 1; i >= 0; i--) {
    if (text[i] === '}') depth++
    else if (text[i] !== '{') continue
    else if (depth) depth--
    else return /(?<!\?)\?(?![.?:])/.test(text.slice(i + 1, colon))
  }
  return false
}

function primaryCompetition(text, tags, adapter) {
  const rangesOf = (re) => tags.filter((t) => re.test(t.name)).map((t) => ({ start: t.start, end: elementEnd(text, t), panel: PANEL.test(t.name) }))
  const layers = [...rangesOf(LAYER), ...rangesOf(PANEL)].sort((a, b) => a.start - b.start)
  const maps = mapRanges(text)
  const components = offsetsOf(text, COMPONENT)
  const returns = offsetsOf(text, /\breturn\s*[(<]/g)
  const scopes = new Map()
  const inPanels = []
  const hits = []
  const tagEnds = new Set(tags.map((t) => t.end))
  const second = (offset, count) => ({ rule: 'design-critique/primary-competition', severity: 'warn', offset, evidence: `primary solid Button number ${count} in the same view`, expected: 'one primary action per view' })
  for (const tag of tags) {
    if (!isPrimary(text, tag, adapter)) continue
    if (isElseBranch(text, tag.start, tagEnds)) continue
    if (maps.some(([a, b]) => tag.start > a && tag.start < b)) {
      hits.push({ rule: 'design-critique/primary-competition', severity: 'warn', offset: tag.start, evidence: 'primary solid Button repeated by .map', expected: 'one primary action per view; give repeated actions a neutral or ghost style' })
      continue
    }
    const around = layers.filter((l) => tag.start > l.start && tag.start < l.end)
    const prefix = `${lastBefore(components, tag.start)}:${lastBefore(returns, tag.start)}`
    const view = (l) => `${prefix}:${l ? l.start : 'page'}`
    const inner = around.at(-1)
    if (inner?.panel) {
      inPanels.push({ offset: tag.start, key: view(inner), parent: view(around.filter((l) => !l.panel).at(-1)) })
      continue
    }
    const count = (scopes.get(view(inner)) ?? 0) + 1
    scopes.set(view(inner), count)
    if (count > 1) hits.push(second(tag.start, count))
  }
  // A panel starts from the buttons around the tabs, wherever they are written, and never adds to another panel.
  for (const { offset, key, parent } of inPanels) {
    const count = (scopes.get(key) ?? scopes.get(parent) ?? 0) + 1
    scopes.set(key, count)
    if (count > 1) hits.push(second(offset, count))
  }
  return hits
}

const sizeOf = (cls, adapter) => {
  if (!cls.startsWith('text-')) return undefined
  const name = cls.slice(5).split('/')[0]
  return TAILWIND_SIZES.get(name) ?? (adapter === 'createui' ? CREATEUI_SIZES.get(name) : undefined)
}

// Every class in every string literal (className, cn(), variants), with its offset.
function classes(text) {
  const out = []
  for (const m of literals(text)) {
    for (const c of m[0].slice(1, -1).matchAll(/[^\s"'`]+/g)) out.push({ name: c[0], offset: m.index + 1 + c.index })
  }
  return out
}

// Gap step in px and the group it counts in. Create UI tokens count per tier, because one step each for component,
// section and layout spacing is the intended ladder. In Create UI a raw number counts in the component tier, so
// mixing numbers with tokens cannot hide steps. A 1px divider gap is not a step.
function gapOf(cls, adapter) {
  const [, step, tier] = GAP.exec(cls) ?? []
  if (step === undefined) return undefined
  if (!tier) return { group: adapter === 'createui' ? 'component' : 'raw', px: Number(step) * 4 }
  const px = adapter === 'createui' ? SPACING[step]?.[2] : undefined
  return px === undefined ? undefined : { group: tier, px }
}

// One finding per file, for the group that goes over the limit first.
function gapVariety(list, adapter) {
  const groups = new Map()
  for (const c of list) {
    const gap = gapOf(c.name, adapter)
    if (!gap) continue
    if (!groups.has(gap.group)) groups.set(gap.group, [])
    groups.get(gap.group).push({ name: String(gap.px), offset: c.offset })
  }
  return [...groups]
    .flatMap(([group, steps]) => {
      const what = adapter !== 'createui' ? 'gap steps in px' : `${group} gap steps in px`
      return variety(steps, Number, LIMITS.gaps, 'design-critique/gap-variety', what)
    })
    .sort((a, b) => a.offset - b.offset)
    .slice(0, 1)
}

// One finding per file, at the first class that goes over the limit.
function variety(list, valueOf, limit, rule, what) {
  const seen = new Set()
  let over = null
  for (const c of list) {
    const v = valueOf(c.name)
    if (v === undefined || seen.has(v)) continue
    seen.add(v)
    if (seen.size === limit + 1) over = c.offset
  }
  if (over === null) return []
  return [{ rule, severity: 'warn', offset: over, evidence: `${seen.size} different ${what} in one file: ${[...seen].sort((a, b) => parseFloat(a) - parseFloat(b) || String(a).localeCompare(String(b))).join(', ')}`, expected: `at most ${limit} ${what}` }]
}

// Headings are compared inside one component: a card's own title says nothing about the page outline.
function invertedHierarchy(text, tags, adapter) {
  const components = offsetsOf(text, COMPONENT)
  const headings = []
  const hits = []
  for (const tag of tags) {
    if (!/^h[1-6]$/.test(tag.name)) continue
    const cls = attr(tag, 'className')
    if (!cls?.literal) continue
    const px = cls.value.split(/\s+/).map((c) => sizeOf(c, adapter)).find((v) => v !== undefined)
    if (px === undefined) continue
    const level = Number(tag.name[1])
    const scope = lastBefore(components, tag.start)
    const near = headings.filter((h) => h.scope === scope)
    const smaller = near.find((h) => h.level < level && h.px < px)
    const bigger = near.find((h) => h.level > level && h.px > px)
    const other = smaller ?? bigger
    if (other) hits.push({ rule: 'design-critique/inverted-hierarchy', severity: 'warn', offset: tag.start, evidence: `<${tag.name}> is ${px}px and <h${other.level}> is ${other.px}px`, expected: 'a deeper heading level is not larger than a higher one' })
    headings.push({ level, px, scope })
  }
  return hits
}

export function scanCritique(text, { adapter }) {
  const tags = findTags(text)
  const list = classes(text)
  return [
    ...primaryCompetition(text, tags, adapter),
    ...invertedHierarchy(text, tags, adapter),
    ...variety(list, (c) => sizeOf(c, adapter), LIMITS.sizes, 'design-critique/type-variety', 'text sizes in px'),
    ...variety(list, (c) => WEIGHT.exec(c)?.[1], LIMITS.weights, 'design-critique/type-variety', 'font weights'),
    ...gapVariety(list, adapter),
  ]
}
