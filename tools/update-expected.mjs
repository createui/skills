#!/usr/bin/env node
// Regenerates expected.jsonl and expected-run.json of a skill's eval fixtures from the real check script.
//   node tools/update-expected.mjs <skill> [fixture...]          dry run: lists fixtures whose expected files would change
//   node tools/update-expected.mjs <skill> [fixture...] --write  rewrites them (review the git diff by eye afterwards)
// Dev tool, not part of a skill: it runs the skill's check script in a temp copy of each fixture (the same way the golden tests do).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const write = args.includes('--write')
const [skill, ...names] = args.filter((a) => a !== '--write')
if (!skill) {
  console.error('usage: node tools/update-expected.mjs <skill> [fixture...] [--write]')
  process.exit(2)
}
const skillDir = path.join(root, 'skills', skill)
const scripts = fs.existsSync(path.join(skillDir, 'scripts')) ? fs.readdirSync(path.join(skillDir, 'scripts')).filter((f) => f.startsWith('check-') && f.endsWith('.mjs')) : []
if (scripts.length !== 1) {
  console.error(`expected exactly one check-*.mjs in skills/${skill}/scripts, found ${scripts.length}`)
  process.exit(2)
}
const fixturesDir = path.join(skillDir, 'evals', 'fixtures')
const all = fs.readdirSync(fixturesDir).sort()
const pick = names.length ? names : all
const unknown = pick.filter((n) => !all.includes(n))
if (unknown.length) {
  console.error(`unknown fixture: ${unknown.join(', ')}`)
  process.exit(2)
}
const trap = path.join(root, 'tools', 'fetch-trap.mjs')
const readLines = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
let changed = 0
for (const name of pick) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ue-${name}-`))
  fs.cpSync(path.join(fixturesDir, name), dir, { recursive: true })
  const r = spawnSync(process.execPath, ['--import', trap, path.join(skillDir, 'scripts', scripts[0]), '--root', dir, '--run', 'r-golden'], { encoding: 'utf8' })
  if (r.status === 2) {
    fs.rmSync(dir, { recursive: true, force: true })
    console.error(`${name}: script failed (exit 2): ${r.stderr}`)
    process.exit(2)
  }
  const gotFindings = readLines(path.join(dir, '.design-review', 'findings.jsonl'))
  const runs = readLines(path.join(dir, '.design-review', 'runs.jsonl')).split('\n').filter(Boolean)
  const header = JSON.parse(runs.at(-1))
  fs.rmSync(dir, { recursive: true, force: true }) // temp copy is no longer needed
  const oldRun = JSON.parse(fs.readFileSync(path.join(fixturesDir, name, 'expected-run.json'), 'utf8'))
  // Keep the same keys the fixture already pins; take their values from this run (exit comes from the process).
  const nextRun = Object.fromEntries(Object.keys(oldRun).map((k) => [k, k === 'exit' ? r.status : header[k]]))
  const nextRunText = `${JSON.stringify(nextRun, null, 2)}\n`
  const fFile = path.join(fixturesDir, name, 'expected.jsonl')
  const rFile = path.join(fixturesDir, name, 'expected-run.json')
  const diffF = readLines(fFile) !== gotFindings
  const diffR = readLines(rFile) !== nextRunText
  if (diffF || diffR) changed++
  console.log(`${name}: ${diffF || diffR ? `changes (${[diffF && 'expected.jsonl', diffR && 'expected-run.json'].filter(Boolean).join(', ')})` : 'unchanged'}`)
  if (write && diffF) fs.writeFileSync(fFile, gotFindings)
  if (write && diffR) fs.writeFileSync(rFile, nextRunText)
}
console.log(`${changed} of ${pick.length} fixtures ${write ? 'rewritten' : 'would change (dry run, add --write)'}`)
