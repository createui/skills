// The release refresh tooling: symlinked invocation, tag-only input, staleness warning.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { MAX_DATA_AGE_DAYS, publishedVersions, staleness } from './check-stale.mjs'
import { build, parseAliases } from './gen-data.mjs'
import { checkedSkills, extract, skippedSkills } from './refresh.mjs'
import { repoRoot } from './sync.mjs'

// Only the folders this file created; removed even when a test fails.
const created = []
const temp = (name) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`))
  created.push(dir)
  return dir
}
after(() => created.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })))

test('generators still run when called through a symlinked path (macOS /tmp)', () => {
  const link = path.join(temp('link'), 'repo')
  fs.symlinkSync(repoRoot, link, 'dir')
  for (const script of ['gen-tokens.mjs', 'gen-data.mjs', 'refresh.mjs']) {
    const r = spawnSync(process.execPath, [path.join(link, 'tools', script)], { encoding: 'utf8' })
    assert.equal(r.status, 2, script)
    assert.match(r.stderr, /usage:/, script)
  }
})

test('refresh accepts release tags only, not branches or shas', () => {
  const repo = temp('product')
  const git = (...a) => spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' })
  git('init', '-q', '-b', 'main')
  git('commit', '-q', '--allow-empty', '-m', 'x')
  const sha = git('rev-parse', 'HEAD').stdout.trim()
  for (const ref of ['main', sha]) assert.throws(() => extract(repo, ref, temp('out')), /is not a tag/)
})

test('component source aliases become deprecated values, and a missing table is an error', () => {
  const source = `const X_LAYOUT_ALIASES = { "vertical-line": "horizontal-line" } as const
const X_LAYOUT_ADVICE = {
  "vertical-line": 'layout="horizontal-line" iconPosition="top"',
} as const`
  const [alias] = parseAliases(source, 'X_LAYOUT')
  assert.deepEqual(alias, { from: 'vertical-line', to: 'horizontal-line', note: 'layout="horizontal-line" iconPosition="top"' })
  const data = build({ items: {} }, 'v1.0.0@abc1234', null, [{ ...alias, tag: 'Tabs', prop: 'layout' }])
  assert.equal(data.deprecated.Tabs.layout['vertical-line'].to, 'horizontal-line')
  assert.throws(() => parseAliases(source, 'Y_LAYOUT'), /not found/)
})

const versions = (...list) => publishedVersions(JSON.stringify(Object.fromEntries([['modified', '2030-01-01T00:00:00Z'], ...list.map((v) => [v, '2030-01-01T00:00:00Z'])])))
const beta = { a: { ref: 'v2.0.0-beta.1@abc1234', committed: '2030-01-01T00:00:00Z' } }

test('staleness ignores a late publish of the same version', () => {
  assert.deepEqual(staleness(beta, versions('0.9.1', '2.0.0-beta.1')), [])
})

test('staleness ignores a patch on the old 0.x line', () => {
  assert.deepEqual(staleness(beta, versions('0.9.1', '0.9.2')), [])
})

test('staleness warns on the next prerelease of the data line', () => {
  assert.match(staleness(beta, versions('2.0.0-beta.2', '2.0.0-beta.1'))[0], /cli 2\.0\.0-beta\.2 is newer/)
  assert.match(staleness(beta, versions('2.0.0-beta.10', '2.0.0-beta.9'))[0], /beta\.10 is newer/)
})

test('staleness warns on the final release', () => {
  assert.match(staleness(beta, versions('2.0.0-beta.2', '2.0.0'))[0], /cli 2\.0\.0 is newer/)
})

test('staleness does not compare the next channel by version number with another prerelease of the same version', () => {
  assert.deepEqual(staleness(beta, versions('2.0.0-next.2', '2.0.0-next.3')), [])
  assert.match(staleness(beta, versions('2.1.0-next.0'))[0], /2\.1\.0-next\.0 is newer/)
  assert.match(staleness({ a: { ref: 'v2.0.0-next.2@abc1234' } }, versions('2.0.0-next.3'))[0], /next\.3 is newer/)
})

const published = (times) => publishedVersions(JSON.stringify(times))
const at = (day) => Date.parse(`2030-01-${day}T00:00:00Z`)
const nextAfter = published({ '2.0.0-next.2': '2029-12-20T00:00:00Z', '2.0.0-next.3': '2030-01-02T00:00:00Z' })

test('staleness reports a later next publish once the data is older than the limit', () => {
  assert.equal(MAX_DATA_AGE_DAYS, 7)
  assert.deepEqual(staleness(beta, nextAfter, at('08')), [])
  assert.match(staleness(beta, nextAfter, at('09'))[0], /8 days old, and @create-ui\/cli 2\.0\.0-next\.3 was published after it/)
})

test('staleness stays quiet on old data when next was published before it', () => {
  assert.deepEqual(staleness(beta, published({ '2.0.0-next.2': '2029-12-20T00:00:00Z' }), at('30')), [])
})

test('staleness says so when the data has no commit time to compare with next', () => {
  assert.match(staleness({ a: { ref: 'v2.0.0-beta.1@abc1234' } }, nextAfter, at('30'))[0], /no commit time/)
})

test('refresh only regenerates fixtures of skills that have a check script', () => {
  const skills = checkedSkills()
  assert.ok(skills.includes('accessibility-check'))
  // Equality, so a skill that drops out of the list by accident is named here.
  assert.deepEqual(skippedSkills(), ['governance-report'], 'it has fixtures and report.mjs, no check-*.mjs')
})

test('staleness reports an unreadable version list or source ref', () => {
  assert.match(staleness({ a: { ref: 'main' } }, versions('2.0.0'))[0], /no release version/)
  assert.match(staleness(beta, publishedVersions('npm error'))[0], /not checked/)
})
