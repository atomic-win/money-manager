# Repository guidance

## Scope and orientation

- Read this file, the root [README.md](README.md), and [PLAN.md](PLAN.md) before changing the repository.
- For an app change, also read that app's `AGENTS.md`, `README.md`, and `PLAN.md`. App guidance supplements this file within its directory.
- Read the relevant app workflow in the root `.agents/skills/` directory before working in that area. The app guides link to each skill's `SKILL.md`.
- `apps/web` is the React/Vite npm workspace; `apps/backend` is a separate Go module. Root scripts coordinate them; Firebase configuration and emulator data are shared at the root.

## Working conventions

- Make focused changes using existing patterns. Preserve unrelated work and avoid speculative features, dependencies, and refactors.
- Ask about unresolved product behavior before implementing it. Keep agreed behavior and completed work in the appropriate plan.
- Keep Firebase credentials server-side. Do not commit credentials, local environment files, imported workbooks, or emulator exports.
- Browser workbook/filter storage remains separate from Firestore user profiles. Do not introduce workbook uploads or currency conversion as a side effect of profile changes.
- When changing an API contract, update the backend, frontend types and validation, callers, and relevant tests together.
- Use explicit errors rather than silently discarding data or replacing failed operations with successful-looking defaults.

## Documentation maintenance

- Maintain `README.md`, `AGENTS.md`, and `PLAN.md` at the root and in every app directory. Use these exact filenames; do not create case-variant duplicates.
- `README.md` describes current behavior, setup, commands, configuration, and deployment. The root README owns shared setup; app READMEs link to it.
- `AGENTS.md` records durable development conventions and links to relevant app skills, not a task-by-task transcript.
- `PLAN.md` records agreed scope, implementation status, and meaningful remaining work. Mark completed work accurately; do not invent a backlog or report unrun checks as completed.
- Keep reusable workflows in the root `.agents/skills/<skill-name>/SKILL.md`, with `name` and `description` frontmatter, so they are discoverable from the root and either app.
- Keep skills minimal and task-focused. Link to app guidance instead of repeating it; split distinct workflows into separate skills when useful. Update skills when their commands, paths, or workflow change.
- Update affected documents in the same change as behavior, architecture, commands, or scope changes. Update root documents only when shared behavior changes; link instead of duplicating detailed app plans.
- Preserve useful decisions and requirements when reorganizing plans. Label historical validation separately from current results, and keep relative links correct when moving files.

## Validation

- Use the smallest relevant existing tests first; app guides document the commands. Add focused regression cases for changed behavior.
- Root commands: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run test:e2e`.
- Browser checks require Auth and Firestore emulators. The root end-to-end command manages ephemeral emulators; never clear or overwrite development exports to run tests.
- Do not stop services you did not start. If emulator ports are occupied, coordinate with the user or use an explicitly configured isolated setup.
- Documentation-only changes do not need application builds or tests. Check paths, commands, links, and consistency against the repository.
