# AGENTS.md

Guidance for AI coding agents working in the MediSynth repository.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for Kuruin/MediSynth, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Backend work

Before touching the API, a migration, the worker or the web app's data layer, read `docs/agents/backend-conventions.md`.

## References

Before choosing an agent skill, component library, font, icon set or other outside resource, check these sources:

1. **The Deft MCP:** a directory of UI agent skills grouped by topic, with tools to list topics, browse a topic, search and fetch a skill.
2. **The UI Skills MCP** (`ui-skills`, https://www.ui-skills.com/mcp): a large catalog of UI and frontend skills. Start with `ibelick/ui-skills-root`, which routes a request to the smallest useful set.
3. **Project skills** in `.claude/skills/`: an interim set; its README lists them.
4. **The maintainer's curated design bookmarks:** available only on the maintainer's machine. Ask before assuming a resource from them.

Rules:

- Recommend only skills and resources that one of these sources actually returned.
- Filter every choice for a calm, accessible health app: WCAG 2.2 AA, readable Devanagari, mobile-first, no decorative effects on health data.
- When the team adopts a resource, record it in `docs/references.md` so every teammate can see it.
- Never add a skill named `prototype` to `.claude/skills/`. It clashes with the `mattpocock-skills` plugin's `prototype`, which the wayfinder map uses.

### UI Stacks

Before writing UI, search UI Stacks: the `uistacks` MCP server's `search_components` tool, or https://uistacks.dev/llms.txt. Install what fits with the shadcn command (`npx shadcn add @uistacks/<name>`, run in `apps/main`; the `@uistacks` registry is in `apps/main/components.json`), and keep the UI Stacks CSS variables. The `uistacks` skill in `.claude/skills/` has the details.
