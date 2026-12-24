#!/usr/bin/env node
// Warns when npm has a CLI version higher (semver) than the release the bundled data was generated from, or a newer
// publish on the `next` channel while the data is more than MAX_DATA_AGE_DAYS old. Never fails the build.
// The product repo is private, so its release tags cannot be read here; the npm version list is public.
//
//   npm view @create-ui/cli time --json | node tools/check-stale.mjs
import fs from 'node:fs'
import path from 'node:path'
import { isMain } from './is-main.mjs'
import { repoRoot } from './sync.mjs'

// Starting value, not measured: how old the data may be before a later `next` publish is reported.
export const MAX_DATA_AGE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

// { core: [major, minor, patch], pre: [identifiers] } of "2.0.0-beta.1", "v2.0.0-beta.1@abc1234", undefined otherwise.
export function parseVersion(text) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?(?:@.*)?$/.exec(text ?? '')
  return m ? { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4]?.split('.') ?? [] } : undefined
}

// Semver precedence: a prerelease is below its release; numeric identifiers compare as numbers and rank below text ones.
export function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return Math.sign(a.core[i] - b.core[i])
  if (!a.pre.length || !b.pre.length) return Math.sign(b.pre.length - a.pre.length)
  for (let i = 0; i < Math.min(a.pre.length, b.pre.length); i++) {
    const [x, y] = [a.pre[i], b.pre[i]]
    if (x === y) continue
    const [nx, ny] = [/^\d+$/.test(x), /^\d+$/.test(y)]
    if (nx && ny) return Math.sign(Number(x) - Number(y))
    if (nx !== ny) return nx ? -1 : 1
    return x < y ? -1 : 1
  }
  return Math.sign(a.pre.length - b.pre.length)
}

// `next` is the CLI's npm channel, not a release stage: 2.0.0-next.2 sorts above 2.0.0-beta.1 by spelling only,
// so such a pair is compared by publish time instead (nextPublish).
const otherChannel = (v, data) => String(v.core) === String(data.core) && v.pre[0] === 'next' && data.pre.length > 0 && data.pre[0] !== 'next'

// { version: publish time } of an `npm view <pkg> time --json` answer, undefined when it cannot be read.
export function publishedVersions(text) {
  let times
  try {
    times = JSON.parse(text)
  } catch {
    return undefined
  }
  const versions = Object.keys(times ?? {}).filter((key) => parseVersion(key))
  return versions.length ? Object.fromEntries(versions.map((v) => [v, times[v]])) : undefined
}

// Warning for data older than the limit while the `next` channel of its version was published after it.
function nextPublish(file, from, data, versions, now) {
  const latest = Object.keys(versions)
    .filter((version) => otherChannel(parseVersion(version), data))
    .sort((a, b) => Date.parse(versions[a]) - Date.parse(versions[b]))
    .at(-1)
  if (!latest) return []
  const committed = Date.parse(from.committed)
  if (Number.isNaN(committed)) return [`${file} has no commit time, its age against @create-ui/cli ${latest} is unknown: regenerate it with tools/refresh.mjs`]
  const age = Math.floor((now - committed) / DAY_MS)
  if (age <= MAX_DATA_AGE_DAYS || !(Date.parse(versions[latest]) > committed)) return []
  return [`${file} is from ${from.ref}, ${age} days old, and @create-ui/cli ${latest} was published after it: run tools/refresh.mjs with the newest release tag`]
}

// `sources` is { file: generated_from }. Returns warning lines.
export function staleness(sources, versions, now = Date.now()) {
  if (!versions) return ['could not read the npm versions, data age not checked']
  return Object.entries(sources).flatMap(([file, from]) => {
    const data = parseVersion(from.ref)
    if (!data) return [`${file} has no release version in its source ref (${from.ref}): regenerate it with tools/refresh.mjs`]
    const newest = Object.keys(versions)
      .map((version) => ({ version, parsed: parseVersion(version) }))
      .filter(({ parsed }) => compareVersions(parsed, data) > 0 && !otherChannel(parsed, data))
      .sort((a, b) => compareVersions(a.parsed, b.parsed))
      .at(-1)
    if (!newest) return nextPublish(file, from, data, versions, now)
    return [`${file} is from ${from.ref}, but @create-ui/cli ${newest.version} is newer: run tools/refresh.mjs with the newest release tag`]
  })
}

if (isMain(import.meta.url)) {
  const sources = {}
  for (const file of ['createui-components.json', 'createui-tokens.json']) {
    sources[file] = JSON.parse(fs.readFileSync(path.join(repoRoot, 'shared/data', file), 'utf8')).generated_from
  }
  const warnings = staleness(sources, publishedVersions(fs.readFileSync(0, 'utf8')))
  for (const line of warnings) console.log(`::warning title=Create UI data::${line}`)
  if (!warnings.length) console.log('check-stale: nothing to report')
}
