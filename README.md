# Create UI Skills

Skills for AI coding agents that build React UI, with Create UI or your own component library. The check skills record machine-readable findings, and the governance report adds them up. All five are at v0.1.0 and will improve release by release.

License: MIT, see [LICENSE](LICENSE).

## Skills in this release

An agent picks a skill from its description. That is a match, not a guarantee: see [What we measured](#what-we-measured).

### accessibility-check

Checks keyboard and screen reader support, with WCAG 2.2 AA as the reference. A script checks what it can detect and the agent judges the rest.

Triggers when the agent writes, edits or reviews React/JSX UI that people click, type into or read: icon buttons, links, inputs, forms, labels, images, alt text, clickable cards or divs, `tabindex` and focus outlines.

### color-family

Helps choose colors in a Create UI project (`components.json` with the `@createui` registry, or `@create-ui/*` packages). A script checks token names and contrast.

Triggers when the agent chooses or changes colors: text, background, surface, border, muted text, status colors (success, warning, error), badges, alerts, dark mode, contrast, readability and unknown token names such as `text-muted-foreground`.

### component-usage

Picks the library component over hand-rolled markup, imports only installed components and uses only documented prop values. For Create UI projects and React projects with their own component library. A script checks for these mistakes.

Triggers before the agent writes or edits React/JSX UI that needs a button, input, select, textarea, table, tabs, switch, toggle, dialog, modal, progress bar, badge, alert or divider.

### governance-report

Builds a design review report from the findings recorded in `.design-review/`: what failed, what passed, what has an exception and what nobody checked. It checks no source file.

Triggers when you ask for a status, audit, summary or report on design, accessibility, token, color or component checks, and after the agent runs the check skills on React/JSX UI.

### token-discipline

Keeps styling on theme tokens instead of raw values. For Create UI projects and React projects with their own theme tokens. A script finds raw values.

Triggers before the agent writes or edits styled React/JSX UI (a card, page, form, dashboard, dialog, table or banner), and when it restyles or fixes hardcoded values: color, hex, spacing, padding, margin, gap, radius, font size, Tailwind classes, style objects and deprecated token aliases.

## Layout

```
skills/<name>/SKILL.md          <= 300 lines; frontmatter name, description, version
skills/<name>/references/       rule detail; adapters/ and data are copies (tools/sync.mjs)
skills/<name>/scripts/          <check>.mjs, emit.mjs; _lib/ is a copy
skills/<name>/evals/            evals.json, fixtures/<case>/{project files, expected.jsonl, expected-run.json}
adapters/{createui,generic}.md  single source
shared/lib, shared/schema, shared/data   single source
tools/                          sync.mjs, gen-data.mjs, gen-tokens.mjs, policy.test.mjs, fetch-trap.mjs
```

## Install

Copy a folder from `skills/` to `.claude/skills/<name>/` in your project. You can leave out its `evals/` folder, which the skill does not need to run. The checks skip `.claude/` folders and a skill's `evals/` folder unless `--files` names them or a path inside them. Apart from `evals/`, the folder is self-contained, and its `SKILL.md` runs scripts from that path. Node 20 or newer.

## What we measured

One eval run on 21 December 2026: 25 scenarios in small sandbox projects. It compared the Create UI MCP server alone (CLI 0.9.1) with the MCP server plus one skill. The score is the number of findings left per scenario (lower is better).

**The only clear gain was `token-discipline` with Sonnet.** Over 3 repeats it left 12.78 findings without the skill and 11.28 with it. The gain was 1.50 ± 0.17, or 1.17 when the skill's `design-allow` exceptions are counted.

- Counting only the lines the model wrote, that gain is uncertain once exceptions are counted (0.28).
- `token-discipline` with Haiku showed no gain: the skill never triggered (0 of 18 runs).
- `governance-report`: a small gain in missing facts, after correcting scorer errors by hand (Sonnet 0.33 to 0.00, Haiku 0.33 to 0.11). The remaining difference was one fact: component and token checks never ran. An agent without the skill has no way to know those checks exist, so this favors the skill.
- `accessibility-check`, `color-family` and `component-usage`: no proven gain. Some results were worse with the skill (`color-family` with Sonnet, `component-usage` with Haiku).

Skill descriptions and script paths changed after that run. A smaller check of triggering only (one run per scenario, Haiku) showed no clear improvement: the scenario's skill triggered in 6 of 25 runs (25 of 75 before), and `token-discipline` in 1 of 6 (0 of 18 before).

Limits: the scorer is the same script the skills run, so the results favor the skills. Repeats were few and the projects small.

## Commands

- `node --test` runs every `*.test.mjs` (Node 24 does not accept directory arguments to `--test`).
- `node tools/refresh.mjs --product <product repo> --ref <release tag>` updates the bundled Create UI data to a release (both data files, copies, fixture check, tests). Changed fixtures are listed; add `--write-expected` after reviewing them.
- `npm view @create-ui/cli time --json | node tools/check-stale.mjs` warns when a CLI release is newer than the data (CI runs it).
- `node tools/sync.mjs` copies shared sources into each skill; `--check` reports drift only.
- `node tools/update-expected.mjs <skill> [fixture...] [--write]` regenerates `expected.jsonl` and `expected-run.json` of eval fixtures from the real check script (dry run without `--write`; read the git diff afterwards).
- `node tools/gen-data.mjs --from <__reference__.json> --ref <ref>` regenerates `shared/data/createui-components.json` from the product repo's reference data (read only).

Scripts are dependency-free Node ESM. They never use the network or a subprocess and write only under `.design-review/`.
