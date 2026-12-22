// Minimal JSX opening-tag scanner. Text only; no project code is executed or imported.

export function lineStarts(text) {
  const starts = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1)
  return starts
}

export function position(starts, offset) {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= offset) lo = mid
    else hi = mid - 1
  }
  return { line: lo + 1, col: offset - starts[lo] + 1 }
}

// Offsets of comment bodies (// and /* */) so tags inside comments are ignored.
// JSX text is not distinguished from code: a `//` inside a URL string is not a comment, so only
// treat `//` as a comment when it follows start-of-line or whitespace.
// Block comments are closed with indexOf, and once one is left unclosed no later one is retried:
// a regex that rescans to the end of the file from every `/*` would be quadratic.
function maskComments(text) {
  const chars = text.split('')
  const re = /\/\*|(^|[\s;{}()])\/\//gm
  let unclosed = false
  let m
  while ((m = re.exec(text))) {
    const block = m[0] === '/*'
    const startIdx = m.index + (m[1] ? m[1].length : 0)
    let end
    if (block) {
      const close = unclosed ? -1 : text.indexOf('*/', startIdx + 2)
      if (close === -1) {
        unclosed = true
        re.lastIndex = m.index + 1
        continue
      }
      end = close + 2
    } else {
      const nl = text.indexOf('\n', startIdx)
      end = nl === -1 ? text.length : nl
    }
    for (let i = startIdx; i < end; i++) if (chars[i] !== '\n') chars[i] = ' '
    re.lastIndex = end
  }
  return chars.join('')
}

// String literals and comments; a single quote right after a letter is an apostrophe, not a string.
const LITERAL = /"(?:\\.|[^"\\\n])*"|(?<![A-Za-z])'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\*|(?<![:\w])\/\/[^\n]*/g

// Regex matches of every string literal outside comments. Block comments are closed as in maskComments.
export function* literals(text) {
  const re = new RegExp(LITERAL)
  let unclosed = false
  let m
  while ((m = re.exec(text))) {
    if (m[0] === '/*') {
      const close = unclosed ? -1 : text.indexOf('*/', m.index + 2)
      if (close === -1) unclosed = true
      re.lastIndex = close === -1 ? m.index + 1 : close + 2
    } else if (!m[0].startsWith('//')) yield m
  }
}

// Skips a balanced { ... } starting at i (text[i] === '{'); returns the index after it.
function skipBraces(s, i) {
  let depth = 0
  for (; i < s.length; i++) {
    const c = s[i]
    if (c === '"' || c === "'" || c === '`') {
      const q = c
      i++
      while (i < s.length && s[i] !== q) i += s[i] === '\\' ? 2 : 1
    } else if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return i + 1
    }
  }
  return s.length
}

// Finds opening tags: <Name ...attrs>. Returns [{name, start, attrs:[{name, value|null, literal, offset}]}].
// `value` is set only for plain string literals (name="x"); expression values give literal=false.
export function findTags(rawText) {
  const text = maskComments(rawText)
  const tags = []
  const re = /<([A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*)(?=[\s/>])/g
  let m
  while ((m = re.exec(text))) {
    // Skip TS generics / comparisons like `a<b` : require previous char to be start, whitespace, ( { > ? : && etc.
    const prev = m.index === 0 ? '' : text[m.index - 1]
    if (prev && /[A-Za-z0-9_$)\]]/.test(prev)) continue
    const tag = { name: m[1], start: m.index, attrs: [] }
    let i = m.index + m[0].length
    let closed = false
    while (i < text.length) {
      const c = text[i]
      if (/\s/.test(c)) {
        i++
        continue
      }
      if (c === '>') {
        closed = true
        tag.end = i + 1
        tag.selfClosing = false
        break
      }
      if (c === '/' && text[i + 1] === '>') {
        closed = true
        tag.end = i + 2
        tag.selfClosing = true
        break
      }
      if (c === '{') {
        i = skipBraces(text, i)
        continue
      }
      const nm = /^[A-Za-z_:][\w:.-]*/.exec(text.slice(i, i + 80))
      if (!nm) break
      const attr = { name: nm[0], value: null, literal: false, offset: i }
      i += nm[0].length
      if (text[i] === '=') {
        i++
        const q = text[i]
        if (q === '"' || q === "'") {
          const end = text.indexOf(q, i + 1)
          if (end === -1) break
          attr.value = rawText.slice(i + 1, end)
          attr.valueOffset = i + 1
          attr.literal = true
          i = end + 1
        } else if (q === '{') {
          const end = skipBraces(text, i)
          const inner = rawText.slice(i + 1, end - 1).trim()
          const lit = /^(["'])([^"'\\]*)\1$/.exec(inner)
          if (lit) {
            attr.value = lit[2]
            attr.valueOffset = i + 1 + rawText.slice(i + 1, end - 1).indexOf(lit[2])
            attr.literal = true
          }
          i = end
        } else break
      }
      tag.attrs.push(attr)
    }
    if (closed) tags.push(tag)
  }
  return tags
}

export function attr(tag, name) {
  return tag.attrs.find((a) => a.name === name)
}
