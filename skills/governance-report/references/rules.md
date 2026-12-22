# Report rules

- Source files: `.design-review/runs.jsonl` and `findings.jsonl`, contract `finding.v1.json`.
- Current state: the last run header of each skill. A finding belongs to it when the `run` id matches.
- A rule is `passed` only when a run that was not skipped lists it in `rules_checked`.
- A `--files` run checks only those files, and the report shows that run. Run the check on the whole project before reporting on the project.
- Do not report "passed" for rules in the `not checked` state.
