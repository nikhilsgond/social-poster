# Codex project instructions

Start every code task by reading `CODEBASE-GRAPH.md`. It is the compact architectural map of this repository and should be used before opening implementation files.

After adding, deleting, moving, or changing imports between source modules, run:

```powershell
npm run graph:update
```

Include the resulting `CODEBASE-GRAPH.md` and `docs/codebase-graph.json` changes with the code change. For changes that do not affect the module graph, run `npm run graph:check`; regenerate if it reports stale output.

Do not manually edit the generated graph files. Update `scripts/generate-codebase-graph.mjs` if the graph format needs to change.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

The skill lives in `.claude/skills/graphify/SKILL.md` (turns any input into a knowledge graph). When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

## UI rules

Use `web/src/components/ui` first. Never recreate a component that exists. Shared app wrappers live in `web/src/components/app`. Tokens (colors, type, spacing, radius, shadow, z-index, motion) live in `web/src/styles/tokens.css`; no hex colors, no `z-[n]`, no native `<select>` or date inputs. Full rules: `CONTRIBUTING-UI.md`.
