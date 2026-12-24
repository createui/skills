#!/usr/bin/env node
// Generates shared/data/createui-tokens.json from the product repo's token sources (never hand-edited).
//
//   node tools/gen-tokens.mjs --src <dir> --ref <git ref or sha> [--out shared/data/createui-tokens.json]
//
// <dir> holds six files, copied from the product repo (read only, no checkout needed):
//   B=origin/v2-beta
//   git -C ~/Projects/CreateUI show "${B}:apps/v4/registry/tokens.ts"                       > <dir>/tokens.ts
//   git -C ~/Projects/CreateUI show "${B}:packages/createui/src/migrations/color-map.ts"    > <dir>/color-map.ts
//   git -C ~/Projects/CreateUI show "${B}:apps/v4/lib/createui-spacing.ts"                  > <dir>/createui-spacing.ts
//   git -C ~/Projects/CreateUI show "${B}:apps/v4/lib/createui-typography.ts"               > <dir>/createui-typography.ts
//   git -C ~/Projects/CreateUI show "${B}:apps/v4/lib/createui-rounded.ts"                  > <dir>/createui-rounded.ts
//   git -C ~/Projects/CreateUI show "${B}:apps/v4/styles/globals.css"                       > <dir>/globals.css
// The .ts files are imported as modules (Node strips the types). tokens.ts imports color-map by a product-relative
// path, so the copy imported here points that one import at the sibling file; the hash recorded is of the original text.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isMain } from './is-main.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const TS_FILES = ['tokens.ts', 'color-map.ts', 'createui-spacing.ts', 'createui-typography.ts', 'createui-rounded.ts']
const ALL_FILES = [...TS_FILES, 'globals.css']
const BASE_UNIT = 4 // Tailwind --spacing, px

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
}

export async function loadSources(dir) {
  const hashes = {}
  const texts = {}
  for (const f of ALL_FILES) {
    const buf = fs.readFileSync(path.join(dir, f))
    hashes[f] = crypto.createHash('sha256').update(buf).digest('hex')
    texts[f] = buf.toString('utf8')
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-tokens-'))
  try {
    for (const f of TS_FILES) {
      const text = f === 'tokens.ts' ? texts[f].replace(/from\s*(["'])[^"']*color-map\1/, 'from "./color-map.ts"') : texts[f]
      fs.writeFileSync(path.join(tmp, f), text)
    }
    const load = (f) => import(pathToFileURL(path.join(tmp, f)).href)
    const [tokens, colorMap, spacing, typography, rounded] = await Promise.all(TS_FILES.map(load))
    return { modules: { tokens, colorMap, spacing, typography, rounded }, globalsCss: texts['globals.css'], hashes }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

// First `:root { ... }` block of globals.css (the theme aliases live there; later blocks are mode overrides).
function firstRootBlock(css) {
  const m = /^:root\s*\{/m.exec(css)
  if (!m) throw new Error('globals.css has no :root block')
  let depth = 1
  let i = m.index + m[0].length
  const start = i
  for (; i < css.length && depth > 0; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}') depth--
  }
  return css.slice(start, i - 1)
}

// "--color-neutral-100: var(--color-zinc-100)" -> { 'neutral-100': 'zinc-100' } and { neutral: 'zinc' }.
function parseThemeAliases(css, scales) {
  const perKey = {}
  const families = {}
  const re = /--color-([a-z0-9]+)-([a-z0-9-]+):\s*var\(--color-([a-z0-9]+)-([a-z0-9-]+)\)\s*;/g
  for (const [, fam, key, target, tkey] of firstRootBlock(css).matchAll(re)) {
    if (key !== tkey || fam === target || Object.hasOwn(scales, fam) || !Object.hasOwn(scales, target)) continue
    perKey[`${fam}-${key}`] = `${target}-${tkey}`
    if (families[fam] && families[fam] !== target) throw new Error(`theme alias ${fam} points at both ${families[fam]} and ${target}`)
    families[fam] = target
  }
  return { perKey, families }
}

const hexOf = (h) => h.toUpperCase()

// var(--color-neutral-100) -> { hex, themeVars }
function resolveVar(value, scales, theme, label) {
  const m = /^var\(--color-([a-z0-9-]+)\)$/.exec(value)
  if (!m) throw new Error(`${label}: cannot resolve ${value}`)
  const name = m[1]
  if (name === 'white') return { hex: '#FFFFFF', themeVars: [] }
  if (name === 'black') return { hex: '#000000', themeVars: [] }
  let target = name
  const themeVars = []
  if (Object.hasOwn(theme.perKey, name)) {
    target = theme.perKey[name]
    themeVars.push(name)
  }
  for (const fam of Object.keys(scales)) {
    if (target.startsWith(`${fam}-`)) {
      const hex = scales[fam][target.slice(fam.length + 1)]
      if (hex) return { hex: hexOf(hex), themeVars }
    }
  }
  throw new Error(`${label}: ${value} is not in the primitive scales`)
}

const sortedObject = (entries) => Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
const px = (n) => +n.toFixed(2)
const triple = (v, factor = 1) => (Array.isArray(v) ? v : [v, v, v]).map((n) => px(n * factor))

function fmtPx(arr) {
  return arr.every((n) => n === arr[0]) ? `${arr[0]}px` : `${arr.join('/')}px`
}

function buildDeprecatedTypography(tokens) {
  const out = {}
  for (const [name, def] of Object.entries(tokens)) {
    if (!def.deprecated) continue
    const target = def.alias ?? /text-([a-z0-9-]+)/.exec(def.deprecated)?.[1]
    const diffs = []
    if (target && tokens[target]) {
      const a = triple(def.fontSize)
      const b = triple(tokens[target].fontSize)
      if (a.join() !== b.join()) diffs.push(`fontSize ${fmtPx(a)} -> ${fmtPx(b)}`)
      const lh = (t) => (typeof t.lineHeight === 'string' ? t.lineHeight : fmtPx(triple(t.lineHeight)))
      if (lh(def) !== lh(tokens[target])) diffs.push(`lineHeight ${lh(def)} -> ${lh(tokens[target])}`)
    }
    const e = {}
    if (def.alias) e.alias = def.alias
    e.text = def.deprecated
    e.look_changes = diffs.length ? diffs.join(', ') : null
    out[name] = e
  }
  return sortedObject(Object.entries(out))
}

// Scale tables the skills need, read from the product CSS. An empty group is an error: the CSS layout
// changed and the skills would silently measure nothing.
function parseScales(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  // The first definition wins: reduced motion and breakpoint overrides come later in the file.
  const firsts = (source, re, value) => {
    const out = {}
    for (const m of source.matchAll(re)) out[m[1]] ??= value(m[2])
    return out
  }
  const shape = /:root,\s*\[data-shape="rounded"\]\s*\{([^}]*)\}/.exec(text)?.[1] ?? ''
  const overrides = {}
  for (const [, utility, name, target] of text.matchAll(/--(text|border|divide|outline|ring)-color-([a-z0-9-]+):\s*var\(--color-([a-z0-9-]+)\)/g)) {
    if (name === target) continue
    const key = `${utility === 'text' ? 'text' : 'border'}:${name}`
    if (overrides[key] && overrides[key] !== target) throw new Error(`utility color ${key} points at both ${overrides[key]} and ${target}`)
    overrides[key] = target
  }
  const groups = {
    radius_steps: firsts(text, /--radius-(none|xs|sm|md|lg|xl|[2-9]xl|full):\s*(\d+(?:\.\d+)?)px/g, Number),
    role_radius: firsts(shape, /--radius-([a-z0-9-]+):\s*(\d+(?:\.\d+)?)px/g, Number),
    duration_ms: firsts(text, /--duration-([a-z]+):\s*(\d+)ms/g, Number),
    utility_color_overrides: overrides,
  }
  for (const [name, group] of Object.entries(groups)) {
    if (!Object.keys(group).length) throw new Error(`globals.css: no ${name} found`)
    groups[name] = sortedObject(Object.entries(group))
  }
  return groups
}

export function buildTokens(sources, ref) {
  const { tokens, colorMap, spacing, typography, rounded } = sources.modules
  const scales = tokens.primitiveScales
  const theme = parseThemeAliases(sources.globalsCss, scales)

  const semantic = {}
  for (const [name, t] of Object.entries(tokens.semanticTokens)) {
    const light = resolveVar(t.light, scales, theme, `${name}.light`)
    const dark = resolveVar(t.dark, scales, theme, `${name}.dark`)
    const vars = [...new Set([...light.themeVars, ...dark.themeVars])].sort()
    const e = { light: light.hex, dark: dark.hex, theme_dependent: vars.length > 0 }
    if (vars.length) e.theme_vars = vars
    semantic[name] = e
  }
  const sortedSemantic = sortedObject(Object.entries(semantic))

  const deprecatedAliases = {}
  for (const old of Object.keys(tokens.deprecatedColorAliases).sort()) {
    const rename = colorMap.COLOR_RENAMES[old]
    if (rename) {
      const e = { to: rename.to }
      if (rename.merge) e.merge = { ...rename.merge }
      const target = sortedSemantic[rename.to]
      e.look_changes = rename.merge && target ? `old look dropped, now matches ${rename.to} (light ${target.light}, dark ${target.dark})` : rename.merge ? `old look dropped, now matches ${rename.to}` : null
      deprecatedAliases[old] = e
    } else if (old === colorMap.ON_PRIMARY.name) {
      deprecatedAliases[old] = { to: null, advice: colorMap.ON_PRIMARY.advice, look_changes: null }
    } else throw new Error(`deprecated color alias ${old} is in neither COLOR_RENAMES nor ON_PRIMARY`)
  }

  const fontSize = sortedObject(Object.entries(typography.TOKENS).map(([n, d]) => [n, triple(d.fontSize)]))
  return {
    v: 1,
    semantic: sortedSemantic,
    palette_families: [...new Set([...Object.keys(scales), ...Object.keys(theme.families)])].sort(),
    theme_aliases: sortedObject(Object.entries(theme.families)),
    deprecated_aliases: deprecatedAliases,
    deprecated_typography: buildDeprecatedTypography(typography.TOKENS),
    spacing: sortedObject(Object.entries(spacing.TOKENS).map(([n, d]) => [n, triple(d.value, BASE_UNIT)])),
    radius: sortedObject(Object.entries(rounded.TOKENS).map(([n, d]) => [n, triple(d.value)])),
    font_size: fontSize,
    ...parseScales(sources.globalsCss),
    color_utility_prefixes: [...colorMap.COLOR_UTILITY_PREFIXES],
    generated_from: { ref, sources: sortedObject(Object.entries(sources.hashes)) },
  }
}

if (isMain(import.meta.url)) {
  const src = arg('src')
  const ref = arg('ref')
  if (!src || !ref) {
    console.error('usage: node tools/gen-tokens.mjs --src <dir with tokens.ts color-map.ts createui-spacing.ts createui-typography.ts createui-rounded.ts globals.css> --ref <git ref> [--out <file>]')
    process.exit(2)
  }
  const out = arg('out', path.join(here, '..', 'shared', 'data', 'createui-tokens.json'))
  const data = buildTokens(await loadSources(src), ref)
  fs.writeFileSync(out, JSON.stringify(data, null, 1) + '\n')
  console.log(`gen-tokens: ${Object.keys(data.semantic).length} semantic, ${Object.keys(data.deprecated_aliases).length} deprecated colors -> ${path.relative(process.cwd(), out)}`)
}
