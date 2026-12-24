// Pure text scanners for the rules of this skill. No project code is executed or imported.
// Each returns [{ rule, offset, evidence, severity, expected? }].
import { attr, findTags, literals } from './_lib/jsx.mjs'
import { blankComments } from './_lib/token-rules.mjs'

const hit = (rule, offset, severity, evidence, expected) => ({ rule: `performance/${rule}`, offset, severity, evidence, ...(expected ? { expected } : {}) })

// Source of the tag from "<" to ">", for evidence.
const tagText = (text, tag) => text.slice(tag.start, tag.end).replace(/\s+/g, ' ')

// ---- media-dimensions ----

// A class that holds vertical space before the file arrives: an aspect ratio, a height that is not
// content-driven, or a box taken out of the flow.
const RESERVING = /^(aspect-(?!auto$).+|(h|size|min-h)-(?!0$|auto$|fit$|min$|max$).+|absolute|fixed|hidden|sr-only)$/
// "hidden md:block" is shown later, so "hidden" reserves nothing there.
const SHOWN_LATER = /^(block|flex|grid|inline|inline-block|inline-flex|contents|table)$/
// width="100%" or height="auto" gives the browser no size to reserve.
const fixedSize = (a) => Boolean(a) && !(a.literal && /^\s*(auto|[\d.]+%)?\s*$/.test(a.value))

const baseClass = (c) => {
  // Drop variants ("md:", "data-[x=y]:") and the important mark.
  let depth = 0
  let from = 0
  for (let i = 0; i < c.length; i++) {
    if (c[i] === '[') depth++
    else if (c[i] === ']') depth--
    else if (c[i] === ':' && depth === 0) from = i + 1
  }
  return { name: c.slice(from).replace(/^!|!$/g, ''), variant: from > 0 }
}

function reservesSpace(text, tag) {
  if (fixedSize(attr(tag, 'width')) && fixedSize(attr(tag, 'height'))) return true
  const source = text.slice(tag.start, tag.end)
  if (/aspectRatio\s*:/.test(source) || /\bheight\s*:(?!\s*['"]auto)/.test(source)) return true
  const cls = attr(tag, 'className') ?? attr(tag, 'class')
  if (!cls) return false
  // A className built in code cannot be judged: stay silent rather than report a guess.
  const words = []
  if (cls.literal) words.push(...cls.value.split(/\s+/))
  else {
    const found = [...literals(source.slice(cls.offset - tag.start))]
    if (!found.length) return true
    for (const m of found) words.push(...m[0].slice(1, -1).split(/\s+/))
  }
  // Only an unprefixed class counts: "md:h-64" reserves nothing on a phone.
  const classes = words.filter(Boolean).map(baseClass)
  const shownLater = classes.some((c) => c.variant && SHOWN_LATER.test(c.name))
  return classes.some(({ name, variant }) => !variant && RESERVING.test(name) && !(name === 'hidden' && shownLater))
}

function scanMedia(text, tags) {
  const out = []
  for (const tag of tags) {
    if (!['img', 'video', 'iframe'].includes(tag.name)) continue
    // {...props} may carry the size.
    if (/\{\s*\.\.\./.test(text.slice(tag.start, tag.end))) continue
    if (reservesSpace(text, tag)) continue
    out.push(hit('media-dimensions', tag.start, 'error', tagText(text, tag), `width and height on <${tag.name}>, or an aspect-* class`))
  }
  return out
}

// ---- fonts ----

function scanFontTags(text, tags) {
  const out = []
  for (const tag of tags) {
    if (tag.name !== 'link') continue
    const rel = attr(tag, 'rel')?.value
    const href = attr(tag, 'href')?.value
    if (rel === 'preload' && attr(tag, 'as')?.value === 'font' && !attr(tag, 'crossOrigin') && !attr(tag, 'crossorigin')) {
      out.push(hit('font-preload', tag.start, 'error', tagText(text, tag), 'crossOrigin="anonymous" on a font preload, or the file is fetched twice'))
    }
    if (rel === 'stylesheet' && href && /\/\/fonts\.googleapis\.com\/css/.test(href) && !/[?&]display=/.test(href)) {
      out.push(hit('font-display', tag.start, 'warn', tagText(text, tag), 'display=swap or display=optional in the font URL'))
    }
  }
  return out
}

export function scanCss(source) {
  const text = blankComments(source)
  const out = []
  for (const m of text.matchAll(/@font-face\s*\{([^{}]*)\}/g)) {
    if (!/(^|[;\s])font-display\s*:/.test(m[1])) out.push(hit('font-display', m.index, 'warn', m[0].replace(/\s+/g, ' '), 'font-display: swap or optional inside @font-face'))
  }
  for (const m of text.matchAll(/@import\s+(?:url\()?\s*["']?((?:https?:)?\/\/fonts\.googleapis\.com\/css[^"')\s]*)/g)) {
    if (!/[?&]display=/.test(m[1])) out.push(hit('font-display', m.index, 'warn', m[0], 'display=swap or display=optional in the font URL'))
  }
  out.push(...scanCssMotion(text))
  return out.sort((a, b) => a.offset - b.offset)
}

// ---- layout-animation ----

const LAYOUT_PROP = '(?:grid-template-(?:rows|columns)|(?:width|height|top|right|bottom|left|margin|padding|inset)(?:-(?:top|right|bottom|left|inline|block|start|end))*)'
const LAYOUT_WORD = new RegExp(`(?<![\\w-])(?:(?:min|max)-)?${LAYOUT_PROP}(?![\\w-])`)
const TO_TRANSFORM = 'animate transform or opacity instead (translate for position, scale for size)'

function scanCssMotion(text) {
  const out = []
  for (const m of text.matchAll(/(?<![\w-])transition(?:-property)?\s*:\s*([^;{}]+)/g)) {
    // Only the property list matters: drop timing functions.
    const value = m[1].replace(/[\w-]+\([^()]*\)/g, '')
    if (LAYOUT_WORD.test(value)) out.push(hit('layout-animation', m.index, 'warn', m[0].trim(), TO_TRANSFORM))
    else if (/(^|[\s,])all(?![\w-])/.test(value)) out.push(hit('layout-animation', m.index, 'info', m[0].trim(), 'name the properties; "all" also animates layout changes'))
  }
  const frames = /@keyframes\s+([\w-]+)\s*\{/g
  let k
  while ((k = frames.exec(text))) {
    let depth = 1
    let i = k.index + k[0].length
    for (; i < text.length && depth; i++) {
      if (text[i] === '{') depth++
      else if (text[i] === '}') depth--
    }
    const body = text.slice(k.index + k[0].length, i - 1)
    const prop = new RegExp(`(?:^|[;{\\s])((?:(?:min|max)-)?${LAYOUT_PROP})\\s*:`).exec(body)
    if (prop) out.push(hit('layout-animation', k.index, 'warn', `@keyframes ${k[1]} changes ${prop[1]}`, TO_TRANSFORM))
    frames.lastIndex = i
  }
  return out
}

const TW_LAYOUT = /^(?:grid-template-(?:rows|columns)|(?:min-|max-)?(?:width|height|top|right|bottom|left|margin|padding|inset)(?:-[a-z]+)*)$/

function scanTailwindMotion(text) {
  const out = []
  for (const lit of literals(text)) {
    for (const w of lit[0].slice(1, -1).matchAll(/[^\s"'`]+/g)) {
      const { name } = baseClass(w[0])
      const offset = lit.index + 1 + w.index
      const list = /^transition-\[([^\]]+)\]$/.exec(name)
      if (list && list[1].split(',').some((p) => TW_LAYOUT.test(p.trim()))) out.push(hit('layout-animation', offset, 'warn', w[0], TO_TRANSFORM))
      else if (name === 'transition-all') out.push(hit('layout-animation', offset, 'info', w[0], 'transition-[transform,opacity] or the properties that change'))
    }
  }
  return out
}

// motion / framer-motion: animate={{ width: ... }} and friends.
function scanMotionProps(text, tags) {
  const out = []
  for (const tag of tags) {
    if (!/^(motion|m)\./.test(tag.name)) continue
    for (const a of tag.attrs) {
      if (!['animate', 'initial', 'exit', 'whileHover', 'whileTap', 'whileInView', 'whileFocus'].includes(a.name)) continue
      const end = tag.attrs[tag.attrs.indexOf(a) + 1]?.offset ?? tag.end
      const prop = /[{,]\s*(width|height|(?:min|max)(?:Width|Height)|top|right|bottom|left|margin\w*|padding\w*|gridTemplate(?:Rows|Columns))\s*:/.exec(text.slice(a.offset, end))
      if (prop) {
        out.push(hit('layout-animation', a.offset, 'warn', `<${tag.name} ${a.name}> animates ${prop[1]}`, TO_TRANSFORM))
        break
      }
    }
  }
  return out
}

// ---- icon-import ----

const ICON_PKG = /^(lucide-react|@remixicon\/react|@create-ui\/assets\/icons|react-icons\/[\w-]+|@heroicons\/react(\/.+)?|@tabler\/icons-react|@phosphor-icons\/react|@radix-ui\/react-icons)$/

function scanIcons(text, adapter) {
  const code = blankComments(text)
  const from = adapter === 'createui' ? '@create-ui/assets/icons' : 'the same package'
  const out = []
  for (const m of code.matchAll(/^[ \t]*(import|export)\s+(type\s+)?([^'";]*?)\s*from\s*["']([^"']+)["']/gm)) {
    const [whole, kind, typeOnly, clause, pkg] = m
    if (typeOnly || !ICON_PKG.test(pkg)) continue
    const offset = m.index + whole.indexOf(kind)
    const evidence = whole.trim().replace(/\s+/g, ' ')
    const ns = /\*\s*as\s+([A-Za-z_$][\w$]*)/.exec(clause)
    if (ns) {
      const dynamic = new RegExp(`(?<![\\w$.])${ns[1].replace(/\$/g, '\\$')}\\s*\\[`).test(code)
      out.push(hit('icon-import', offset, dynamic ? 'error' : 'warn', evidence, `named imports from ${from}${dynamic ? '; a lookup by name keeps every icon in the bundle' : ''}`))
    } else if (kind === 'export' && clause.trim() === '*') out.push(hit('icon-import', offset, 'warn', evidence, 're-export only the icons in use'))
    else if (/\{[^}]*(?<![\w$])icons(?![\w$])[^}]*\}/.test(clause) && pkg === 'lucide-react') out.push(hit('icon-import', offset, 'error', evidence, 'named icon imports; the "icons" object holds every icon'))
  }
  return out
}

// ---- client-boundary ----

const SERVER_SAFE = /^(react|next\/(link|image)|clsx|tailwind-merge|class-variance-authority|@\/.*|~\/.*|\.\.?\/.*|@create-ui\/assets\/.*|lucide-react|@remixicon\/react)$/
const BROWSER_APIS = ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'matchMedia', 'createContext', 'IntersectionObserver', 'ResizeObserver']
const HOOK_OR_HANDLER = /(?<![\w$.])use(?:[A-Z]\w*)?\s*[(<]|[\s{]on[A-Z]\w*\s*[=:]|\{\s*\.\.\.|\bclass\s+\w+\s+extends\b|\bReact\.use\w*|\b(ref|action)=\{/
const CLIENT_SIGNAL = new RegExp(`${HOOK_OR_HANDLER.source}|(?<![\\w$.])(${BROWSER_APIS.join('|')})(?![\\w$])`)
// A function cannot cross from a Server to a Client Component, so removing the directive would break the
// build: an arrow or a function as a prop value, child or object field, or a method in an object.
const PARAMS = String.raw`(?:(?:async\s+)?(?:function\b|(?:<[^>()]*>\s*)?\((?:[^()]|\([^()]*\))*\)\s*(?::[^=;{}]+)?=>|[\w$]+\s*=>))`
const FUNCTION_VALUE = new RegExp(String.raw`(?:[=>]\s*\{|[\w$\]"']\s*:)\s*${PARAMS}|[{,]\s*(?:async\s+)?(?!(?:if|for|while|switch|catch|function)\b)[\w$]+\s*\([^()]*\)\s*\{`)

// A component (capitalized or dotted tag) given a name, call, object or array may be given a function:
// format={formatDate}, columns={getColumns('en')}. That cannot be told apart from data, so stay silent.
function passesValue(text) {
  return findTags(text).some((tag) => /^[A-Z]|\./.test(tag.name) && tag.attrs.some((a) => {
    const value = /^[^=]*=\s*\{\s*([\s\S]*)/.exec(text.slice(a.offset, tag.end))?.[1]
    if (!value || a.literal) return false
    return /^[\[{]/.test(value) || /^(?!(?:true|false|null|undefined)\b)[A-Za-z_$]/.test(value)
  }))
}

// Next.js requires these to be Client Components.
const MUST_BE_CLIENT = /(^|\/)(error|global-error)\.[jt]sx?$/

// Reports only the clear case: a "use client" file with no hook, handler, browser API, spread, function
// or named value passed to a component, or third-party import that could need the browser.
function scanClient(text, file) {
  if (MUST_BE_CLIENT.test(file)) return []
  const code = blankComments(text)
  const directive = /^\s*(["'])use client\1/.exec(code)
  if (!directive) return []
  const rest = code.slice(directive[0].length)
  if (CLIENT_SIGNAL.test(rest) || FUNCTION_VALUE.test(rest) || passesValue(code)) return []
  // Re-exporting is how a library component gets its client boundary.
  if (/^\s*export\s+(\*|\{[^}]*\}\s*from)/m.test(rest)) return []
  for (const m of rest.matchAll(/(?:from\s*|import\s*\(?\s*)["']([^"']+)["']/g)) if (!SERVER_SAFE.test(m[1])) return []
  return [hit('client-boundary', directive[0].search(/["']/), 'warn', '"use client" with no hook, event handler or browser API', 'remove the directive, or move the interactive part into a smaller client file')]
}

export function scanSource(source, { file, adapter, next }) {
  const jsx = /\.([jt]sx|js)$/.test(file)
  const tags = jsx ? findTags(source) : []
  const out = [...scanMedia(source, tags), ...scanFontTags(source, tags), ...scanMotionProps(source, tags), ...scanTailwindMotion(source), ...scanIcons(source, adapter)]
  if (next) out.push(...scanClient(source, file))
  return out.sort((a, b) => a.offset - b.offset)
}
