#!/usr/bin/env node
// Records a model-judged finding in .design-review/findings.jsonl after validating it.
//   node scripts/emit.mjs --rule design-critique/grouping --file app/page.tsx --line 24 --evidence "label closer to the next field" --expected "label closer to its own field" --severity warn
// Add --exception <code>:<note> to record a justified exception. Exit 2 on a bad rule id or field.
import { runEmit } from './_lib/emit-cli.mjs'
import { SKILL } from './rules.mjs'

process.exit(runEmit(process.argv.slice(2), { skill: SKILL }))
