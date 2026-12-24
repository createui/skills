// Reads spacing, radius and color values out of Tailwind class strings. The same reader is used for the code
// files and for a saved get_design_context output, so both sides are measured the same way.
import { literals } from './_lib/jsx.mjs'
import { TAILWIND_RADIUS } from './_lib/tailwind-defaults.mjs'


const SPACING = /^(p[xytrblse]?|gap(?:-[xy])?|space-[xy])-(.+)$/
const ROUNDED = /^rounded(?:-(?:ss|se|es|ee|tl|tr|br|bl|t|r|b|l|s|e))?(?:-(.+))?$/
const COLOR = /^(bg|text|border(?:-[xytrblse])?|fill|stroke|ring|outline|divide)-(.+)$/

export function hex(value) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(value).trim())
  if (!m) return null
  let h = m[1].toLowerCase()
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  if (h.length === 8 && h.endsWith('ff')) h = h.slice(0, 6)
  return `#${h}`
}

export function px(value) {
  const m = /^(-?\d*\.?\d+)(px|rem)?$/.exec(String(value).trim())
  return m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : null
}

export const colorGroup = (prefix) => (prefix.startsWith('border') || ['ring', 'outline', 'divide'].includes(prefix) ? 'border' : prefix === 'fill' || prefix === 'stroke' ? 'icon' : prefix)

// Custom properties of the project CSS: the first definition outside .dark blocks, and for dark mode
// the .dark blocks on top of it. A selector cannot hold ";", so "@custom-variant dark (...);" is not one.
export function cssVars(css, mode = 'light') {
  const dark = []
  // ".dark" as a whole class only. A rule under it (".dark .card") is neither the light nor the dark root.
  const light = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^{};]*)\{([^{}]*)\}/g, (rule, selector, body) => {
    if (!/\.dark(?![\w-])/.test(selector)) return rule
    if (selector.split(',').some((s) => /\.dark\)?$/.test(s.trim()))) dark.push(`${body};`)
    return ''
  })
  const read = (text) => {
    const vars = new Map()
    for (const m of text.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)[;}]/g)) if (!vars.has(m[1])) vars.set(m[1], m[2].trim())
    return vars
  }
  return mode === 'dark' ? new Map([...read(light), ...read(dark.join('\n'))]) : read(light)
}

// A literal value of a custom property: follows var() chains; null when the chain leaves the project CSS.
function cssValue(vars, name, depth = 0) {
  const v = vars.get(name)
  if (v === undefined || depth > 8) return null
  const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(v)
  return ref ? cssValue(vars, ref[1], depth + 1) : v
}

export function makeResolver({ adapter, data, css, mode }) {
  const vars = cssVars(css, mode)
  const themed = mode === 'dark' ? cssVars(css) : null
  const createui = adapter === 'createui' && data
  const base = px(cssValue(vars, '--spacing') ?? '4px') ?? 4
  return {
    color(prefix, name) {
      if (name === 'white') return '#ffffff'
      if (name === 'black') return '#000000'
      const token = createui ? (data.utility_color_overrides[colorGroup(prefix).concat(':', name)] ?? name) : name
      const own = cssValue(vars, `--color-${token}`)
      // In dark mode a Create UI project value counts only when .dark changes it; else the catalog knows the dark value.
      if (own !== null && (!createui || !themed || own !== cssValue(themed, `--color-${token}`))) return hex(own)
      return createui ? hex(data.semantic[token]?.[mode] ?? '') : null
    },
    isColorName: (name) => vars.has(`--color-${name}`) || Boolean(createui && data.semantic[name]) || /^[a-z]+-\d{2,3}$/.test(name),
    spacing(name) {
      if (name === 'px') return [1]
      if (/^\d*\.?\d+$/.test(name)) return [Number(name) * base]
      const own = px(cssValue(vars, `--spacing-${name}`) ?? '')
      if (own !== null) return [own]
      return createui ? (data.spacing[name] ?? null) : null
    },
    radius(name) {
      const own = px(cssValue(vars, `--radius-${name ?? 'DEFAULT'}`) ?? '')
      if (own !== null) return [own]
      if (name === undefined) return [4]
      if (createui && data.radius[name]) return data.radius[name]
      if (createui && Object.hasOwn(data.role_radius, name)) return [data.role_radius[name]]
      const steps = createui ? data.radius_steps : TAILWIND_RADIUS
      return Object.hasOwn(steps, name) ? [steps[name]] : null
    },
  }
}

// "bg-x/50" is x at 50% alpha, written as 8-digit hex like a Figma color with opacity. null when unreadable.
function withAlpha(value, opacity) {
  if (value === null || opacity === undefined) return value
  const m = /^(?:(\d*\.?\d+)|\[(\d*\.?\d+)(%)?\])$/.exec(opacity)
  if (!m) return null
  const share = m[1] !== undefined ? Number(m[1]) / 100 : Number(m[2]) / (m[3] ? 100 : 1)
  if (share > 1) return null
  return hex(value.slice(0, 7) + Math.round(share * (value.length === 9 ? parseInt(value.slice(7), 16) : 255)).toString(16).padStart(2, '0'))
}

// Drops variant prefixes (md:, hover:, data-[x=y]:) without splitting inside brackets.
function utility(token) {
  let depth = 0
  let cut = 0
  for (let i = 0; i < token.length; i++) {
    if (token[i] === '[' || token[i] === '(') depth++
    else if (token[i] === ']' || token[i] === ')') depth--
    else if (token[i] === ':' && depth === 0) cut = i + 1
  }
  return token.slice(cut).replace(/^!|!$/g, '')
}

// "[var(--radius/8,8px)]" -> {variable: 'radius/8', value: '8px', raw: false}; "[12px]" -> raw value.
function arbitrary(name) {
  const m = /^\[(?:(?:color|length):)?(.*)\]$/.exec(name)
  if (!m) return null
  const v = /^var\(\s*--([^,)]+)\s*(?:,\s*(.*))?\)$/.exec(m[1])
  if (v) return { variable: v[1].replaceAll('\\', ''), value: (v[2] ?? '').replaceAll('_', ' '), raw: false }
  return { variable: null, value: m[1], raw: true }
}

// [{kind, group, values, raw, variable, cls, offset}] for every measured class in a source text.
export function readClasses(text, resolver) {
  const out = []
  for (const lit of literals(text)) {
    for (const t of lit[0].slice(1, -1).matchAll(/[^\s"'`]+/g)) {
      const cls = utility(t[0])
      const at = { cls: t[0], offset: lit.index + 1 + t.index }
      let m
      if ((m = SPACING.exec(cls))) {
        const a = arbitrary(m[2])
        const values = a ? (px(a.value) === null ? null : [px(a.value)]) : resolver.spacing(m[2])
        if (values) out.push({ ...at, kind: 'spacing', group: m[1].startsWith('p') ? 'padding' : 'gap', values, raw: a?.raw ?? false, variable: a?.variable ?? null })
      } else if ((m = ROUNDED.exec(cls))) {
        const a = m[1] === undefined ? null : arbitrary(m[1])
        const values = a ? (px(a.value) === null ? null : [px(a.value)]) : resolver.radius(m[1])
        if (values) out.push({ ...at, kind: 'radius', group: 'radius', values, raw: a?.raw ?? false, variable: a?.variable ?? null })
      } else if ((m = COLOR.exec(cls))) {
        const [, name, opacity] = /^(\[.*\]|[^/]*)(?:\/(.*))?$/.exec(m[2]) ?? [null, m[2]]
        const a = arbitrary(name)
        const value = withAlpha(a ? hex(a.value) : resolver.color(m[1], name), opacity)
        if (value) out.push({ ...at, kind: 'color', group: colorGroup(m[1]), values: [value], raw: a?.raw ?? false, variable: a?.variable ?? null })
        else if (!a && resolver.isColorName(name)) out.push({ ...at, kind: 'color', group: colorGroup(m[1]), values: [], raw: false, variable: null })
      }
    }
  }
  return out
}

// get_variable_defs output: {"bg/weak": "#f4f4f6", "radius/8": "8", "Body/sm": "Font(...)"}.
export function readVariables(defs) {
  const out = []
  for (const [variable, v] of Object.entries(defs)) {
    const first = variable.split('/')[0].toLowerCase()
    const color = hex(v)
    const n = px(v)
    if (color) out.push({ kind: 'color', group: ['bg', 'text', 'border', 'icon'].includes(first) ? first : null, values: [color], variable })
    else if (n !== null && /radius/i.test(variable)) out.push({ kind: 'radius', group: 'radius', values: [n], variable })
    else if (n !== null && /spacing|space|gap|padding/i.test(variable)) out.push({ kind: 'spacing', group: /gap/i.test(variable) ? 'gap' : /padding/i.test(variable) ? 'padding' : null, values: [n], variable })
  }
  return out
}
