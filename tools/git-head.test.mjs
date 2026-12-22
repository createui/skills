import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { readGitHead } from '../shared/lib/review-io.mjs'

const SHA = 'a'.repeat(40)
const SHA256 = 'b'.repeat(64)

// A temp folder with a project in proj/ and files next to it that the project must not reach.
function setup(t, files) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'git-head-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(base, name)), { recursive: true })
    fs.writeFileSync(path.join(base, name), text)
  }
  return path.join(base, 'proj')
}

test('a HEAD ref cannot read a file outside the git folder', (t) => {
  for (const ref of ['../../sec/secret.txt', '../../../../../../../../etc/hosts', 'refs/../../../sec/secret.txt']) {
    const root = setup(t, { 'proj/.git/HEAD': `ref: ${ref}\n`, 'proj/.git/refs/keep': '', 'sec/secret.txt': 'CANARY-123\n' })
    assert.equal(readGitHead(root), null, ref)
  }
})

test('a ref name outside refs/ is refused even when the target looks like an object id', (t) => {
  for (const ref of ['../../sec/id', 'refs/../../../sec/id']) {
    const root = setup(t, { 'proj/.git/HEAD': `ref: ${ref}\n`, 'proj/.git/refs/keep': '', 'sec/id': SHA })
    assert.equal(readGitHead(root), null, ref)
  }
})

test('only an object id is returned from HEAD, a loose ref or packed-refs', (t) => {
  const ref = 'ref: refs/heads/main\n'
  for (const files of [
    { 'proj/.git/HEAD': 'CANARY-123\n' },
    { 'proj/.git/HEAD': ref, 'proj/.git/refs/heads/main': 'CANARY-123\n' },
    { 'proj/.git/HEAD': ref, 'proj/.git/packed-refs': 'CANARY-123 refs/heads/main\n' },
    { 'proj/.git': 'gitdir: ../sec\n', 'sec/HEAD': 'CANARY-123\n' },
  ]) assert.equal(readGitHead(setup(t, files)), null, JSON.stringify(files))
})

test('detached HEAD, loose ref and packed-refs return the object id', (t) => {
  const ref = 'ref: refs/heads/feat/a-1.x_y\n'
  assert.equal(readGitHead(setup(t, { 'proj/.git/HEAD': `${SHA256}\n` })), SHA256)
  assert.equal(readGitHead(setup(t, { 'proj/.git/HEAD': ref, 'proj/.git/refs/heads/feat/a-1.x_y': `${SHA}\n` })), SHA)
  assert.equal(readGitHead(setup(t, { 'proj/.git/HEAD': ref, 'proj/.git/packed-refs': `# pack-refs\n${SHA} refs/heads/feat/a-1.x_y\n` })), SHA)
})

test('a worktree .git file resolves through gitdir and commondir', (t) => {
  const files = {
    'proj/.git': 'gitdir: ../main/.git/worktrees/proj\n',
    'main/.git/worktrees/proj/HEAD': 'ref: refs/heads/topic\n',
    'main/.git/worktrees/proj/commondir': '../..\n',
  }
  assert.equal(readGitHead(setup(t, { ...files, 'main/.git/refs/heads/topic': `${SHA}\n` })), SHA)
  assert.equal(readGitHead(setup(t, { ...files, 'main/.git/packed-refs': `${SHA} refs/heads/topic\n` })), SHA)
})
