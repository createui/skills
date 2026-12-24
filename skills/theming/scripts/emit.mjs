#!/usr/bin/env node
// Records a model-judged finding in .design-review/findings.jsonl after validating it.
//   node scripts/emit.mjs --rule theme/first-paint --file app/layout.tsx --line 12 --evidence "theme read in useEffect" --expected "init script before paint" --severity warn
// Add --exception <code>:<note> to record a justified exception. Exit 2 on a bad rule id or field.
import { runEmit } from './_lib/emit-cli.mjs'
import { SKILL } from './rules.mjs'

process.exit(runEmit(process.argv.slice(2), { skill: SKILL }))
