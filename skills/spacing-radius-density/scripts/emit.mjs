#!/usr/bin/env node
// Records a model-judged finding in .design-review/findings.jsonl after validating it.
import { SKILL } from './rules.mjs'
import { runEmit } from './_lib/emit-cli.mjs'

process.exit(runEmit(process.argv.slice(2), { skill: SKILL }))
