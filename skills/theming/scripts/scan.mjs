// Matchers for the theming rules. Pure functions: text in, hits out. Comments are blanked so offsets stay true.
import { DARK_VARIANT } from './rules.mjs'

const blank = (s) => s.replace(/[^\n]/g, ' ')
export const stripCss = (t) => t.replace(/\/\*[\s\S]*?(\*\/|$)/g, blank)
export const stripJs = (t) => t.replace(/\/\*[\s\S]*?\*\/|(?<![:\\'"`\w])\/\/[^\n]*/g, blank)

// Flat list of declarations and at-rule statements with the chain of enclosing preludes.
export function parseCss(text) {
  const src = stripCss(text)
  const decls = []
  const statements = []
  const stack = []
  let start = 0
  let quote = ''
  let depth = 0
  const flush = (end) => {
    const raw = src.slice(start, end)
    const body = raw.trim()
    if (!body) return
    const offset = start + raw.indexOf(body[0])
    const colon = body.indexOf(':')
    if (body.startsWith('@') || !stack.length || colon < 0) statements.push({ text: body, offset })
    else decls.push({ prop: body.slice(0, colon).trim(), value: body.slice(colon + 1).trim(), offset, stack: [...stack] })
  }
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote || c === '\n') quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if (depth) continue
    else if (c === '{') {
      stack.push({ prelude: src.slice(start, i).trim().replace(/\s+/g, ' '), offset: start })
      start = i + 1
    } else if (c === ';' || c === '}') {
      flush(i)
      if (c === '}') stack.pop()
      start = i + 1
    }
  }
  flush(src.length)
  return { decls, statements }
}

const DARK_PART = /^(?::root|html|body)?(?:\.dark|\[data-(?:theme|mode)=["']?dark["']?\])$/
const LIGHT_PART = /^(?::root|html|\.light|(?::root|html)?\[data-(?:theme|mode)=["']?light["']?\])$/
const DARK_MEDIA = /^@media[^{]*prefers-color-scheme:\s*dark/

// 'dark-class' | 'dark-media' | 'light' | null: which theme's token block a declaration belongs to.
export function blockOf(decl) {
  const preludes = decl.stack.map((s) => s.prelude)
  const last = preludes.at(-1)
  const parts = last.split(',').map((p) => p.trim())
  const media = preludes.slice(0, -1).filter((p) => p.startsWith('@media'))
  if (media.some((p) => DARK_MEDIA.test(p))) return parts.some((p) => LIGHT_PART.test(p) || DARK_PART.test(p)) ? 'dark-media' : null
  if (media.length) return null
  if (parts.some((p) => LIGHT_PART.test(p))) return 'light'
  return parts.every((p) => DARK_PART.test(p)) ? 'dark-class' : null
}

const COLOR_FN = '(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)'
const HSL_TRIPLET = /^[\d.]+(?:deg)?\s+[\d.]+%\s+[\d.]+%$/

// A value that stays the same in every theme: a literal color or a palette step.
export function isFixedColor(value, families) {
  if (/^(#[0-9a-f]{3,8}\b|white\b|black\b)/i.test(value) || new RegExp(`^${COLOR_FN}\\(\\s*[\\d.+-]`, 'i').test(value) || HSL_TRIPLET.test(value)) return true
  const m = /^var\(\s*--(?:color-)?([a-z]+)(?:-alpha)?(?:-\d+)?\s*\)$/.exec(value)
  return !!m && families.has(m[1])
}

export function isPaletteName(prop, families) {
  const m = /^--(?:color-)?([a-z]+)(?:-alpha)?(?:-\d+)?$/.exec(prop)
  return !!m && families.has(m[1])
}

// Facts about the whole project, from every file, so that --files cannot hide them.
export function projectFacts(files) {
  const facts = { darkClass: false, tailwind4: null, darkVariant: null, v3Config: false, schemeDark: false, lightTokens: new Set(), darkTokens: new Set(), darkBlocks: false, nextThemes: false, nextThemesNoScheme: false, lightScope: false }
  for (const { file, text } of files) {
    if (file.endsWith('.css')) {
      const { decls, statements } = parseCss(text)
      for (const s of statements) {
        if (/^@import\s+["']tailwindcss["']/.test(s.text)) facts.tailwind4 ??= { file, offset: s.offset }
        if (/^@config\b/.test(s.text)) facts.v3Config = true
        if (/^@custom-variant\s+dark\b/.test(s.text)) facts.darkVariant = { file, offset: s.offset, text: s.text }
      }
      // The block form: @custom-variant dark { ... }
      if (!facts.darkVariant && /@custom-variant\s+dark\s*\{/.test(stripCss(text))) facts.darkVariant = { file, offset: 0, text: '{' }
      for (const d of decls) {
        const block = blockOf(d)
        if (block === 'dark-class') facts.darkClass = facts.darkBlocks = true
        if (block === 'dark-media') facts.darkBlocks = true
        if (d.prop === 'color-scheme' && /\bdark\b/.test(d.value)) facts.schemeDark = true
        if (d.prop.startsWith('--')) {
          if (block === 'light' || d.stack.some((s) => s.prelude.startsWith('@theme'))) facts.lightTokens.add(d.prop)
          if (block === 'dark-class' || block === 'dark-media') facts.darkTokens.add(d.prop)
        }
      }
    } else {
      const code = stripJs(text)
      if (/from\s+["']next-themes["']/.test(code)) {
        facts.nextThemes = true
        if (/enableColorScheme=\{\s*false\s*\}/.test(code)) facts.nextThemesNoScheme = true
      }
      if (/attribute=["'](?:class|data-theme|data-mode)["']|classList\.(?:add|toggle)\(\s*["']dark["']/.test(code)) facts.darkClass = true
      if (/(?<![\w-])scheme-(?:dark|light-dark|only-dark)(?![\w-])/.test(code)) facts.schemeDark = true
      if (/className=["'](?:[^"'\n]*\s)?light(?:\s[^"'\n]*)?["']/.test(code)) facts.lightScope = true
    }
  }
  return facts
}

const CSS_COLOR_PROP = /^(?:color|fill|stroke|caret-color|accent-color|(?:background|border|outline)(?:-[a-z-]+)?)$/
const CSS_LITERAL = new RegExp(`(?<![\\w-])(?:#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\\w-])|${COLOR_FN}\\(\\s*[\\d.+-][^)]*\\)|(?:white|black)(?![\\w(-]))`, 'i')

export function scanCss(text, file, facts, families) {
  const hits = []
  const { decls } = parseCss(text)
  const themed = facts.darkClass || facts.darkBlocks
  for (const d of decls) {
    const block = blockOf(d)
    if (d.prop.startsWith('--')) {
      if (!facts.darkBlocks || isPaletteName(d.prop, families) || !isFixedColor(d.value, families)) continue
      if (block === 'light' && !facts.darkTokens.has(d.prop)) hits.push({ rule: 'theme/missing-token', offset: d.offset, evidence: `${d.prop}: ${d.value}`, severity: 'error', expected: `Define ${d.prop} in the dark block too` })
      if ((block === 'dark-class' || block === 'dark-media') && !facts.lightTokens.has(d.prop)) hits.push({ rule: 'theme/missing-token', offset: d.offset, evidence: `${d.prop}: ${d.value}`, severity: 'error', expected: `Define ${d.prop} in the light block too` })
    } else if (themed && CSS_COLOR_PROP.test(d.prop) && block !== 'dark-class' && !d.stack.some((s) => /\.dark\b|prefers-color-scheme|@keyframes|forced-colors|@media print/.test(s.prelude))) {
      if (CSS_LITERAL.test(d.value.replace(/url\([^)]*\)/g, ''))) hits.push({ rule: 'theme/css-raw-color', offset: d.offset, evidence: `${d.prop}: ${d.value}`, severity: 'warn', expected: 'var(--color-<token>) that is defined for both themes' })
    }
  }
  if (facts.darkClass) {
    const seen = new Set()
    for (const d of decls) {
      const media = d.stack.find((s) => DARK_MEDIA.test(s.prelude))
      // color-scheme alone inside the media query does not repaint anything.
      if (!media || d.prop === 'color-scheme' || seen.has(media.offset)) continue
      seen.add(media.offset)
      const offset = media.offset + text.slice(media.offset).indexOf('@media')
      hits.push({ rule: 'theme/media-conflict', offset, evidence: media.prelude, severity: 'warn', expected: 'One source of truth: the dark class. Let the theme provider read prefers-color-scheme' })
    }
  }
  if (facts.tailwind4?.file === file && facts.darkClass && !facts.schemeDark && !(facts.nextThemes && !facts.nextThemesNoScheme)) {
    hits.push({ rule: 'theme/color-scheme', offset: facts.tailwind4.offset, evidence: '@import "tailwindcss" with a dark theme and no color-scheme: dark', severity: 'warn', expected: ':root { color-scheme: light } .dark { color-scheme: dark }' })
  }
  if (facts.darkVariant?.file === file && facts.lightScope && /\(\s*&:(?:is|where)\(\s*\.dark(?:\s*,\s*\.dark)?\s*\*?\s*(?:,\s*\.dark\s*\*)?\)\s*\)$/.test(facts.darkVariant.text)) {
    hits.push({ rule: 'theme/scope-variant', offset: facts.darkVariant.offset, evidence: facts.darkVariant.text, severity: 'warn', expected: DARK_VARIANT })
  }
  return hits
}

const SCOPED_PREFIX = /^(?:border|divide|outline|ring)/

export function scanCode(text, facts, tokens) {
  const hits = []
  const code = stripJs(text)
  const semantic = new Map(Object.entries(tokens.semantic))
  const prefixes = [...tokens.color_utility_prefixes].sort((a, b) => b.length - a.length).join('|')
  const re = new RegExp(`(?<![\\w-])((?:[^\\s"'\`:]{1,60}:){0,5})(${prefixes})-([a-z][a-z0-9-]*)(?![\\w-])`, 'g')
  for (const m of code.matchAll(re)) {
    const [text_, variants, prefix, name] = m
    if (!/(?:^|:)dark:/.test(variants)) continue
    const token = semantic.get(name) ?? (SCOPED_PREFIX.test(prefix) ? semantic.get('stroke-' + name) : undefined)
    if (token && token.light !== token.dark) hits.push({ rule: 'theme/dark-override', offset: m.index, evidence: text_, severity: 'warn', expected: `${name} already changes with the theme; drop the dark: class unless another token is meant` })
  }
  for (const m of code.matchAll(/\b(?:resolvedTheme|theme|colorMode)\s*===?\s*["'](?:dark|light)["']\s*\?\s*["'`](?:#|rgb|hsl|oklch|(?:[\w:-]* )?(?:bg|text|border|fill|stroke)-)[^"'`\n]{0,80}["'`]/g)) {
    hits.push({ rule: 'theme/js-color-branch', offset: m.index, evidence: m[0], severity: 'warn', expected: 'A semantic token class or a dark: variant; the theme is unknown during server render' })
  }
  if (facts.nextThemes) {
    for (const m of code.matchAll(/<html(?=[\s>])[^>]{0,500}>/g)) {
      if (!m[0].includes('suppressHydrationWarning')) hits.push({ rule: 'theme/hydration', offset: m.index, evidence: m[0].replace(/\s+/g, ' '), severity: 'warn', expected: '<html suppressHydrationWarning>' })
    }
  }
  // Reported once per file, on the first dark: utility, when the class cannot reach it.
  if (facts.tailwind4 && !facts.darkVariant && !facts.v3Config && facts.darkClass) {
    const m = /(?<![\w-])dark:[\w[-][^\s"'`]*/.exec(code)
    if (m) hits.push({ rule: 'theme/dark-variant', offset: m.index, evidence: m[0], severity: 'error', expected: DARK_VARIANT })
  }
  return hits.sort((a, b) => a.offset - b.offset)
}
