// Variant properties: Figma side from get_metadata names, code side from cva variants and string unions,
// plus the figma.enum mappings of Code Connect files. Text only.

export const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

// <symbol name="Size=md, State=Default"> ... -> Map {"Size" => Set {"md"}, "State" => Set {"Default"}}
export function figmaVariants(xml) {
  const props = new Map()
  for (const m of xml.matchAll(/<symbol\b[^>]*?\sname="([^"]*=[^"]*)"/g)) {
    for (const part of m[1].split(',')) {
      const i = part.indexOf('=')
      if (i < 1) continue
      const key = part.slice(0, i).trim()
      if (!props.has(key)) props.set(key, new Set())
      props.get(key).add(part.slice(i + 1).trim())
    }
  }
  return props
}

// The index of the last character of the comment that starts at i, or i when none does.
function skipComment(text, i) {
  if (text.startsWith('//', i)) {
    const nl = text.indexOf('\n', i)
    return nl === -1 ? text.length : nl
  }
  if (!text.startsWith('/*', i)) return i
  const end = text.indexOf('*/', i + 2)
  return end === -1 ? text.length : end + 1
}

// The text between the brace at `open` and its partner.
function block(text, open) {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    const c = text[i]
    const after = skipComment(text, i)
    if (after !== i) i = after
    else if (c === '"' || c === "'" || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++
    } else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return text.slice(open + 1, i)
  }
  return text.slice(open + 1)
}

// Top level "key: value" entries of an object body: [{key, offset, valueAt}].
function entries(body) {
  const out = []
  let depth = 0
  let expectKey = true
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    const after = skipComment(body, i)
    if (after !== i) i = after
    else if (expectKey && depth === 0 && /[\w"']/.test(c)) {
      const m = /^(?:"([^"]*)"|'([^']*)'|([\w$]+))\s*:\s*/.exec(body.slice(i, i + 200))
      expectKey = false
      if (m) {
        out.push({ key: m[1] ?? m[2] ?? m[3], offset: i, valueAt: i + m[0].length })
        i += m[0].length - 1
      } else i--
    } else if (c === '"' || c === "'" || c === '`') {
      for (i++; i < body.length && body[i] !== c; i++) if (body[i] === '\\') i++
    } else if ('{[('.includes(c)) depth++
    else if ('}])'.includes(c)) depth--
    else if (c === ',' && depth === 0) expectKey = true
  }
  return out
}

// Blanks comments and keeps every offset. A quote does not cross a line, so an apostrophe in JSX text is harmless.
export function maskComments(text) {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const end = skipComment(text, i)
    if (end !== i) {
      out += text.slice(i, end + 1).replace(/[^\n]/g, ' ')
      i = end
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1
      for (; j < text.length && text[j] !== c && (c === '`' || text[j] !== '\n'); j++) if (text[j] === '\\') j++
      out += text.slice(i, j + 1)
      i = j
    } else out += c
  }
  return out
}

// The local name of an import -> the module it comes from.
function imports(text) {
  const out = new Map()
  for (const m of text.matchAll(/\bimport\s+(?:type\s+)?([\w$\s{},*]+?)\s+from\s+["']([^"']+)["']/g)) {
    for (const part of m[1].split(/[{},]/)) {
      const name = part.trim().split(/\s+/).pop()
      if (name) out.set(name, m[2])
    }
  }
  return out
}

const stem = (p) => p.split('/').pop().replace(/\.[^.]+$/, '')

// The part of a Code Connect file that is about this component, or null. A call whose first argument carries the
// component's name wins; else a call whose first argument is imported from one of its code files. Other calls
// are blanked, so their mappings are not read; offsets stay.
export function connectPart(file, text, component, codeFiles) {
  const src = maskComments(text)
  const from = imports(src)
  const names = codeFiles.map(stem)
  const calls = [...src.matchAll(/figma\.connect\(\s*([\w$.]+)?/g)].map((m) => ({ at: m.index, id: m[1] ?? null }))
  const named = calls.filter((c) => c.id && norm(c.id) === norm(component))
  const mine = named.length
    ? named
    : calls.filter((c) => {
        // figma.connect("<url>", ...) names no component: the file name decides.
        if (!c.id) return names.includes(stem(file).replace(/\.figma$/, ''))
        const module = from.get(c.id.split('.')[0])
        return module !== undefined && names.includes(stem(module))
      })
  if (!mine.length) return null
  if (mine.length === calls.length) return src
  let out = src
  calls.forEach((c, i) => {
    if (mine.includes(c)) return
    const end = calls[i + 1]?.at ?? src.length
    out = out.slice(0, c.at) + out.slice(c.at, end).replace(/[^\n]/g, ' ') + out.slice(end)
  })
  return out
}

// Map normalized prop -> {values: Set (normalized), offset}.
export function codeVariants(source) {
  const text = maskComments(source)
  const props = new Map()
  const add = (name, values, offset) => {
    const k = norm(name)
    if (!props.has(k)) props.set(k, { values: new Set(), offset })
    for (const v of values) props.get(k).values.add(norm(v))
  }
  for (const m of text.matchAll(/\bvariants\s*:\s*\{/g)) {
    const open = m.index + m[0].length - 1
    const body = block(text, open)
    for (const e of entries(body)) {
      if (body[e.valueAt] !== '{') continue
      add(e.key, entries(block(body, e.valueAt)).map((v) => v.key), open + 1 + e.offset)
    }
  }
  for (const m of text.matchAll(/\b([\w$]+)\??\s*:\s*((?:\|\s*)?(?:"[^"\n]*"|'[^'\n]*')(?:\s*\|\s*(?:"[^"\n]*"|'[^'\n]*'))+)/g)) {
    add(m[1], [...m[2].matchAll(/["']([^"'\n]*)["']/g)].map((v) => v[1]), m.index)
  }
  return props
}

// figma.enum mappings: [{prop (code), figmaProp, map: [[figmaValue, codeValue|null]], offset}]
export function connectEnums(text) {
  const out = []
  for (const m of text.matchAll(/(?:([\w$]+)\s*:\s*)?figma\.enum\(\s*(["'])(.*?)\2\s*,\s*\{/g)) {
    const body = block(text, m.index + m[0].length - 1)
    const map = entries(body).map((e) => [e.key, /^(["'])(.*?)\1/.exec(body.slice(e.valueAt))?.[2] ?? null])
    out.push({ prop: m[1] ?? null, figmaProp: m[3], map, offset: m.index })
  }
  return out
}
