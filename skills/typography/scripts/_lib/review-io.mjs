// The only module in scripts allowed to write. Everything lands under <root>/.design-review/.
import fs from 'node:fs'
import path from 'node:path'

export const REVIEW_DIR = '.design-review'

// Refuses a symbolic link (or a plain file) in place of the review directory: writing through it would leave the project.
export function assertReviewDir(root) {
  const dir = path.join(root, REVIEW_DIR)
  let st
  try {
    st = fs.lstatSync(dir)
  } catch (e) {
    if (e.code === 'ENOENT') return
    throw e
  }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`${REVIEW_DIR} is a symbolic link or not a directory; refusing to write (remove it first): ${dir}`)
}

function target(root, name) {
  if (name.includes('/') || name.includes('\\') || name.includes('..')) throw new Error(`refusing to write outside ${REVIEW_DIR}: ${name}`)
  assertReviewDir(root)
  const dir = path.join(root, REVIEW_DIR)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, name)
  try {
    if (fs.lstatSync(file).isSymbolicLink()) throw new Error(`${REVIEW_DIR}/${name} is a symbolic link; refusing to write (remove it first)`)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  return file
}

export function appendLines(root, name, lines) {
  if (lines.length) fs.appendFileSync(target(root, name), lines.join('\n') + '\n')
}

export function writeJson(root, name, obj) {
  fs.writeFileSync(target(root, name), JSON.stringify(obj, null, 2) + '\n')
}

export function writeText(root, name, text) {
  fs.writeFileSync(target(root, name), text)
}

export function readLines(root, name) {
  const p = path.join(root, REVIEW_DIR, name)
  if (!fs.existsSync(p)) return []
  return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
}

export function readJson(root, name) {
  const p = path.join(root, REVIEW_DIR, name)
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null
}

// Reads HEAD without running git: .git/HEAD, loose ref, then packed-refs. Handles worktree .git files.
// The repository is untrusted: a ref name must stay under refs/, and only an object id is ever returned.
const REF_NAME = /^refs\/[A-Za-z0-9._\/-]+$/
const OBJECT_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/
const objectId = (value) => (OBJECT_ID.test(value) ? value : null)

export function readGitHead(root) {
  try {
    let gitDir = path.join(root, '.git')
    const st = fs.statSync(gitDir)
    if (st.isFile()) {
      const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(gitDir, 'utf8'))
      if (!m) return null
      gitDir = path.resolve(root, m[1].trim())
    }
    const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim()
    const ref = /^ref:\s*(.+)$/.exec(head)
    if (!ref) return objectId(head)
    const refName = ref[1]
    if (!REF_NAME.test(refName) || refName.split('/').includes('..')) return null
    const loose = path.join(gitDir, refName)
    if (fs.existsSync(loose)) return objectId(fs.readFileSync(loose, 'utf8').trim())
    const common = fs.existsSync(path.join(gitDir, 'commondir')) ? path.resolve(gitDir, fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim()) : gitDir
    for (const dir of [common]) {
      const lp = path.join(dir, refName)
      if (fs.existsSync(lp)) return objectId(fs.readFileSync(lp, 'utf8').trim())
      const pr = path.join(dir, 'packed-refs')
      if (fs.existsSync(pr)) {
        for (const line of fs.readFileSync(pr, 'utf8').split('\n')) {
          const parts = line.split(' ')
          if (parts[1] === refName) return objectId(parts[0])
        }
      }
    }
    return null
  } catch {
    return null
  }
}
