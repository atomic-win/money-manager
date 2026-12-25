# Repository guidance

## Scope

- `apps/web` (React/Vite) and `apps/mobile` (Expo) share the root npm lockfile; `apps/backend` is a separate Go module. Firebase configuration and emulators serve web and backend only.
- For Android changes, read the [mobile guidance](apps/mobile/AGENTS.md) and [mobile plan](apps/mobile/PLAN.md). Run `npm run test:mobile`, `npm run lint:mobile`, and `npm run typecheck:mobile` separately.
- Read the applicable [web](apps/web/AGENTS.md) or [backend](apps/backend/AGENTS.md) guidance and relevant [plan](PLAN.md) before changes.
- Use [repository-change](.agents/skills/repository-change/SKILL.md) for shared development practices and [maintain-docs](.agents/skills/maintain-docs/SKILL.md) when updating documentation.

## Project constraints

- Keep Firebase credentials server-side. Do not commit credentials, local environment files, financial exports, or emulator data.
- Keep Vercel Services in root `vercel.json`. Route `/api/*` (including health) before the web catch-all; scope SPA fallback to the web service. Both builds share project variables; never expose server credentials with a `VITE_` prefix.
- Workbooks and filters remain browser-local, separate from Firestore profiles. Profile preferences do not imply workbook uploads or currency conversion.
- Scope Firestore data to the authenticated user's `users/{uid}` document. Store logical entries as embedded fields: a `profile` map now, with account/group arrays only when implemented. Each logical entry must have `createdAt` and `updatedAt`; the containing user document has no audit fields.
- Keep backend contracts and web types, runtime validation, callers, and tests aligned.
- Browser checks require Auth and Firestore emulators. `npm run test:e2e` manages ephemeral emulators; never clear development exports or stop services you did not start. Coordinate occupied ports or isolate the test setup.
- Root commands: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run test:e2e`. Prefer the targeted commands in the app guidance.

## Documentation ownership

- Maintain `README.md`, `AGENTS.md`, and `PLAN.md` at the root and in each app, with these exact filenames.
- READMEs are primarily for humans. AGENTS files hold project-specific instructions, paths, commands, and constraints. Plans preserve agreed requirements, status, and useful history.
- Keep skills in root `.agents/skills/<name>/SKILL.md`. They must be minimal and portable: no project-specific paths, domain rules, endpoint defaults, or custom npm scripts. Split distinct reusable workflows when useful.
- Update affected docs alongside changes. Root docs cover shared concerns; app docs own local details. Keep historical results distinct from current validation.
