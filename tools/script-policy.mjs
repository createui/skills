// Allowlist for check scripts and shared lib (SECURITY.md). Anything not listed here is a violation,
// so a new module or API needs a deliberate change to this file. Text based: it is a review gate
// against accidental or casual additions, not a sandbox against deliberately obfuscated code.

const NODE_DEFAULT = /^import (fs|path) from 'node:\1'/
const NODE_URL = /^import \{[^{}]*\} from 'node:url'/
const LOCAL = /^import \{[^{}]*\} from '\.\/(?:[\w-]+\/)*[\w.-]+\.mjs'/
const SPECIFIER_OK = /^(?:node:(?:fs|path|url)|\.\/(?:[\w-]+\/)*[\w.-]+\.mjs)$/

// A re-export hands a module's whole API to the importer, past the fs check, so it may only name a local file.
// The clause is read as tokens, not matched by shape: comments are skipped and strings are single units, so
// no spelling of the exported names can hide the `from`.
const TOKEN = /(\s+|\/\*[\s\S]*?\*\/|\/\/[^\n\r\u2028\u2029]*)|('(?:\\[\s\S]|[^'\\\n\r])*'|"(?:\\[\s\S]|[^"\\\n\r])*")|([\p{ID_Continue}$\u200C\u200D]+|[\s\S])/uy
const LOCAL_SPECIFIER = /^\.\/(?:[\w-]+\/)*[\w.-]+\.mjs$/

function* tokens(text, start) {
  const re = new RegExp(TOKEN)
  re.lastIndex = start
  for (let m; (m = re.exec(text)); ) if (!m[1]) yield m[2] ?? m[3]
}

// Module specifiers of every `export * ... from` and `export { ... } from`.
function reExportSources(text) {
  const out = []
  for (const m of text.matchAll(/(?<![\w$.])export(?![\w$])/g)) {
    let prev
    let braces
    let open
    for (const token of tokens(text, m.index + m[0].length)) {
      if (braces === undefined) {
        if (token !== '*' && token !== '{') break
        braces = open = token === '{'
      } else if (open) {
        open = token !== '}'
      } else if (prev === 'from' && /^['"]/.test(token)) {
        out.push(token.slice(1, -1))
        break
      } else if (token === ';' || (braces && token !== 'from')) {
        break
      }
      prev = token
    }
  }
  return out
}

const FS_READ = ['existsSync', 'readFileSync', 'readdirSync', 'lstatSync', 'statSync', 'realpathSync', 'openSync', 'readSync', 'closeSync']
const FS_WRITE = ['mkdirSync', 'writeFileSync', 'appendFileSync']
export const WRITER = 'review-io.mjs'

// Node globals a script may name. `process` is narrowed further below.
const GLOBALS = new Set(['Array', 'Boolean', 'Buffer', 'Date', 'Error', 'JSON', 'Map', 'Math', 'Number', 'Object', 'RegExp', 'Set', 'String', 'URL', 'WeakMap', 'console', 'parseFloat', 'parseInt', 'process', 'undefined'])
// `require` and `module` are not globals in ES modules and appear in prose, so they are matched by use below.
const NODE_GLOBALS = Object.getOwnPropertyNames(globalThis).filter((n) => !GLOBALS.has(n) && n !== 'require' && n !== 'module')
const FORBIDDEN_GLOBAL = new RegExp(`(?<![\\w$.'"\\/-])(?:${NODE_GLOBALS.map((n) => n.replace(/\$/g, '\\$')).join('|')})(?![\\w$'"\\/-])`, 'g')

const PATTERNS = [
  [/(?<![\w$])(?:eval|Function|globalThis|Reflect|Proxy|fetch|XMLHttpRequest|WebSocket|EventSource|WebAssembly)(?![\w$])/, 'forbidden global'],
  [/(?<![\w$])(?:require|module)\s*[.[(]/, 'require/module'],
  [/(?<![\w$])(?:constructor|prototype|__proto__)(?![\w$])/, 'prototype access'],
  [/(?<![\w$.])(?:JSON|Object|Math|console|URL|Buffer|Array|String|Number)\s*(?:\?\.)?\[/, 'computed access on a global'],
  [/[\w$)\]]\s*(?:\?\.)?\[\s*(['"`])(?:(?!\1)[^\n\]])*\1\s*\+/, 'computed access by concatenation'],
  [/[\w$)\]]\s*(?:\?\.)?\[\s*`[^`\n]*\$\{/, 'computed access by template'],
  [/\\u(?:[0-9a-fA-F]{4}|\{)/, 'unicode escape'],
]

// Returns a list of human readable violations for one script file.
export function violations(name, text) {
  const out = []
  const writer = name === WRITER

  // Every `import` statement or call is one of the static forms (or import.meta.url). Only statement
  // positions and `import(`/`import.` count, so the word in a message or a pattern is not flagged.
  for (const m of text.matchAll(/(?<=(?:^|[;}]|\*\/)[ \t]*)import(?![\w$])|(?<![\w$.])import(?=\s*(?:\(|\.|\/\*))/gm)) {
    const rest = text.slice(m.index)
    if (rest.startsWith('import.meta.url') || NODE_DEFAULT.test(rest) || NODE_URL.test(rest) || LOCAL.test(rest)) continue
    out.push(`import form: ${rest.split('\n')[0].slice(0, 60)}`)
  }
  // Every `from '...'` specifier.
  for (const m of text.matchAll(/(?<![\w$.])from\s*(['"])([^'"\n]*)\1/g)) {
    if (/^\s*(?:import|export|\})/.test(text.slice(text.lastIndexOf('\n', m.index) + 1)) && !SPECIFIER_OK.test(m[2])) out.push(`module: ${m[2]}`)
  }

  for (const source of reExportSources(text)) {
    if (!LOCAL_SPECIFIER.test(source)) out.push(`re-export: ${source}`)
  }

  // `fs` appears only in its import line or as fs.<allowed>.
  const allowed = new Set(writer ? [...FS_READ, ...FS_WRITE] : FS_READ)
  for (const m of text.matchAll(/(?<![\w$.:'"\/-])fs(?![\w$'"\/-])/g)) {
    if (/(?<![\w$])import $/.test(text.slice(Math.max(0, m.index - 7), m.index))) continue
    const member = /^fs\.([A-Za-z]+)(?![\w$])/.exec(text.slice(m.index, m.index + 60))?.[1]
    if (!member || !allowed.has(member)) out.push(`fs API: ${text.slice(m.index, m.index + 30).split('\n')[0]}`)
    else if (member === 'openSync' && !/^fs\.openSync\([^,()]+, 'r'\)/.test(text.slice(m.index))) out.push('fs.openSync without the read flag')
  }

  // `process` is only argv and exit.
  for (const m of text.matchAll(/(?<![\w$])process(?![\w$])/g)) {
    if (!/^process\.(?:argv|exit)(?![\w$])/.test(text.slice(m.index, m.index + 20))) out.push(`process API: ${text.slice(m.index, m.index + 30).split('\n')[0]}`)
  }

  for (const [re, label] of PATTERNS) {
    const hit = re.exec(text)
    if (hit) out.push(`${label}: ${hit[0]}`)
  }
  for (const m of text.matchAll(FORBIDDEN_GLOBAL)) out.push(`global not in allowlist: ${m[0]}`)
  return out
}
