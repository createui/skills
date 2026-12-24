// Rule ids and the type scale of this skill. The ids are registered at run time on top of the shared registry.
// Scale source: references/createui-tokens.json (font_size).
import fs from 'node:fs'
import { RULES } from './_lib/finding.mjs'

export const SKILL = 'typography'

export const TYPOGRAPHY_RULES = ['typography/raw-size', 'typography/unknown-token', 'typography/heading-order', 'typography/tabular-nums', 'typography/truncation', 'typography/punctuation']
for (const id of TYPOGRAPHY_RULES) RULES[id] ??= { skill: SKILL, refs: { createui: id === 'typography/heading-order' ? 'wcag:1.3.1' : 'none', generic: id === 'typography/heading-order' ? 'wcag:1.3.1' : 'none', none: 'none' } }

const tokens = JSON.parse(fs.readFileSync(new URL('../references/createui-tokens.json', import.meta.url), 'utf8'))
export const TYPE_TOKENS = new Set(Object.keys(tokens.font_size))
