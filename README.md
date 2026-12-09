# Social Poster

Social media content planner and automatic publisher.

## Stack

- React + TypeScript + Vite
- Tailwind CSS v4 + shadcn/ui (Radix) + lucide-react
- Supabase PostgreSQL (media is stored on Cloudinary, not Supabase Storage)
- Node.js + TypeScript publisher; an external cron job calls `POST /posts/due`

## Current state

Posts are stored in Supabase and published by the Node backend to Facebook,
Instagram, Threads and YouTube (Threads also supports polls, carousels and
scheduled replies). LinkedIn and X are not integrated yet. The original
planner UI is preserved in `reference/Social Planner.html`.

Never put platform secrets or the Supabase service-role key in the frontend.

## UI rules

Use `web/src/components/ui` first. Never recreate a component that exists.
Tokens, layering, overlay, form, motion and accessibility rules are in
[CONTRIBUTING-UI.md](CONTRIBUTING-UI.md). The audit behind them is in
[docs/ui-audit.md](docs/ui-audit.md).

## Documentation

- [PROJECT-DOCS.md](PROJECT-DOCS.md): backend architecture, HTTP routes, workers, metrics sync
- [CODEBASE-GRAPH.md](CODEBASE-GRAPH.md) and `docs/codebase-graph.json`: generated import map (`npm run graph:update`)
- [web/README.md](web/README.md): Supabase setup; [web/MIGRATION.md](web/MIGRATION.md): Phase 1 history
- [AGENTS.md](AGENTS.md): instructions for coding agents (`CLAUDE.md` imports it)
- `db/`: SQL migrations, run in the Supabase SQL Editor
