// Unit tests for shared/lib/token-rules.mjs (matchers and suggestions). Small data from tools/testdata/tokens.
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { RULES, validateFinding } from '../shared/lib/finding.mjs'
import { detectThemeOverrides, prepareTokens, scanLine, scanText, TOKEN_RULE_IDS } from '../shared/lib/token-rules.mjs'
import { buildTokens, loadSources } from './gen-tokens.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const data = buildTokens(await loadSources(path.join(here, 'testdata', 'tokens')), 'testref')
const ctx = prepareTokens(data)
const scan = (line, c = ctx, rules) => scanLine(line, c, rules ? { rules } : undefined)
const one = (line, c) => {
  const r = scan(line, c)
  assert.equal(r.length, 1, `${line} -> ${JSON.stringify(r)}`)
  return r[0]
}

test('rule ids are registered in finding.mjs with the shared styling ref', () => {
  assert.deepEqual(TOKEN_RULE_IDS, ['token/raw-color', 'token/raw-size', 'token/deprecated-alias'])
  for (const id of TOKEN_RULE_IDS) {
    assert.equal(RULES[id].skill, 'token-discipline')
    assert.deepEqual(RULES[id].refs, { createui: 'cui:styling.semantic-tokens', generic: 'none', none: 'none' })
  }
})

test('raw-color: arbitrary hex and color functions, with variant prefixes', () => {
  assert.equal(one('<div className="bg-[#123456] p-2">').rule, 'token/raw-color')
  assert.equal(one('<div className="dark:text-[#abc]">').evidence, 'dark:text-[#abc]')
  for (const fn of ['rgb(1,2,3)', 'rgba(0,0,0,.5)', 'hsl(10 20% 30%)', 'oklch(0.5 0.1 200)', 'oklab(0.5 0 0)', 'lab(50 10 10)', 'lch(50 10 10)', 'hwb(10 20% 30%)']) {
    assert.equal(one(`<i className="border-[${fn}]" />`).rule, 'token/raw-color', fn)
  }
  assert.equal(scan('<i className="bg-[var(--brand)] text-body" />').length, 0)
  assert.equal(scan('<i className="bg-[length:20px]" />').length, 0)
})

test('raw-color: longest prefix wins (text-shadow before text)', () => {
  const r = one('<i className="text-shadow-[#111111]" />')
  assert.equal(r.evidence, 'text-shadow-[#111111]')
})

test('raw-color: palette classes and white/black helpers', () => {
  const a = one('<i className="bg-red-500 hover:text-zinc-900/50" />'.replace(' hover:text-zinc-900/50', ''))
  assert.equal(a.rule, 'token/raw-color')
  assert.equal(a.severity, 'error')
  assert.equal(a.expected, undefined)
  assert.equal(scan('<i className="hover:text-zinc-900/50 bg-primary-600" />').length, 2)
  assert.equal(scan('<i className="bg-neutral-weak text-primary-solid border-neutral-alpha-8x" />').length, 0)
  const w = one('<i className="bg-white" />')
  assert.equal(w.severity, 'warn')
  assert.equal(one('<i className="bg-white-alpha-8" />').severity, 'error', 'alpha steps of white are palette classes')
  assert.equal(scan('<i className="text-whitespace bg-whiteish" />').length, 0)
})

test('raw-color: quoted hex and color functions, but not anchors, ids or var()', () => {
  assert.equal(one("const c = '#ff0000'").rule, 'token/raw-color')
  assert.equal(one('const color = "#FFF"').rule, 'token/raw-color')
  assert.equal(one("const s = { color: 'rgba(0,0,0,0.4)' }").rule, 'token/raw-color')
  assert.equal(scan('<a href="#fff">').length, 0)
  assert.equal(scan("<label htmlFor='#abc' id=\"#abc\">").length, 0)
  assert.equal(scan('<Link to="#abc12">').length, 0)
  assert.equal(scan("const c = 'rgb(var(--x))'").length, 0)
  assert.equal(scan("const c = '#12345'").length, 0, '5 digits is not a color')
  assert.equal(scan("const c = '&#123456;'").length, 0)
})

test('raw-color expected: only on an exact, unambiguous light match', () => {
  assert.equal(one('<i className="bg-[#F4F4F5]" />').expected, 'bg-neutral-weak')
  assert.equal(one('<i className="text-[#f4f4f5]" />').expected, 'text-neutral-weak', 'case-insensitive')
  assert.equal(one('<i className="text-[#fff]" />').expected, 'text-static', 'short hex expands')
  assert.equal(one('<i className="bg-[#DC2626]" />').expected, undefined, 'two tokens share this value')
  assert.equal(one('<i className="bg-[#123456]" />').expected, undefined, 'no token has this value')
  assert.equal(one('<i className="bg-[#F4F4F5]/50" />').expected, undefined, 'opacity suffix: no suggestion')
  assert.equal(one('<i className="bg-[rgb(244,244,245)]" />').expected, undefined, 'functions are never suggested')
})

test('raw-color expected: theme-dependent tokens need an untouched theme alias', () => {
  const css = ':root {\n --color-neutral-100: #ffffff;\n --color-primary-600: var(--color-indigo-600);\n}'
  const overrides = detectThemeOverrides(css, data)
  assert.deepEqual([...overrides], ['neutral-100'])
  const c2 = prepareTokens(data, { overrides })
  assert.equal(one('<i className="bg-[#F4F4F5]" />', c2).expected, undefined, 'neutral-100 is redefined by the project')
  assert.equal(one('<i className="bg-[#4F46E5]" />', c2).expected, 'bg-primary-solid', 'primary alias untouched')
  assert.equal(one('<i className="bg-[#FFFFFF]" />', c2).expected, 'bg-static', 'not theme dependent')
  assert.deepEqual([...detectThemeOverrides(':root{--color-primary-600: var(--color-indigo-600);}', data)], [])
})

test('raw-size: arbitrary px on spacing, radius and font size', () => {
  for (const cls of ['p-[12px]', 'px-[12px]', 'ms-[12px]', 'gap-x-[12px]', 'space-y-[12px]', 'rounded-[12px]', 'rounded-tl-[12px]', 'text-[13px]', 'md:m-[12px]']) {
    assert.equal(one(`<i className="${cls}" />`).rule, 'token/raw-size', cls)
  }
  assert.equal(scan('<i className="w-[12px] h-[12px] top-[12px] p-[2rem] p-[var(--x)] p-3" />').length, 0)
  assert.equal(one('<i className="gap-x-[8px]" />').evidence, 'gap-x-[8px]')
})

test('raw-size expected: spacing on the 4px grid and half steps, radius none and full, else none', () => {
  assert.equal(one('<i className="p-[12px]" />').expected, 'p-3')
  assert.equal(one('<i className="px-[2px]" />').expected, 'px-0.5')
  assert.equal(one('<i className="gap-y-[6px]" />').expected, 'gap-y-1.5')
  assert.equal(one('<i className="m-[0px]" />').expected, 'm-0')
  assert.equal(one('<i className="-mt-[8px]" />').expected, '-mt-2')
  assert.equal(one('<i className="space-x-[16px]" />').expected, 'space-x-4')
  assert.equal(one('<i className="p-[13px]" />').expected, undefined)
  assert.equal(one('<i className="p-[1.5px]" />').expected, undefined)
  assert.equal(one('<i className="rounded-[0px]" />').expected, 'rounded-none')
  assert.equal(one('<i className="rounded-t-[0px]" />').expected, 'rounded-t-none')
  assert.equal(one('<i className="rounded-[9999px]" />').expected, 'rounded-component-full')
  assert.equal(one('<i className="rounded-[12px]" />').expected, undefined, 'radius tokens are responsive')
  assert.equal(one('<i className="text-[13px]" />').expected, undefined)
})

test('raw-size: style strings only after a spacing, radius or font size key', () => {
  assert.equal(one("<div style={{ padding: '13px' }} />").rule, 'token/raw-size')
  assert.equal(one("const s = { fontSize: '13px' }").rule, 'token/raw-size')
  assert.equal(scan("const url = 'a13px'").length, 0)
  assert.equal(scan("<div style={{ padding: '0px' }} />").length, 0)
  assert.equal(scan("const w = '13px'").length, 0, 'no size key')
})

test('deprecated-alias: color utilities and var() with replacement text', () => {
  const a = one('<i className="bg-stable-weak" />')
  assert.equal(a.rule, 'token/deprecated-alias')
  assert.equal(a.severity, 'warn')
  assert.equal(a.expected, 'bg-neutral-weak')
  assert.equal(one('<i className="dark:border-stable-weak/50" />').expected, 'border-neutral-weak')
  assert.equal(one('const x = "var(--color-stable-weak)"').expected, 'var(--color-neutral-weak)')
  const p = one('<i className="text-placeholder" />')
  assert.match(p.expected, /^text-subtle \(look changes: /)
  assert.ok(p.expected.length <= 200)
  assert.match(one('<i className="bg-on-primary" />').expected, /bg-primary-solid/)
  assert.equal(scan('<i className="bg-neutral-weak text-subtle" />').length, 0)
})

test('deprecated-alias: typography alias and no-alias notes', () => {
  assert.equal(one('<i className="text-ui-caption-xs" />').expected, 'text-body-2xs')
  const x = one('<i className="text-ui-control-xs" />')
  assert.match(x.expected, /text-body-2xs/)
  assert.match(x.expected, /look changes: lineHeight 12px -> 16px/)
  assert.equal(scan('<i className="text-body-2xs text-ui-control-xsx" />').length, 0)
})

test('scanLine: order by column, rule filter, valid finding shape', () => {
  const line = '<i className="p-[13px] bg-[#123456] bg-stable-weak" />'
  assert.deepEqual(scan(line).map((r) => r.rule), ['token/raw-size', 'token/raw-color', 'token/deprecated-alias'])
  assert.deepEqual(scan(line, ctx, ['token/raw-color']).map((r) => r.rule), ['token/raw-color'])
  assert.equal(scan(line)[0].col, line.indexOf('p-[13px]') + 1)
  const r = scan(line)[1]
  const f = { v: 1, run: 'x', skill: 'token-discipline', rule: r.rule, status: 'fail', severity: r.severity, source: 'script', file: 'a.tsx', line: 1, col: r.col, evidence: r.evidence, ref: 'cui:styling.semantic-tokens', adapter: 'createui' }
  assert.deepEqual(validateFinding(f), [])
})

test('scanLine: no double report when a color function sits inside an arbitrary class', () => {
  assert.equal(scan('<i className="bg-[rgb(1,2,3)]" />').length, 1)
  assert.equal(scan('<i className="bg-[#123456]" />').length, 1)
})

// ---- SKV01-B2: multi-line sources and the alpha-step decision ----

const text = (src, rules) => scanText(src, ctx, rules ? { rules } : undefined)
const lineOf = (src, offset) => src.slice(0, offset).split('\n').length

test('scanText: a template literal className over several lines is one unit', () => {
  const src = ['<i className={`flex', '  hover:', 'bg-[#123456] p-[13px]`} />'].join('\n')
  const hits = text(src)
  assert.deepEqual(hits.map((h) => h.rule), ['token/raw-color', 'token/raw-size'])
  assert.equal(lineOf(src, hits[0].offset), 3)
  assert.equal(src.slice(hits[0].offset, hits[0].offset + 'bg-[#123456]'.length), 'bg-[#123456]')
})

test('scanText: a double-quoted JSX attribute over several lines is scanned, a variant chain keeps its prefix', () => {
  const src = '<i\n  className="flex\n    dark:bg-[#0A0A0A]\n    p-[13px]"\n/>'
  const hits = text(src)
  assert.deepEqual(hits.map((h) => h.evidence), ['dark:bg-[#0A0A0A]', 'p-[13px]'])
  assert.deepEqual(hits.map((h) => lineOf(src, h.offset)), [3, 4])
})

test('scanText: an apostrophe or a stray backtick does not swallow the rest of the file', () => {
  const src = ["// it's a comment", "const a = 1", "<i className=\"p-[13px]\" />", "const b = 'x'"].join('\n')
  const hits = text(src)
  assert.equal(hits.length, 1)
  assert.equal(lineOf(src, hits[0].offset), 3)
  const runaway = '`' + Array.from({ length: 80 }, (_, i) => `l${i}`).join('\n') + '\n<i className="p-[13px]" />'
  assert.equal(text(runaway).length, 1, 'an unclosed template falls back to line by line after the cap')
})

test('scanText: block comments over several lines do not break the scan', () => {
  const src = ['/* don\'t', ' still comment */', '<i className="p-[13px]" />'].join('\n')
  const hits = text(src)
  assert.equal(hits.length, 1)
  assert.equal(lineOf(src, hits[0].offset), 3)
})

test('alpha steps: palette alpha classes are palette (error), the semantic on-base alpha tokens are not', () => {
  assert.equal(one('<i className="bg-white-alpha-8" />').rule, 'token/raw-color')
  assert.equal(one('<i className="bg-neutral-alpha-16" />').rule, 'token/raw-color')
  assert.equal(scan('<i className="bg-on-base-alpha-8 text-on-strong-alpha-80" />').length, 0)
})

test('scanText: a hex inside a template literal that breaks over lines is found on its own line', () => {
  const src = '<i style={{ boxShadow: `0 0 0 1px\n  #FF8C8A` }} />'
  const hits = text(src)
  assert.equal(hits.length, 1)
  assert.equal(hits[0].evidence, '#FF8C8A')
  assert.equal(lineOf(src, hits[0].offset), 2)
  assert.equal(scan('  #FF8C8A` }} />').length, 0, 'the single line alone has no quote to judge by')
})

// ---- SKV01-B3: KI fixes (hex context, size key, comments) ----
test('B3 raw-color: a hex in ordinary text or a selector is not a color', () => {
  assert.equal(scan('<i title="Order #1234" />').length, 0)
  assert.equal(scan("const sel = '#feed'").length, 0, 'short whole-literal hex without a color key is ambiguous')
  assert.equal(scan('document.querySelector("#abc")').length, 0)
  assert.equal(scan('el.closest("#aabbcc")').length, 0)
  assert.equal(scan('document.getElementById("#aabbcc")').length, 0)
  assert.equal(scan("node.matches('#abcdef')").length, 0)
  assert.equal(scan('const label = "Invoice #ff0000 paid"').length, 0, 'text with a hex-looking token, no color key')
})

test('B3 raw-color: a color key or a whole 6/8 digit literal still counts', () => {
  assert.equal(one("const c = '#ff0000'").rule, 'token/raw-color')
  assert.equal(one("const c = '#ff000080'").rule, 'token/raw-color')
  assert.equal(one('const color = "#FFF"').rule, 'token/raw-color')
  assert.equal(one("<path fill='#feed' />").rule, 'token/raw-color')
  assert.equal(one("const s = { border: '1px solid #fff' }").rule, 'token/raw-color')
  assert.equal(one("const s = { 'background-color': '#abc' }").rule, 'token/raw-color')
})

test('B3 raw-color: var() fallback is a real color and is reported (decision)', () => {
  assert.equal(one("const c = 'var(--x, #fff)'").rule, 'token/raw-color')
  assert.equal(scan("const c = 'var(--x)'").length, 0)
})

test('B3 raw-size: the key right before the value decides, not the line', () => {
  assert.equal(scan("<div style={{ width: '13px' }} />").length, 0)
  assert.equal(scan('<Icon size="16px" style={s} />').length, 0)
  assert.equal(scan("const s = { height: '13px', padding: '4px' }").map((h) => h.evidence).join(), "'4px'")
  assert.equal(one("<div style={{ paddingTop: '13px' }} />").rule, 'token/raw-size')
  assert.equal(one("const s = { rowGap: '7px' }").rule, 'token/raw-size')
  assert.equal(one("const s = { borderTopLeftRadius: '7px' }").rule, 'token/raw-size')
  assert.equal(one("const s = { 'line-height': '13px' }".replace('line-height', 'lineHeight')).rule, 'token/raw-size')
  assert.equal(one('<Box padding="13px" />').rule, 'token/raw-size')
})

test('B3 scanText: comments are not scanned, positions are kept', () => {
  assert.equal(text('// was bg-[#ffffff]\n').length, 0)
  assert.equal(text('const a = 1 // p-[13px]\n').length, 0)
  assert.equal(text('/* text-neutral-500 */').length, 0)
  assert.equal(text('<i>{/* p-[13px] */}</i>').length, 0)
  assert.equal(text('/*\n bg-[#123456]\n*/').length, 0)
  const src = '/* old p-[7px] */ <i className="p-[13px]" />\n// x\n<i className="bg-[#123456]" />'
  const hits = text(src)
  assert.deepEqual(hits.map((h) => h.evidence), ['p-[13px]', 'bg-[#123456]'])
  assert.equal(src.slice(hits[0].offset, hits[0].offset + 8), 'p-[13px]')
  assert.equal(lineOf(src, hits[1].offset), 3)
  assert.equal(text('const u = "http://x.test/p-[13px]"').length, 1, '// inside a string is not a comment')
  assert.equal(text('const u = "/* p-[13px] */"').length, 1, '/* inside a string is not a comment')
})

// ---- SKV01-B4: KI fixes (regex literals, dq and template branches, kebab size keys) ----
test('B4 scanText: a regex literal holding /* or // is not a comment', () => {
  const after = '\n<i className="p-[13px]" />\n<i className="bg-[#123456]" />'
  for (const re of ["url.replace(/\\/*$/, '')", 'const r = /[/*]/', 'const r = /a\\/\\/b/g', 'if (/^\\/\\//.test(u)) go()', 'return /[/]*/.test(s)', 'x = [/\\/*/, /b/]']) {
    assert.deepEqual(text(re + after).map((h) => h.evidence), ['p-[13px]', 'bg-[#123456]'], re)
  }
  assert.equal(text('const q = a / b /* p-[13px] */').length, 0, 'division then a real comment')
  assert.equal(text('const q = (a) / 2 // p-[13px]').length, 0, 'division then a line comment')
  assert.equal(text('<i className="p-[13px]" /> <b />').length, 1, 'JSX self-closing slash is not a regex')
  assert.equal(text('<p>a</p> /* p-[13px] */').length, 0, 'JSX closing slash is not a regex')
})

test('B4 scanText: multi-line double-quoted JSX attribute: // inside is text, the value is scanned', () => {
  const src = '<a href="https://x.test/\n  p-[13px]" className="bg-[#123456]" />\n<i className="p-[7px]" />'
  assert.deepEqual(text(src).map((h) => h.evidence), ['p-[13px]', 'bg-[#123456]', 'p-[7px]'])
  assert.equal(text('<i title="line one\n // not a comment p-[13px]\n" />').length, 1)
})

test('B4 scanText: template literal: // inside is text, a comment after it still blanks', () => {
  assert.equal(text('const s = `a // p-[13px]`').length, 1)
  assert.equal(text('const s = `a /* p-[13px] */ b`').length, 1)
  assert.equal(text('const s = `a ${x}` // p-[13px]').length, 0)
  assert.equal(text('const s = `a\n // p-[13px]\n`').length, 1, 'multi-line template')
})

test('B4 scanText: JSX text with // blanks the rest of that line (known limit, documented)', () => {
  assert.equal(text('<p>Use // here</p> <i className="p-[13px]" />').length, 0)
  assert.equal(text('<p>Use // here</p>\n<i className="p-[13px]" />').length, 1, 'only that line')
  assert.equal(text('<p>https://x.test</p> <i className="p-[13px]" />').length, 1, 'a URL is not a comment')
})

test('B4 raw-size: kebab-case keys are judged like camelCase, a conditional value is not', () => {
  assert.equal(one("const s = { 'padding-left': '13px' }").rule, 'token/raw-size')
  assert.equal(one("const s = { 'font-size': '13px' }").rule, 'token/raw-size')
  assert.equal(one("const s = { 'row-gap': '13px' }").rule, 'token/raw-size')
  assert.equal(one("const s = { 'border-top-left-radius': '7px' }").rule, 'token/raw-size')
  assert.equal(scan("const s = { 'max-width': '13px' }").length, 0)
  assert.equal(scan("const s = { padding: ok ? '13px' : '8px' }").length, 0, 'conditional: not scanned (documented)')
})

test('a long line without spaces is scanned in linear time', () => {
  const lines = { '<': '<'.repeat(100_000), '<button>': '<button>'.repeat(12_500), 'short chains': '<<:'.repeat(33_000), 'runs under the limit': `${'<'.repeat(499)} `.repeat(200), 'many literals': '"a" '.repeat(25_000) }
  for (const [label, line] of Object.entries(lines)) {
    const t = performance.now()
    scanText(line, ctx)
    assert.ok(performance.now() - t < 1000, `${label}: ${Math.round(performance.now() - t)} ms`)
  }
  assert.equal(scan(`${'<'.repeat(100_000)} bg-red-500`).length, 1)
})
