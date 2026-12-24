// Text-only checks on interface copy. Returns hits: { rule, severity, offset, evidence, expected? }.
import { findTags, literals } from './_lib/jsx.mjs'

const VISIBLE_ATTRS = ['title', 'placeholder', 'label', 'alt', 'aria-label', 'description']
const CODE_TAGS = /^(code|pre|kbd|samp|script|style|CodeBlock|CodeSnippet)$/
const BUTTON_TAGS = /^(button|Button|IconButton|LoadingButton|EmptyStateAction|ToastAction)$/
const LINK_TAGS = /^(a|Link|NextLink|TextLink)$/
const VAGUE_BUTTON = /^(ok|okay|submit|yes|no|go|confirm|proceed)$/i
const BAD_LINK = /^(click here|here|link|this link|this)$/i
const WEAK_LINK = /^(read more|learn more|more|details)$/i
const EMPTY_TITLE = /^(no data|nothing here|empty|nothing to show|no content)$/i
const GENERIC_ERROR = /^(?:(?:oops|sorry)[,!. ]*)?(?:(?:an? )?(?:unknown |unexpected )?error(?: (?:has )?occurred)?|something went wrong|(?:request|operation|action|upload|save|login|payment) failed|failed|error|invalid(?: (?:input|value|data|field))?)[.!]*$/i
const FAILURE = /\b(invalid|failed|fail|fails|error|wrong|unable|could ?n(?:o|['’])t|cannot|can['’]t|not allowed|denied|went wrong)\b/i
// Words that tell the reader what to do or what the input must be.
const NEXT_STEP = /\b(try|check|enter|use|choose|select|pick|add|remove|delete|contact|reload|refresh|retry|sign in|log in|update|upload|make sure|verify|wait|go to|open|change|reset|request|ask|must|needs?|should|at least|at most|no more than|up to|fewer than|(?:more|longer|larger|shorter|smaller) than|or less|required|please)\b/i
// The verb that names what failed ("failed to upload", "delete failed") is not a next step.
const FAILED_ACTION = /\b(?:failed|unable|could ?n(?:o|['’])t|cannot|can['’]t)(?: to)? \w+|\b\w+ (?:failed|fails)\b/gi
const CONFIRM = /^are you sure(?: you want to (?:continue|proceed|do this))?\s*\??$/i
const CAPS_WORDS = /^(save|cancel|delete|submit|continue|search|add|edit|close|send|next|back|warning|error|new|done|remove|create|login|sign|upgrade|download|share)$/i
const FILLER = /\b(oops|whoops|uh[- ]oh|successfully|please note that|in order to)\b/i
const COPY_CALL = /(?:\btoast(?:\.\w+)?|\bset[A-Z]?\w*Error|\bwindow\.confirm|\bconfirm|\balert)\s*\(\s*$/
const ERROR_CALL = /(?:\btoast\.(?:error|danger)|\bset[A-Z]?\w*Error)\s*\(\s*$/
const TOAST_KEY = /\b(?:title|description|message)\s*:\s*$/

const clean = (s) => s.replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

// Blanks {/* */} comments and keeps offsets, so a closing tag inside one closes nothing.
function maskJsxComments(text) {
  let out = ''
  let at = 0
  for (let open = text.indexOf('{/*'); open !== -1; open = text.indexOf('{/*', at)) {
    const close = text.indexOf('*/', open + 3)
    if (close === -1) break
    out += text.slice(at, open + 1) + text.slice(open + 1, close + 2).replace(/[^\n]/g, ' ')
    at = close + 2
  }
  return out + text.slice(at)
}

// Elements with their ancestors, direct text chunks and, when closed, the offset where the content ends.
function outline(text) {
  const events = findTags(text).map((t) => ({ at: t.start, tag: t }))
  for (const m of maskJsxComments(text).matchAll(/<\/([A-Za-z][\w.]*)\s*>/g)) events.push({ at: m.index, close: m[1], end: m.index + m[0].length })
  events.sort((a, b) => a.at - b.at)
  const stack = []
  const tags = []
  const chunks = []
  const addChunk = (from) => {
    const owner = stack.at(-1)
    if (!owner) return
    const stop = /[<{}]/g
    stop.lastIndex = from
    const end = stop.exec(text)?.index ?? text.length
    if (text.slice(from, end).trim()) chunks.push({ from, text: text.slice(from, end), owner })
  }
  for (const e of events) {
    if (e.tag) {
      const tag = { ...e.tag, ancestors: stack.slice() }
      tags.push(tag)
      if (tag.selfClosing) addChunk(tag.end)
      else {
        stack.push(tag)
        addChunk(tag.end)
      }
    } else {
      const i = stack.map((t) => t.name).lastIndexOf(e.close)
      if (i === -1) continue
      stack[i].contentEnd = e.at
      stack.length = i
      addChunk(e.end)
    }
  }
  return { tags, chunks }
}

// Full literal text of an element, or null when part of it is built at run time.
function wholeText(text, tag) {
  if (tag.selfClosing || tag.contentEnd === undefined) return null
  let inner = ''
  let at = tag.end
  for (const t of findTags(text.slice(tag.end, tag.contentEnd))) {
    inner += `${text.slice(at, tag.end + t.start)} `
    at = tag.end + t.end
  }
  inner += text.slice(at, tag.contentEnd)
  // A template literal without ${} is fixed text.
  inner = inner.replace(/\{\s*`([^`$\\{}]*)`\s*\}/g, '$1').replace(/<\/[A-Za-z][\w.]*\s*>/g, ' ').replace(/\{\/\*[\s\S]*?\*\/\}|\{\s*(["'])\s*\1\s*\}/g, ' ')
  return inner.includes('{') ? null : clean(inner)
}

const literalAttr = (tag, name) => tag.attrs.find((a) => a.name === name && a.literal)?.value

function isErrorContainer(tag) {
  if (/(?:^|[a-z])(FieldError|ErrorMessage)$|^(FieldError|FormMessage)$/.test(tag.name)) return true
  if (literalAttr(tag, 'role') === 'alert') return true
  return /^(InlineAlert|AlertBanner|Toast|Alert)$/.test(tag.name) && /^(danger|error|destructive)$/.test(literalAttr(tag, 'variant') ?? '')
}

function judgeError(value, offset, hits) {
  const v = clean(value)
  if (!v) return
  if (GENERIC_ERROR.test(v) || (FAILURE.test(v) && !NEXT_STEP.test(v.replace(FAILED_ACTION, ' ')))) hits.push({ rule: 'writing/error-next-step', severity: 'warn', offset, evidence: v, expected: 'what happened and what to do next' })
}

// Checks that apply to any visible string.
function judgeCopy(value, offset, hits, inControl = false) {
  const v = clean(value)
  if (!v) return
  const hit = (rule, severity, expected) => hits.push({ rule, severity, offset, evidence: v, expected })
  // A link or button that says it is judged once, by its whole label.
  if (!inControl && /\bclick here\b/i.test(v)) hit('writing/link-text', 'warn', 'name the destination or the action')
  if (/[\p{L}\p{N}]!+(?=$|[\s"'”’)])/u.test(v)) hit('writing/exclamation', 'warn', 'a period, or no mark')
  const words = v.match(/\p{L}[\p{L}'’]*/gu) ?? []
  const shouting = words.length > 0 && words.every((w) => w === w.toUpperCase() && w !== w.toLowerCase())
  if (shouting && ((words.length > 1 && words.some((w) => w.length >= 4)) || (words.length === 1 && CAPS_WORDS.test(words[0])))) hit('writing/all-caps', 'warn', 'write it in sentence case and set uppercase with CSS if the design needs it')
  if (FILLER.test(v)) hit('writing/filler', 'info', 'say only what happened')
  if (CONFIRM.test(v)) hit('writing/vague-confirm', 'warn', 'name the action and the object, for example "Delete this project?"')
  if (EMPTY_TITLE.test(v)) hit('writing/empty-state', 'warn', 'name what is missing and how to add it')
}

function judgeElements(text, tags, hits) {
  for (const t of tags) {
    const isButton = BUTTON_TAGS.test(t.name)
    const isLink = LINK_TAGS.test(t.name)
    if (t.name === 'input' && /^(submit|button)$/.test(literalAttr(t, 'type') ?? '') && VAGUE_BUTTON.test(literalAttr(t, 'value') ?? '')) hits.push({ rule: 'writing/vague-button', severity: 'warn', offset: t.start, evidence: literalAttr(t, 'value'), expected: 'a verb and an object, for example "Save changes"' })
    if (isButton || isLink) {
      const label = wholeText(text, t)
      const offset = t.start
      if (label && isButton && VAGUE_BUTTON.test(label.replace(/[.!]+$/, ''))) hits.push({ rule: 'writing/vague-button', severity: 'warn', offset, evidence: label, expected: 'a verb and an object, for example "Save changes"' })
      // An aria-label gives the link its accessible name, so short visible text is left to the model.
      if (label && !literalAttr(t, 'aria-label')) {
        const bare = label.replace(/[\s.!→>»]+$/u, '')
        if (BAD_LINK.test(bare)) hits.push({ rule: 'writing/link-text', severity: 'error', offset, evidence: label, expected: 'name the destination or the action' })
        else if (isLink && WEAK_LINK.test(bare)) hits.push({ rule: 'writing/link-text', severity: 'warn', offset, evidence: label, expected: 'name the destination, for example "Read the pricing terms"' })
      }
    }
    if (isErrorContainer(t) && !t.ancestors.some(isErrorContainer)) {
      const own = wholeText(text, t)
      const attrs = ['title', 'description'].map((n) => literalAttr(t, n)).filter(Boolean)
      const value = [own, ...attrs].filter(Boolean).join(' ')
      if (value) judgeError(value, t.start, hits)
    }
    if (t.name === 'EmptyState' && !t.selfClosing && t.contentEnd !== undefined) {
      const body = text.slice(t.end, t.contentEnd)
      if (!/<EmptyState(?:Description|Actions)\b|\{/.test(body)) hits.push({ rule: 'writing/empty-state', severity: 'warn', offset: t.start, evidence: '<EmptyState> has a title only', expected: 'a description or an action that says what to do next' })
    }
  }
}

// Strings passed to toast, confirm, alert and error setters.
function judgeCalls(text, hits) {
  for (const lit of literals(text)) {
    if (lit[0].includes('${')) continue
    const before = text.slice(Math.max(0, lit.index - 200), lit.index)
    const toastAt = before.lastIndexOf('toast')
    const keyed = TOAST_KEY.test(before) && toastAt !== -1 && !before.slice(toastAt).includes(')')
    if (!COPY_CALL.test(before) && !keyed) continue
    const value = lit[0].slice(1, -1)
    const offset = lit.index + 1
    judgeCopy(value, offset, hits)
    const call = keyed ? before.slice(toastAt) : ''
    const errorToast = keyed && (/^toast\.(?:error|danger)\b/.test(call) || /variant\s*:\s*["'](?:danger|error|destructive)["']/.test(call))
    // A toast title and its description are judged one by one only when the first says nothing at all.
    if (ERROR_CALL.test(before)) judgeError(value, offset, hits)
    else if (errorToast && GENERIC_ERROR.test(clean(value))) judgeError(value, offset, hits)
  }
}

export function scanWriting(text, { markup }) {
  const hits = []
  judgeCalls(text, hits)
  if (!markup) return hits
  const { tags, chunks } = outline(text)
  for (const c of chunks) if (![c.owner, ...c.owner.ancestors].some((t) => CODE_TAGS.test(t.name))) judgeCopy(c.text, c.from + c.text.search(/\S/), hits, [c.owner, ...c.owner.ancestors].some((t) => BUTTON_TAGS.test(t.name) || LINK_TAGS.test(t.name)))
  for (const t of tags) for (const a of t.attrs) if (a.literal && VISIBLE_ATTRS.includes(a.name)) judgeCopy(a.value, a.valueOffset, hits)
  judgeElements(text, tags, hits)
  // One finding per rule and position.
  return [...new Map(hits.map((h) => [`${h.rule}:${h.offset}`, h])).values()]
}
