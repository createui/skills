// Generator tests: small sources in tools/testdata/tokens, then the same invariants on the committed JSON.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildTokens, loadSources } from './gen-tokens.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixtureDir = path.join(here, 'testdata', 'tokens')
const committed = JSON.parse(fs.readFileSync(path.join(here, '..', 'shared', 'data', 'createui-tokens.json'), 'utf8'))
const HEX = /^#[0-9A-F]{6}([0-9A-F]{2})?$/

// Invariants that hold for any generated file, small or full.
export function checkInvariants(data) {
  assert.equal(data.v, 1)
  const names = Object.keys(data.semantic)
  assert.ok(names.length > 0, 'semantic is not empty')
  for (const [n, t] of Object.entries(data.semantic)) {
    assert.match(t.light, HEX, `${n} light is a resolved hex`)
    assert.match(t.dark, HEX, `${n} dark is a resolved hex`)
    assert.equal(typeof t.theme_dependent, 'boolean')
    assert.equal(Array.isArray(t.theme_vars), t.theme_dependent, `${n} theme_vars only when theme dependent`)
  }
  for (const [old, e] of Object.entries(data.deprecated_aliases)) {
    if (e.to === null) assert.ok(e.advice, `${old} without a replacement carries advice`)
    else assert.ok(Object.hasOwn(data.semantic, e.to), `${old} points at an existing semantic token (${e.to})`)
    assert.ok(Object.hasOwn(e, 'look_changes'), `${old} has look_changes`)
    if (e.merge) assert.ok(e.look_changes, `${old} merges, so the look changes`)
  }
  for (const [old, e] of Object.entries(data.deprecated_typography)) {
    assert.equal(typeof e.text, 'string')
    if (e.alias) assert.ok(Object.hasOwn(data.font_size, e.alias), `${old} alias ${e.alias} is a real font size`)
    assert.ok(Object.hasOwn(data.font_size, old), `${old} stays a known font size`)
  }
  for (const group of ['spacing', 'radius', 'font_size']) {
    for (const [n, v] of Object.entries(data[group])) {
      assert.ok(Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x)), `${group}.${n} is [mobile,tablet,desktop] px`)
    }
  }
  assert.ok(data.color_utility_prefixes.length > 0 && data.color_utility_prefixes.every((p) => typeof p === 'string'))
  assert.ok(data.color_utility_prefixes.indexOf('text-shadow') < data.color_utility_prefixes.indexOf('text'), 'longest prefix first')
  assert.ok(data.theme_aliases.primary && data.theme_aliases.neutral)
  for (const target of Object.values(data.theme_aliases)) assert.ok(data.palette_families.includes(target), `${target} is a palette family`)
  for (const alias of Object.keys(data.theme_aliases)) assert.ok(data.palette_families.includes(alias), `${alias} is a palette family`)
  assert.ok(data.generated_from.ref)
  for (const [f, h] of Object.entries(data.generated_from.sources)) assert.match(h, /^[0-9a-f]{64}$/, `${f} sha256`)
}

const sources = await loadSources(fixtureDir)
const small = buildTokens(sources, 'testref')

test('scale tables: first definition wins, renamed utility colors only', () => {
  assert.deepEqual(small.radius_steps, { sm: 4 })
  assert.deepEqual(small.role_radius, { item: 8 })
  assert.deepEqual(small.duration_ms, { base: 200 })
  assert.deepEqual(small.utility_color_overrides, { 'border:light': 'stroke-light' })
})

test('scale tables: an empty group or two targets for one utility color is an error', () => {
  const withCss = (globalsCss) => () => buildTokens({ ...sources, globalsCss }, 'testref')
  assert.throws(withCss(''), /globals\.css/)
  assert.throws(withCss(sources.globalsCss.replace(/@theme \{[\s\S]*?\}/, '')), /no radius_steps found/)
  assert.throws(withCss(`${sources.globalsCss}\n@theme inline { --ring-color-light: var(--color-static); }`), /border:light points at both/)
})

test('small sources: invariants and deterministic output', async () => {
  checkInvariants(small)
  const again = buildTokens(await loadSources(fixtureDir), 'testref')
  assert.equal(JSON.stringify(again), JSON.stringify(small))
})

test('small sources: semantic values resolve through the theme alias chain', () => {
  assert.deepEqual(small.semantic['neutral-weak'], { light: '#F4F4F5', dark: '#18181B', theme_dependent: true, theme_vars: ['neutral-100', 'neutral-900'] })
  assert.deepEqual(small.semantic.static, { light: '#FFFFFF', dark: '#000000', theme_dependent: false })
  assert.deepEqual(small.semantic['primary-solid'], { light: '#4F46E5', dark: '#6366F1', theme_dependent: true, theme_vars: ['primary-500', 'primary-600'] })
  assert.deepEqual(small.semantic.danger, small.semantic['danger-copy'])
  assert.deepEqual(small.theme_aliases, { neutral: 'zinc', primary: 'indigo' })
  assert.deepEqual(small.palette_families, ['black', 'indigo', 'neutral', 'primary', 'red', 'white', 'zinc'])
})

test('small sources: deprecated colors keep the replacement, merge note and advice', () => {
  assert.deepEqual(small.deprecated_aliases['stable-weak'], { to: 'neutral-weak', look_changes: null })
  const ph = small.deprecated_aliases.placeholder
  assert.equal(ph.to, 'subtle')
  assert.deepEqual(ph.merge, { light: 'var(--color-neutral-500)', dark: 'var(--color-neutral-400)' })
  assert.match(ph.look_changes, /subtle/)
  const op = small.deprecated_aliases['on-primary']
  assert.equal(op.to, null)
  assert.match(op.advice, /text-white/)
  assert.equal(op.look_changes, null)
})

test('small sources: deprecated typography compares against the replacement', () => {
  assert.deepEqual(small.deprecated_typography['ui-caption-xs'], { alias: 'body-2xs', text: 'Use text-body-2xs. Removed in 3.0.', look_changes: null })
  const x = small.deprecated_typography['ui-control-xs']
  assert.equal(x.alias, undefined)
  assert.match(x.text, /text-body-2xs/)
  assert.match(x.look_changes, /lineHeight 12px -> 16px/)
  assert.ok(!/fontSize/.test(x.look_changes), 'same font size is not reported')
})

test('small sources: scales are px arrays', () => {
  assert.deepEqual(small.spacing['component-md'], [8, 12, 12])
  assert.deepEqual(small.spacing['layout-none'], [0, 0, 0])
  assert.deepEqual(small.radius['component-xl'], [8, 8, 12])
  assert.deepEqual(small.radius['component-full'], [9999, 9999, 9999])
  assert.deepEqual(small.font_size['heading-h3'], [32, 34, 36])
  assert.deepEqual(small.font_size['body-sm'], [14, 14, 14])
  assert.deepEqual(small.color_utility_prefixes, ['bg', 'text-shadow', 'text', 'border'])
})

test('small sources: generated_from carries the ref and a sha256 per source file', () => {
  assert.equal(small.generated_from.ref, 'testref')
  const files = Object.keys(small.generated_from.sources).sort()
  assert.deepEqual(files, ['color-map.ts', 'createui-rounded.ts', 'createui-spacing.ts', 'createui-typography.ts', 'globals.css', 'tokens.ts'])
  const css = fs.readFileSync(path.join(fixtureDir, 'globals.css'))
  assert.equal(small.generated_from.sources['globals.css'], crypto.createHash('sha256').update(css).digest('hex'))
})

test('small sources: a deprecated target that is not a semantic token is rejected by the invariants', () => {
  const broken = structuredClone(small)
  broken.deprecated_aliases['stable-weak'].to = 'missing-token'
  assert.throws(() => checkInvariants(broken))
})

test('committed createui-tokens.json holds the same invariants', () => {
  checkInvariants(committed)
  assert.ok(Object.keys(committed.semantic).length >= 200)
  assert.ok(Object.keys(committed.deprecated_aliases).length >= 25)
  assert.ok(committed.deprecated_aliases.placeholder.merge)
  assert.ok(committed.deprecated_aliases['on-primary'].advice)
  assert.deepEqual(Object.keys(committed.deprecated_typography).sort(), ['ui-caption-md', 'ui-caption-xs', 'ui-control-xs'])
  assert.deepEqual(committed.theme_aliases, { neutral: 'zinc', primary: 'indigo' })
  assert.equal(Object.keys(committed.generated_from.sources).length, 6)
})
