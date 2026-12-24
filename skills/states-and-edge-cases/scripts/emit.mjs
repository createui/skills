#!/usr/bin/env node
// Records a model-judged finding in .design-review/findings.jsonl after validating it.
//   node scripts/emit.mjs --rule state/missing-empty --file app/x.tsx --line 12 --evidence "rows.map" --expected "EmptyState" --severity warn
// Add --exception <code>:<note> to record a justified exception. Exit 2 on a bad rule id or field.
import { STATES } from './state-rules.mjs' // loading it registers the state rule ids
import { runEmit } from './_lib/emit-cli.mjs'

process.exit(runEmit(process.argv.slice(2), { skill: 'states-and-edge-cases' }))
