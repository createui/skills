#!/usr/bin/env node
// Generates shared/data/createui-components.json from the product repo's
// apps/v4/registry/__reference__.json (never hand-edited).
//
//   node tools/gen-data.mjs --from <__reference__.json> --maps <dir> --ref <git ref or sha> [--out shared/data/createui-components.json]
//
// The product repo is read only. Obtain the inputs without checkout:
//   git -C ~/Projects/CreateUI show origin/v2-beta:apps/v4/registry/__reference__.json > /tmp/ref.json
//   for f in size-scale-map variant-map props-map; do git -C ~/Projects/CreateUI show origin/v2-beta:packages/createui/src/migrations/$f.ts > /tmp/maps/$f.ts; done
// The three .ts files are the CLI's deprecation tables (the same ones `migrate sizes|variants|props` use);
// deprecated values are read from them, never typed by hand. Node strips the types when importing them.
import fs from 'node:fs'
import path from 'node:path'
import { isMain } from './is-main.mjs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
}

// "`primary \| neutral` (note)" -> ["primary","neutral"] when the type cell is a pure string-literal union.
export function parseEnum(typeCell) {
  const m = /^`([^`]+)`/.exec(typeCell.trim())
  if (!m) return null
  const parts = m[1].split(/\s*\\\|\s*/).map((s) => s.trim())
  if (parts.length < 2) return null
  if (!parts.every((p) => /^[a-z0-9][a-z0-9-]*$/i.test(p))) return null
  return parts
}

// Splits a markdown table row on unescaped pipes.
function splitRow(line) {
  const cells = []
  let cur = ''
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && line[i + 1] === '|') {
      cur += '\\|'
      i++
    } else if (line[i] === '|') {
      cells.push(cur)
      cur = ''
    } else cur += line[i]
  }
  cells.push(cur)
  return cells.slice(1, -1).map((c) => c.trim())
}

export function parseReference(md) {
  const exportsList = []
  const imp = /import\s*\{([^}]+)\}\s*from/.exec(md)
  if (imp) for (const n of imp[1].split(',')) if (n.trim()) exportsList.push(n.trim())
  const props = {}
  let current = null
  for (const line of md.split('\n')) {
    const h = /^##\s+([A-Z][A-Za-z0-9]*)\s+props\s*$/.exec(line)
    if (h) {
      current = h[1]
      continue
    }
    if (/^##\s/.test(line)) {
      current = null
      continue
    }
    if (!current || !line.startsWith('|')) continue
    const cells = splitRow(line)
    if (cells.length < 2 || cells[0] === 'Prop' || /^-+$/.test(cells[0])) continue
    const values = parseEnum(cells[1])
    if (values) (props[current] ??= {})[cells[0]] = values
  }
  return { exports: exportsList, props }
}

const union = (a, b) => [...a, ...b.filter((x) => !a.includes(x))]

// Free and Pro texts both list the enum values they accept; the catalog keeps the union
// (a Pro customer's correct code must pass) and remembers which values only the Pro text has.
export function mergeTiers(tier, free, pro) {
  const props = {}
  const proOnly = {}
  for (const [comp, byProp] of Object.entries(free.props)) for (const [prop, values] of Object.entries(byProp)) (props[comp] ??= {})[prop] = [...values]
  for (const [comp, byProp] of Object.entries(pro.props)) {
    for (const [prop, values] of Object.entries(byProp)) {
      const have = props[comp]?.[prop] ?? []
      const extra = tier === 'pro' ? values : values.filter((v) => !have.includes(v))
      ;(props[comp] ??= {})[prop] = union(have, values)
      if (extra.length) ((proOnly[comp] ??= {})[prop] = extra)
    }
  }
  return { props, proOnly }
}

const ensure = (obj, ...keys) => keys.reduce((o, k) => (o[k] ??= {}), obj)

// Reads the CLI deprecation tables (already imported as modules) into
// { Tag: { prop: { oldValue: { to, prop?, appearance?, note?, unless?, keep? } } } }.
export function buildDeprecated({ size, variant, props }) {
  const out = {}
  const put = (tag, prop, old, entry) => {
    const slot = ensure(out, tag, prop)
    slot[old] = slot[old] ? { ...slot[old], ...entry } : entry
  }
  // Size names removed in 2.0 that the component still accepts (`aliases`).
  for (const tags of Object.values(size.SIZE_MIGRATION_COMPONENTS)) {
    for (const [tag, rule] of Object.entries(tags)) {
      const rules = rule.kind === 'segmented' ? [['size', size.SEGMENTED_GROUPED_SIZES], ['size', size.SEGMENTED_FLAT_SIZES]] : Object.entries(rule.attributes)
      for (const [attr, r] of rules) for (const [old, to] of Object.entries(r.aliases ?? {})) put(tag, attr, old, { to })
    }
  }
  // Variant names removed in 2.0 (`BUTTON_VARIANT_ALIASES` and its siblings).
  for (const c of Object.values(variant.VARIANT_MIGRATION_COMPONENTS)) {
    for (const tag of [c.tag, ...(c.alsoTags ?? [])]) {
      for (const [old, r] of Object.entries(c.rules)) {
        const e = { to: r.to }
        if (r.appearance) e.appearance = r.appearance
        if (r.note) e.note = r.note
        if (r.keep) e.keep = true
        put(tag, 'variant', old, e)
      }
    }
  }
  // Value renames on a prop (placement left/right, Stepper error, ...) and renames into a boolean (variant="danger" -> invalid).
  const visit = (rule) => {
    if (rule.values && (rule.from === rule.to || rule.bare)) {
      for (const tag of rule.tags) {
        for (const [old, to] of Object.entries(rule.values)) {
          const e = rule.bare ? { to: rule.to, bare: true } : { to }
          // A rename whose look changes (Stepper neutral-light > neutral-solid): the CLI's note travels with the value.
          if (rule.lookChange && rule.lookChange.value === old) {
            e.note = rule.lookChange.note
            if (rule.lookChange.unless) e.unless = rule.lookChange.unless
          }
          put(tag, rule.from, old, e)
        }
      }
    }
    for (const more of rule.also ?? []) visit(more)
  }
  for (const rule of Object.values(props.PROP_MIGRATION_COMPONENTS)) visit(rule)
  const sorted = {}
  for (const tag of Object.keys(out).sort()) {
    sorted[tag] = {}
    for (const prop of Object.keys(out[tag]).sort()) {
      sorted[tag][prop] = {}
      for (const v of Object.keys(out[tag][prop]).sort()) sorted[tag][prop][v] = out[tag][prop][v]
    }
  }
  return sorted
}

// Props the CLI renames (Tabs `variant` > `layout`, Select `variant` > `width`, ...) into
// { Tag: { oldProp: { to, values?, lookChange? } } }. Read from props-map.ts, never typed by hand.
// `currentProps` ({ Tag: { prop: [...] } }) drops an entry whose old name is still a current prop of the tag.
export function buildRenamed(props, currentProps = {}) {
  const out = {}
  const visit = (rule) => {
    if (rule.from !== rule.to && !rule.bare) {
      for (const tag of rule.tags) {
        if (currentProps[tag]?.[rule.from]) continue
        const e = { to: rule.to }
        if (rule.values) e.values = { ...rule.values }
        if (rule.lookChange) e.lookChange = { ...rule.lookChange }
        ensure(out, tag)[rule.from] = e
      }
    }
    for (const more of rule.also ?? []) visit(more)
  }
  for (const rule of Object.values(props.PROP_MIGRATION_COMPONENTS)) visit(rule)
  const sorted = {}
  for (const tag of Object.keys(out).sort()) sorted[tag] = Object.fromEntries(Object.entries(out[tag]).sort(([a], [b]) => (a < b ? -1 : 1)))
  return sorted
}

// Value aliases that only the component source declares (the CLI keeps them because no rewrite preserves the look):
// `const TABS_LAYOUT_ALIASES = { "vertical-line": "horizontal-line" }` plus its `..._ADVICE` table.
export const COMPONENT_ALIASES = [
  { file: 'apps/v4/registry/pro/ui/tabs.tsx', name: 'TABS_LAYOUT', tag: 'Tabs', prop: 'layout' },
  { file: 'apps/v4/registry/pro/ui/tab-menu.tsx', name: 'TAB_MENU_LAYOUT', tag: 'TabMenu', prop: 'layout' },
]

// Reads one of those object literals as text (.tsx cannot be imported). Throws when the constant is gone,
// so a rename in the product cannot silently turn kept values into errors.
export function parseAliases(source, name) {
  const table = (suffix) => {
    const m = new RegExp(`const ${name}_${suffix} = \\{([^}]*)\\}`).exec(source)
    if (!m) throw new Error(`${name}_${suffix} not found in the component source`)
    return [...m[1].matchAll(/["']?([\w-]+)["']?\s*:\s*(?:"([^"]*)"|'([^']*)')/g)].map((e) => [e[1], e[2] ?? e[3]])
  }
  const advice = Object.fromEntries(table('ADVICE'))
  return table('ALIASES').map(([from, to]) => ({ from, to, note: advice[from] }))
}

export function build(reference, ref, maps, aliases = []) {
  const items = reference.items
  const components = Object.keys(items)
    .sort()
    .map((key) => {
      const it = items[key]
      const free = parseReference(it.free ?? '')
      const pro = parseReference(it.pro ?? '')
      const { props, proOnly } = mergeTiers(it.tier, free, pro)
      const out = {
        name: it.name,
        title: it.title,
        tier: it.tier,
        useFor: it.useFor ?? [],
        aliases: it.aliases ?? [],
        exports: union(free.exports, pro.exports),
        props,
      }
      if (Object.keys(proOnly).length) out.proValues = proOnly
      return out
    })
  const data = { v: 1, generated_from: { file: 'apps/v4/registry/__reference__.json', ref }, count: components.length, components }
  if (maps) {
    data.deprecated = buildDeprecated(maps)
    data.renamed = buildRenamed(maps.props, Object.assign({}, ...components.map((c) => c.props)))
    data.generated_from.deprecations = ['size-scale-map.ts', 'variant-map.ts', 'props-map.ts'].map((f) => `packages/createui/src/migrations/${f}`)
  }
  for (const { tag, prop, from, to, note, file } of aliases) {
    data.deprecated ??= {}
    ensure(data.deprecated, tag, prop)[from] = note ? { to, note: `keeps the old look only while written; use ${note}` } : { to }
    if (file && !data.generated_from.deprecations?.includes(file)) (data.generated_from.deprecations ??= []).push(file)
  }
  return data
}

export async function loadMaps(dir) {
  const load = (f) => import(pathToFileURL(path.resolve(dir, f)).href)
  return { size: await load('size-scale-map.ts'), variant: await load('variant-map.ts'), props: await load('props-map.ts') }
}

if (isMain(import.meta.url)) {
  const from = arg('from')
  const ref = arg('ref')
  const mapsDir = arg('maps')
  if (!from || !ref || !mapsDir) {
    console.error('usage: node tools/gen-data.mjs --from <__reference__.json> --maps <dir with size-scale-map.ts variant-map.ts props-map.ts> --ref <git ref> [--out <file>]')
    process.exit(2)
  }
  const out = arg('out', path.join(here, '..', 'shared', 'data', 'createui-components.json'))
  const data = build(JSON.parse(fs.readFileSync(from, 'utf8')), ref, await loadMaps(mapsDir))
  fs.writeFileSync(out, JSON.stringify(data, null, 1) + '\n')
  console.log(`gen-data: ${data.count} components -> ${path.relative(process.cwd(), out)}`)
}
