import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_EXCLUDED_DIRS = ['node_modules', '.next', 'dist', 'build', '.git', '.design-review', 'coverage', '.turbo', '.cache']
export const MAX_FILES = 5000
// Agent tooling lives here (installed skills, worktrees); it is not the project's UI.
const AGENT_DIR = '.claude'

// Config, test and story files are not product UI; checks that judge UI leave them out and count them.
export const NOT_AUTHORED = /(^|\/)__tests__\/|\.(config|test|spec|stories)\.[^/]+$/

const isMinified = (name) => /\.min\./.test(name)
const isDeclaration = (name) => name.endsWith('.d.ts')
const isGeneratedName = (name) => /\.generated\./.test(name)

// First lines marked "@generated" are skipped (generated files are not authored).
function hasGeneratedMarker(abs) {
  try {
    const fd = fs.openSync(abs, 'r')
    const buf = Buffer.alloc(300)
    const n = fs.readSync(fd, buf, 0, 300, 0)
    fs.closeSync(fd)
    return /@generated/.test(buf.toString('utf8', 0, n))
  } catch {
    return false
  }
}

// An installed skill may carry its evals fixtures, which are wrong on purpose.
const isSkillEvals = (abs) => path.basename(abs) === 'evals' && fs.existsSync(path.join(path.dirname(abs), 'SKILL.md'))

function toPosix(p) {
  return p.split(path.sep).join('/')
}

// True when `abs` resolves, symbolic links included, to a place inside `root`.
export function insideRoot(root, abs) {
  const rel = path.relative(fs.realpathSync(root), fs.realpathSync(abs))
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

// Returns { files: [relative posix paths, sorted], truncated }.
// `only` limits the scan to the given files/dirs (relative to root); symlinks are never followed, and a path that
// reaches outside root through a linked parent directory is ignored.
// `.claude` and skill evals folders are left out unless `only` names them or a path inside them.
export function walkFiles(root, { exts = ['.tsx', '.jsx'], only = null, max = MAX_FILES } = {}) {
  const found = []
  const wantExt = (name) => exts.includes(path.extname(name))
  function visit(abs) {
    const st = fs.lstatSync(abs)
    if (st.isSymbolicLink()) return
    const name = path.basename(abs)
    if (st.isDirectory()) {
      if (DEFAULT_EXCLUDED_DIRS.includes(name) && abs !== root) return
      if (!starts.includes(abs) && (name === AGENT_DIR || isSkillEvals(abs))) return
      for (const e of fs.readdirSync(abs).sort()) visit(path.join(abs, e))
    } else if (st.isFile()) {
      if (!wantExt(name) || isMinified(name) || isDeclaration(name) || isGeneratedName(name)) return
      if (hasGeneratedMarker(abs)) return
      found.push(toPosix(path.relative(root, abs)))
    }
  }
  const starts = only && only.length ? only.map((f) => path.resolve(root, f)) : [root]
  for (const s of starts) {
    const rel = path.relative(root, s)
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue
    if (fs.existsSync(s) && insideRoot(root, s)) visit(s)
  }
  const files = [...new Set(found)].sort()
  return { files: files.slice(0, max), truncated: files.length > max }
}
