#!/usr/bin/env node
// Records a model-judged finding in .design-review/findings.jsonl after validating it.
//   node scripts/emit.mjs --rule token/raw-color --file app/x.tsx --line 12 --evidence "style color from a prop" --expected "bg-primary-base" --severity warn
// Add --exception <code>:<note> to record a justified exception. Exit 2 on a bad rule id or field.
import { runEmit } from './_lib/emit-cli.mjs'

process.exit(runEmit(process.argv.slice(2), { skill: 'token-discipline' }))
