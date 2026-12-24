#!/usr/bin/env node
// One command that brings the bundled Create UI data up to a product release.
//
//   node tools/refresh.mjs --product <product repo dir> --ref <release tag> [--write-expected]
//
// Reads the sources with `git show` from the tag (no checkout, the product repo is never written), generates both
// shared/data files, copies them into every skill, checks the eval fixtures and runs the tests.
// Only release tags are accepted: data from a branch tip would not match what users have installed.
// Changed fixtures are only listed; pass --write-expected after reading why they changed.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { build, COMPONENT_ALIASES, loadMaps, parseAliases } from './gen-data.mjs'
import { buildTokens, loadSources } from './gen-tokens.mjs'
import { isMain } from './is-main.mjs'
import { repoRoot, skillNames } from './sync.mjs'

export const SOURCES = {
  'tokens.ts': 'apps/v4/registry/tokens.ts',
  'color-map.ts': 'packages/createui/src/migrations/color-map.ts',
  'createui-spacing.ts': 'apps/v4/lib/createui-spacing.ts',
  'createui-typography.ts': 'apps/v4/lib/createui-typography.ts',
  'createui-rounded.ts': 'apps/v4/lib/createui-rounded.ts',
  'globals.css': 'apps/v4/styles/globals.css',
  'maps/size-scale-map.ts': 'packages/createui/src/migrations/size-scale-map.ts',
  'maps/variant-map.ts': 'packages/createui/src/migrations/variant-map.ts',
  'maps/props-map.ts': 'packages/createui/src/migrations/props-map.ts',
  'reference.json': 'apps/v4/registry/__reference__.json',
  ...Object.fromEntries(COMPONENT_ALIASES.map((a) => [`ui/${path.basename(a.file)}`, a.file])),
}

const git = (product, ...args) => execFileSync('git', ['-C', product, ...args], { maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })

// Copies every source of `tag` into `dir`; returns { ref: "<tag>@<short sha>", committed } for generated_from.
export function extract(product, tag, dir) {
  let sha
  try {
    sha = git(product, 'rev-parse', '--verify', `refs/tags/${tag}^{commit}`).toString().trim()
  } catch {
    throw new Error(`${tag} is not a tag in ${product} (run \`git fetch --tags\` there if it is new)`)
  }
  for (const sub of ['maps', 'ui']) fs.mkdirSync(path.join(dir, sub), { recursive: true })
  for (const [name, file] of Object.entries(SOURCES)) fs.writeFileSync(path.join(dir, name), git(product, 'show', `${sha}:${file}`))
  const committed = git(product, 'log', '-1', '--format=%cI', sha).toString().trim()
  return { ref: `${tag}@${sha.slice(0, 9)}`, committed }
}

// Skills whose fixtures update-expected can run: they have fixtures and a check-*.mjs script.
export function checkedSkills(root = repoRoot) {
  return skillNames(root).filter((skill) => {
    const dir = path.join(root, 'skills', skill)
    return fs.existsSync(path.join(dir, 'evals/fixtures')) && fs.readdirSync(path.join(dir, 'scripts')).some((f) => /^check-.*\.mjs$/.test(f))
  })
}

// Skills that have fixtures and are left out of checkedSkills, so their expected files stay as they are.
export function skippedSkills(root = repoRoot) {
  const checked = checkedSkills(root)
  return skillNames(root).filter((skill) => !checked.includes(skill) && fs.existsSync(path.join(root, 'skills', skill, 'evals/fixtures')))
}

const node = (...args) => spawnSync(process.execPath, args, { cwd: repoRoot, stdio: 'inherit' }).status

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

async function main() {
  const product = arg('product')
  const tag = arg('ref')
  if (!product || !tag) {
    console.error('usage: node tools/refresh.mjs --product <product repo dir> --ref <release tag> [--write-expected]')
    return 2
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-refresh-'))
  let components, tokens
  try {
    const { ref, committed } = extract(path.resolve(product), tag, dir)
    // Both files are built before either is written, so a failure leaves the repo untouched.
    const aliases = COMPONENT_ALIASES.flatMap((a) => {
      const source = fs.readFileSync(path.join(dir, 'ui', path.basename(a.file)), 'utf8')
      return parseAliases(source, a.name).map((x) => ({ ...x, tag: a.tag, prop: a.prop, file: a.file }))
    })
    components = build(JSON.parse(fs.readFileSync(path.join(dir, 'reference.json'), 'utf8')), ref, await loadMaps(path.join(dir, 'maps')), aliases)
    tokens = buildTokens(await loadSources(dir), ref)
    for (const data of [components, tokens]) data.generated_from.committed = committed
    console.log(`refresh: ${ref}: ${components.count} components, ${Object.keys(tokens.semantic).length} semantic tokens`)
  } catch (e) {
    console.error(`refresh: ${e.message}`)
    return 2
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  for (const [name, data] of [['createui-components.json', components], ['createui-tokens.json', tokens]]) {
    fs.writeFileSync(path.join(repoRoot, 'shared/data', name), JSON.stringify(data, null, 1) + '\n')
  }
  const synced = node('tools/sync.mjs')
  if (synced !== 0) return synced ?? 1
  const write = process.argv.includes('--write-expected') ? ['--write'] : []
  for (const skill of skippedSkills()) console.log(`refresh: ${skill}: no check-*.mjs, fixtures not regenerated`)
  for (const skill of checkedSkills()) {
    const status = node('tools/update-expected.mjs', skill, ...write)
    if (status !== 0) return status ?? 1
  }
  return node('--test', '--test-concurrency=3') ?? 1
}

if (isMain(import.meta.url)) process.exitCode = await main()
