// Adapter detection and system.json (ADR Karar 2). Reads project files as text; never imports or runs them.
import fs from 'node:fs'
import path from 'node:path'
import { insideRoot, walkFiles } from './walk.mjs'

const readText = (p) => (fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p, 'utf8') : null)

function readJsonSafe(p) {
  const t = readText(p)
  if (t === null) return null
  try {
    return JSON.parse(t)
  } catch {
    return null
  }
}

export function loadCatalog(fileUrl) {
  return JSON.parse(fs.readFileSync(fileUrl, 'utf8'))
}

const COMPONENT_EXTS = ['.tsx', '.jsx', '.ts', '.js']

// A directory that stays inside root, `..` and symbolic links included.
const isProjectDir = (root, d) => fs.existsSync(d) && fs.statSync(d).isDirectory() && insideRoot(root, d)

// "@/components/ui" -> candidate directories under root.
export function resolveAliasDir(root, alias) {
  const rest = alias.replace(/^[@~]\//, '')
  return [path.join(root, rest), path.join(root, 'src', rest)].find((d) => isProjectDir(root, d)) ?? null
}

export function listComponentNames(dir) {
  if (!dir) return []
  const names = new Set()
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) names.add(e.name)
    else if (COMPONENT_EXTS.includes(path.extname(e.name)) && !/\.(test|spec|stories)\./.test(e.name)) names.add(path.basename(e.name, path.extname(e.name)))
  }
  return [...names].sort()
}

export function detect(root, requested = 'auto') {
  const detectedBy = []
  const components = readJsonSafe(path.join(root, 'components.json'))
  const pkgText = readText(path.join(root, 'package.json'))
  const pkg = pkgText ? safeParse(pkgText) : null
  const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) }
  const createuiComponentsJson = components && /@createui/.test(JSON.stringify(components.registries ?? {}))
  if (createuiComponentsJson) detectedBy.push('components.json')
  if (Object.keys(deps).some((d) => d.startsWith('@create-ui/'))) detectedBy.push('package.json')
  const hasDesignMd = fs.existsSync(path.join(root, 'DESIGN.md'))
  const hasReact = 'react' in deps
  let adapter
  if (requested !== 'auto') adapter = requested
  else if (detectedBy.length) adapter = 'createui'
  else if (hasReact || hasDesignMd) adapter = 'generic'
  else adapter = 'none'
  if (adapter === 'generic' && !detectedBy.length) {
    if (hasReact) detectedBy.push('package.json')
    if (hasDesignMd) detectedBy.push('DESIGN.md')
  }
  const uiAlias = components?.aliases?.ui ?? '@/components/ui'
  let uiDir = null
  if (adapter === 'createui') uiDir = resolveAliasDir(root, uiAlias)
  else if (adapter === 'generic') uiDir = ['components/ui', 'src/components/ui', 'components', 'src/components'].map((d) => path.join(root, d)).find((d) => isProjectDir(root, d)) ?? null
  return { adapter, detected_by: detectedBy, ui_alias: uiAlias, ui_dir: uiDir ? path.relative(root, uiDir).split(path.sep).join('/') : null, design_md: hasDesignMd ? 'DESIGN.md' : null }
}

function safeParse(t) {
  try {
    return JSON.parse(t)
  } catch {
    return null
  }
}

// Detectable hand-rolled patterns, as data so the SKILL.md table and the script share one source.
export const HAND_ROLL_MAP = [
  { pattern_id: 'tablist', signal: 'role="tablist"', use: 'tabs' },
  { pattern_id: 'switch', signal: 'role="switch"', use: 'switch' },
  { pattern_id: 'dialog', signal: 'role="dialog" | role="alertdialog"', use: 'modal' },
  { pattern_id: 'progressbar', signal: 'role="progressbar"', use: 'progress' },
  { pattern_id: 'button', signal: '<button>', use: 'button' },
  { pattern_id: 'select', signal: '<select>', use: 'select' },
  { pattern_id: 'textarea', signal: '<textarea>', use: 'textarea' },
  { pattern_id: 'input', signal: '<input> (text-like types)', use: 'input' },
  { pattern_id: 'checkbox', signal: '<input type="checkbox">', use: 'checkbox' },
  { pattern_id: 'radio', signal: '<input type="radio">', use: 'radio' },
  { pattern_id: 'table', signal: '<table>', use: 'table' },
  { pattern_id: 'separator', signal: '<hr>', use: 'separator' },
]

const MAX_CSS_BYTES = 512 * 1024

// Where a project keeps its design tokens: DESIGN.md, or CSS with a Tailwind v4 `@theme` block or `:root { --x }` custom properties.
// Text only. Returns { found, files (relative, sorted), css (the CSS text, for theme override detection) }.
export function detectTokenSource(root) {
  const files = []
  let css = ''
  if (fs.existsSync(path.join(root, 'DESIGN.md'))) files.push('DESIGN.md')
  for (const f of walkFiles(root, { exts: ['.css'] }).files) {
    const abs = path.join(root, f)
    if (fs.statSync(abs).size > MAX_CSS_BYTES) continue
    const text = fs.readFileSync(abs, 'utf8')
    if (/@theme\b/.test(text) || /:root\s*\{[^}]*--[\w-]+\s*:/.test(text)) {
      files.push(f)
      css += text + '\n'
    }
  }
  return { found: files.length > 0, files, css }
}

// Normalized system.json. `tokens`, `token_classes` and `deprecated_tokens` stay empty unless the token skill passes its data.
// opts: { tokens (generated token data), tokenSource ({found, files}), extraRules }; without opts the output is unchanged.
export function buildSystem(root, det, catalog, opts = {}) {
  const installed = det.ui_dir ? listComponentNames(path.join(root, det.ui_dir)) : []
  let components = []
  if (det.adapter === 'createui') {
    components = catalog.components.map((c) => ({ name: c.name, path: det.ui_dir ? `${det.ui_dir}/${c.name}` : null, installed: installed.includes(c.name), tier: c.tier, use_for: c.useFor, aliases: c.aliases }))
  } else if (det.adapter === 'generic') {
    components = installed.map((n) => ({ name: n, path: `${det.ui_dir}/${n}`, installed: true }))
  }
  const rules =
    det.adapter === 'createui'
      ? [
          { id: 'component/hand-rolled', ref: 'cui:never-hand-roll', text: 'Use the library component instead of raw markup for patterns the registry covers.' },
          { id: 'component/not-installed', ref: 'cui:installed-only', text: 'Never import a component that has not been added with the CLI.' },
          { id: 'component/unknown-prop-value', ref: 'cui:component-api', text: 'Enum props only take the values listed in the component reference.' },
          { id: 'component/deprecated-prop-value', ref: 'cui:component-api', text: 'Deprecated values still work; use the documented replacement.' },
        ]
      : det.adapter === 'generic'
        ? [{ id: 'component/hand-rolled', ref: 'none', text: "Use the project's own component when one exists for the pattern." }]
        : []
  const { tokens, tokenSource, extraRules = [] } = opts
  const withTokens = tokens && det.adapter === 'createui'
  return {
    adapter: det.adapter,
    detected_by: det.detected_by,
    tokens: withTokens ? { semantic: Object.keys(tokens.semantic).length, from: tokens.generated_from.ref } : {},
    token_classes: withTokens ? tokens.color_utility_prefixes : [],
    deprecated_tokens: withTokens ? Object.fromEntries(Object.entries(tokens.deprecated_aliases).map(([k, v]) => [k, v.to ?? null])) : {},
    ...(tokenSource ? { token_source: { found: tokenSource.found, files: tokenSource.files } } : {}),
    components,
    hand_roll_map: det.adapter === 'none' ? [] : HAND_ROLL_MAP,
    rules: [...rules, ...extraRules],
    design_md: det.design_md ? { path: det.design_md, sections_found: [] } : null,
  }
}
