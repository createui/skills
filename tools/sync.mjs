#!/usr/bin/env node
// Copies shared sources into every skill so a skill folder installs on its own (ADR Karar 2, copy rule).
//   shared/lib/*.mjs            -> skills/<name>/scripts/_lib/
//   adapters/*.md               -> skills/<name>/references/adapters/
//   shared/data/*.json          -> skills/<name>/references/
//   shared/schema/finding.v1.json -> skills/<name>/references/
// Usage: node tools/sync.mjs          copy
//        node tools/sync.mjs --check  report drift, change nothing (exit 1 on drift)
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isMain } from './is-main.mjs'
import { fileURLToPath } from 'node:url'

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const list = (dir, ext) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(ext)).sort() : [])

export function skillNames(root = repoRoot) {
  const dir = path.join(root, 'skills')
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'SKILL.md'))).sort() : []
}

// [{ src, dest }] with repo-relative posix paths.
export function plan(root = repoRoot) {
  const pairs = []
  for (const skill of skillNames(root)) {
    const base = `skills/${skill}`
    for (const f of list(path.join(root, 'shared/lib'), '.mjs')) pairs.push({ src: `shared/lib/${f}`, dest: `${base}/scripts/_lib/${f}` })
    for (const f of list(path.join(root, 'adapters'), '.md')) pairs.push({ src: `adapters/${f}`, dest: `${base}/references/adapters/${f}` })
    for (const f of list(path.join(root, 'shared/data'), '.json')) pairs.push({ src: `shared/data/${f}`, dest: `${base}/references/${f}` })
    for (const f of list(path.join(root, 'shared/schema'), '.json')) pairs.push({ src: `shared/schema/${f}`, dest: `${base}/references/${f}` })
  }
  return pairs
}

export const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

export function drift(root = repoRoot) {
  return plan(root).filter(({ src, dest }) => !fs.existsSync(path.join(root, dest)) || sha(path.join(root, src)) !== sha(path.join(root, dest)))
}

if (isMain(import.meta.url)) {
  const check = process.argv.includes('--check')
  const bad = drift()
  if (check) {
    for (const d of bad) console.error(`drift: ${d.dest} differs from ${d.src}`)
    console.log(`sync --check: ${bad.length} drifted of ${plan().length}`)
    process.exit(bad.length ? 1 : 0)
  }
  for (const { src, dest } of bad) {
    fs.mkdirSync(path.dirname(path.join(repoRoot, dest)), { recursive: true })
    fs.copyFileSync(path.join(repoRoot, src), path.join(repoRoot, dest))
  }
  console.log(`sync: ${bad.length} copied, ${plan().length - bad.length} already current`)
}
