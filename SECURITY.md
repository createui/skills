# Security

Report a security issue by email to support@createui.co, not in a public issue.

The check scripts are built around these promises, and tests in `tools/` and `skills/*/evals/` check them:

- No network: no `fetch`, `http`, `https`, `net`, `dgram`, `dns`; tests also run each script with a `fetch` trap.
- No subprocess, worker or dynamic import. No project file is imported or executed; `tailwind.config.*` and similar are read as text.
- Writes only under `<root>/.design-review/`. Project files are never modified.
- The policy test is an allowlist: scripts may import only `node:fs`, `node:path`, `node:url` and local `.mjs` files, and may name only the listed `fs` calls, `process.argv`, `process.exit` and a short set of globals. It reads source text, so it stops accidental and casual additions; it is not a sandbox against deliberately obfuscated code.
- `--files` paths must resolve, symbolic links included, inside the project root.
- Zero dependencies, so no install step and no supply chain surface.
